import { candidates } from '../../packages/contracts/src/duplicates.ts';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { migrate } from '../../packages/local-database/src/migrate.ts';
import {
  cacheKey,
  validate,
  model,
  type Profile,
  type Meter,
  type Entry,
  compareRoles,
} from './codex.ts';
import { identifyPost, type Post } from './collector.ts';
import { deduplicate } from './analysis.ts';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[\u200b\ufeff]/g, '')
    .replace(/\s*(Ẩn bớt|See less)\s*$/i, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
const truncated = /(?:Xem thêm|See more)\s*$/i;
export type Task = { key: string; text: string };
type Result = ReturnType<typeof validate>[number];
export class Store {
  db: DatabaseSync;
  lock: DatabaseSync;
  profile: Profile;
  constructor(file: string, profile: Profile) {
    this.profile = profile;
    this.lock = new DatabaseSync(file === ':memory:' ? file : file + '.lock');
    try {
      this.lock.exec('BEGIN EXCLUSIVE');
    } catch {
      this.lock.close();
      throw Error('Agent already running');
    }
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
    migrate(this.db);
    this.db.exec(
      "UPDATE runs SET status='Interrupted' WHERE finished IS NULL; UPDATE pending_analysis SET attempts=0",
    );
  }
  close() {
    this.db.close();
    this.lock.close();
  }
  transaction<T>(fn: () => T) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  seed(dir: string) {
    this.transaction(() => {
      if (
        !this.db.prepare('SELECT 1 FROM agent_posts LIMIT 1').get() &&
        existsSync(join(dir, 'posts'))
      ) {
        for (const file of readdirSync(join(dir, 'posts'))
          .filter((x) => /^post-.*\.json$/.test(x))
          .sort()) {
          const p: Post = JSON.parse(readFileSync(join(dir, 'posts', file), 'utf8'));
          if (!p.id || identifyPost(p.url)?.id !== p.id || !p.firstSeenAt)
            throw Error('Invalid archive');
          this.put(p, true);
          this.db
            .prepare(
              'INSERT INTO source_checkpoints(source,last_success) VALUES (?,?) ON CONFLICT(source) DO UPDATE SET last_success=max(last_success,excluded.last_success)',
            )
            .run(p.group, Date.parse(p.firstSeenAt));
        }
      }
      for (const row of this.db.prepare('SELECT hash,content FROM agent_contents').all()) {
        const key = cacheKey(String(row.content), this.profile);
        this.db.prepare('UPDATE agent_contents SET cache_key=? WHERE hash=?').run(key, row.hash!);
        const path = join(dir, 'codex-cache', key + '.json');
        if (existsSync(path) && !this.cached(key)) {
          const saved = JSON.parse(readFileSync(path, 'utf8'));
          this.complete(key, validate({ posts: [{ ...saved, id: 0 }] }, 1)[0]!);
        }
      }
      this.refresh();
    });
  }
  refresh() {
    const eligible = `SELECT cache_key FROM agent_contents JOIN agent_posts p USING(hash)
 WHERE instr(p.id,':')=0 OR EXISTS (
 SELECT 1 FROM board_queue b WHERE b.provider=substr(p.id,1,instr(p.id,':')-1)
 AND b.external_id=substr(p.id,instr(p.id,':')+1) AND b.accepted=1 AND b.ai=1 AND b.checked IS NOT NULL
 AND coalesce(json_extract(b.metadata,'$.expiresAt'),'9999')>strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
    this.db.exec(`DELETE FROM pending_analysis WHERE cache_key NOT IN (${eligible});
 INSERT OR IGNORE INTO pending_analysis(cache_key) SELECT cache_key FROM (${eligible}) WHERE cache_key NOT IN (SELECT cache_key FROM agent_cache)`);
  }
  cached(key: string) {
    return !!this.db.prepare('SELECT 1 FROM agent_cache WHERE cache_key=?').get(key);
  }
  known(id: string, preview: string) {
    const row = this.db.prepare('SELECT raw_text FROM agent_posts WHERE id=?').get(id);
    if (!row || truncated.test(String(row.raw_text))) return false;
    const prev = normalize(String(row.raw_text)),
      current = normalize(preview);
    if (
      prev !== current &&
      !(
        truncated.test(current) &&
        prev.startsWith(current.replace(/(…|\.\.\.)?\s*(xem thêm|see more)$/i, '').trim())
      )
    )
      return false;
    this.db.prepare('UPDATE agent_posts SET last_seen=? WHERE id=?').run(new Date().toISOString(), id);
    return true;
  }
  private counters = new Map<
    string,
    { updated: number; calls: number; cacheHits: number; changedFresh: number }
  >();
  metrics(source: string) {
    if (!this.counters.has(source))
      this.counters.set(source, { updated: 0, calls: 0, cacheHits: 0, changedFresh: 0 });
    return this.counters.get(source)!;
  }
  recordBatch(batch: Task[]) {
    const sources = this.db
      .prepare(
        `SELECT DISTINCT CASE WHEN b.provider='topcv' AND b.via_mail=1 THEN 'gmail:topcv' ELSE p.source END channel FROM agent_posts p JOIN agent_contents USING(hash) LEFT JOIN board_queue b ON p.id=b.provider||':'||b.external_id WHERE cache_key IN (SELECT value FROM json_each(?))`,
      )
      .all(JSON.stringify(batch.map((t) => t.key)));
    for (const row of sources) this.metrics(String(row.channel)).calls++;
  }
  put(p: Post, seeding = false, channel = p.group) {
    const text = deduplicate([p])[0]!.text;
    const h = hash(normalize(text));
    const now = new Date().toISOString();
    const old = this.db.prepare('SELECT hash,raw_text FROM agent_posts WHERE id=?').get(p.id);
    if (old && !truncated.test(String(old.raw_text)) && truncated.test(text)) return 'known';
    const content = this.db.prepare('SELECT cache_key FROM agent_contents WHERE hash=?').get(h);
    const key = content ? String(content.cache_key) : cacheKey(text, this.profile);
    if (!content) this.db.prepare('INSERT INTO agent_contents VALUES (?,?,?)').run(h, text, key);
    this.db
      .prepare(
        `INSERT INTO agent_posts VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET raw_text=excluded.raw_text,last_seen=excluded.last_seen,hash=excluded.hash,url=excluded.url,source=excluded.source`,
      )
      .run(p.id, p.url, p.group, p.text, p.firstSeenAt ?? now, now, h);
    if (old?.hash === h) return 'known';
    if (!seeding) {
      const metrics = this.metrics(channel);
      if (old) {
        metrics.updated++;
        if (!content) metrics.changedFresh++;
      }
      if (this.cached(key)) metrics.cacheHits++;
      this.refresh();
      this.db
        .prepare('INSERT OR IGNORE INTO outbox(event_id,payload) VALUES (?,?)')
        .run(hash(JSON.stringify([p.id, h, now])), JSON.stringify({ id: p.id, hash: h }));
    }
    return content ? 'duplicate' : 'fresh';
  }
  pending() {
    return this.db.prepare('SELECT count(*) as n FROM pending_analysis').get()!.n as number;
  }
  tasks() {
    return this.db
      .prepare(
        'SELECT cache_key as key,min(content) as text FROM pending_analysis JOIN agent_contents USING(cache_key) WHERE attempts<3 GROUP BY cache_key ORDER BY attempts,cache_key',
      )
      .all() as Task[];
  }
  usage(run: string, n: number, u: Meter | undefined) {
    this.db
      .prepare('INSERT INTO ai_usage VALUES (?,?,?,?,?)')
      .run(run, Date.now(), model, n, u ? JSON.stringify(u) : null);
  }
  complete(key: string, result: Result) {
    this.db.prepare('INSERT OR IGNORE INTO agent_cache VALUES (?,?)').run(key, JSON.stringify(result));
    this.db.prepare('DELETE FROM pending_analysis WHERE cache_key=?').run(key);
  }
  report() {
    const map = new Map<string, Entry>();
    for (const r of this.db
      .prepare(
        `SELECT hash,content,result,url,source,first_seen FROM agent_posts p JOIN agent_contents USING(hash) JOIN agent_cache USING(cache_key) WHERE instr(p.id,':')=0 OR EXISTS (SELECT 1 FROM board_queue b WHERE p.id=b.provider||':'||b.external_id AND b.accepted=1 AND coalesce(json_extract(b.metadata,'$.expiresAt'),'9999')>strftime('%Y-%m-%dT%H:%M:%fZ','now')) ORDER BY first_seen`,
      )
      .all()) {
      const h = String(r.hash);
      const entry: Entry = map.get(h) ?? {
        text: String(r.content),
        sources: [],
        ...JSON.parse(String(r.result)),
      };
      entry.sources.push({
        url: String(r.url),
        group: String(r.source),
        firstSeenAt: String(r.first_seen),
      });
      map.set(h, entry);
    }
    const metadata = new Map(
      this.db
        .prepare('select url,metadata from board_queue where accepted=1 and metadata is not null')
        .all()
        .map((r) => [r.url, JSON.parse(String(r.metadata))]),
    );
    const duplicatePairs = candidates(
      [...map].flatMap(([hash, e]) =>
        e.roles.map((role, i) => {
          const m = e.sources.map((s) => metadata.get(s.url)).find(Boolean);
          return {
            ...role,
            id: hash + ':' + i,
            hash,
            body: e.text,
            seen: e.sources[0]?.firstSeenAt ?? '',
            source: hash,
            employer: m?.employer,
            requisition: m?.requisition,
            verifiedApply: m?.verifiedApply,
            posted: m?.postedAt,
          };
        }),
      ),
    );
    const possibleDuplicates = [
      ...new Set(duplicatePairs.map((p) => p.left.slice(0, 64) + p.right.slice(0, 64))),
    ].map((k) => [k.slice(0, 64), k.slice(64)]);
    return {
      duplicatePairs,
      pendingLinks: this.db
        .prepare(
          "SELECT provider,external_id AS externalId,url,coalesce(e.level,'link') AS completeness,e.title FROM board_queue b LEFT JOIN enrichment_queue e USING(provider,external_id) WHERE checked IS NULL ORDER BY observed,b.rowid",
        )
        .all(),
      possibleDuplicates,
      entries: [...map]
        .map(([id, e]) => ({ id, ...e }))
        .sort((a, b) => compareRoles(a.roles[0], b.roles[0])),
    };
  }
}
