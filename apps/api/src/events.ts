import { boardOrigins, envelope, type Payload } from '@jobs/contracts';
import { priorities, searchKey } from '@jobs/shared';
import { digest } from './access';
export async function hex(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
}
export type Owner = {
  user_id: string;
  primary_id: string | null;
  generation: number;
  snapshot: string;
  version: number;
  until_ms: number;
  threshold: number;
  profile: string | null;
};
export type Agent = Owner & { id: string };
export const stmt =
  (db: D1Database) =>
  (sql: string, ...params: unknown[]) =>
    db.prepare(sql).bind(...params);
export async function initialize(db: D1Database, user: string, previous: string) {
  const q = stmt(db);
  if (await q('SELECT 1 FROM agent_ownership WHERE user_id=?', user).first()) return;
  const snapshot = await hex('cloud:' + user);
  const tables = {
    sources: 'url',
    post_contents: 'hash,body',
    posts: 'external_id,content_hash,url,source,first_seen_at',
    jobs: 'id,title,location,experience,skills,first_seen_at,search_text,needs_info',
    job_sources: 'job_id,content_hash',
    job_matches: 'job_id,score,fit,priority,rank,reason',
  };
  await db.batch([
    q(
      "INSERT OR IGNORE INTO snapshots(id,scope,model,summary) SELECT ?,'local',model,summary FROM snapshots WHERE id=?",
      snapshot,
      previous,
    ),
    q(
      "INSERT OR IGNORE INTO snapshots(id,scope,model,summary) VALUES (?,'local','codex','{}')",
      snapshot,
    ),
    ...Object.entries(tables).map(([table, cols]) =>
      q(
        'INSERT OR IGNORE INTO ' + table + ' SELECT ?,' + cols + ' FROM ' + table + ' WHERE snapshot=?',
        snapshot,
        previous,
      ),
    ),
    q(
      'INSERT OR IGNORE INTO agent_ownership(user_id,snapshot,generation) VALUES (?,?,0)',
      user,
      snapshot,
    ),
  ]);
}
async function contentWrites(
  db: D1Database,
  agent: Agent,
  input: Extract<Payload, { type: 'content' | 'listing' }>,
) {
  const q = stmt(db),
    s = agent.snapshot,
    u = agent.user_id;
  const listing = input.type === 'listing' ? input : null;
  const external = listing ? listing.provider + ':' + listing.externalId : '';
  const event =
    input.type === 'content'
      ? input
      : {
          ...input,
          sources: [
            {
              group: boardOrigins[input.provider],
              url: input.url,
              run: input.run,
              firstSeenAt: input.firstSeenAt,
            },
          ],
        };
  if (listing) {
    const last = await q(
      'SELECT observed FROM board_listings WHERE snapshot=? AND external_id=?',
      s,
      external,
    ).first<number>('observed');
    if (last !== null && last > listing.observed) return [];
  }
  const hash = await hex(event.text.replace(/\s+/g, ' ').toLowerCase());
  const first = event.sources.map((x) => x.firstSeenAt).sort()[0]!;
  const titles = new Map<string, number>();
  const jobs = await Promise.all(
    event.roles.map(async (r) => {
      const title = searchKey(r.title),
        ordinal = titles.get(title) ?? 0;
      titles.set(title, ordinal + 1);
      const id = await hex(
        JSON.stringify(
          listing
            ? event.roles.length === 1
              ? [external]
              : [external, title, ordinal]
            : [hash, title, ordinal],
        ),
      );
      const needs =
        r.title === 'Chưa rõ vị trí' ||
        (!r.experience && !r.location && (!r.skills || event.text.length < 180));
      return {
        ...r,
        id,
        needs: Number(needs),
        rank: priorities.indexOf(r.priority) + (r.fit === 'low' ? 10 : 0),
        search: searchKey([r.title, r.skills, r.location].join(' ')),
      };
    }),
  );
  const roles = JSON.stringify(jobs);
  const urls = JSON.stringify(
    event.sources.map((x) => ({ ...x, id: external || x.url.split('/').at(-2) })),
  );
  const old = await q('SELECT 1 FROM post_contents WHERE snapshot=? AND hash=?', s, hash).first();
  const writes = [
    q("INSERT OR IGNORE INTO sources SELECT ?,value->>'$.group' FROM json_each(?)", s, urls),
    q('INSERT OR IGNORE INTO post_contents VALUES(?,?,?)', s, hash, event.text),
    q(
      `INSERT INTO posts SELECT ?,value->>'$.id',?,value->>'$.url',value->>'$.group',value->>'$.firstSeenAt' FROM json_each(?) WHERE 1 ON CONFLICT(snapshot,external_id) DO UPDATE SET content_hash=excluded.content_hash,url=excluded.url,source=excluded.source`,
      s,
      hash,
      urls,
    ),
    q(
      `INSERT INTO jobs SELECT ?,value->>'$.id',value->>'$.title',nullif(value->>'$.location',''),nullif(value->>'$.experience',''),nullif(value->>'$.skills',''),?,trim((value->>'$.search')||' '||?),value->>'$.needs' FROM json_each(?) WHERE 1 ON CONFLICT(snapshot,id) DO ${listing ? 'UPDATE SET title=excluded.title,location=excluded.location,experience=excluded.experience,skills=excluded.skills,search_text=excluded.search_text,needs_info=excluded.needs_info' : 'NOTHING'}`,
      s,
      first,
      searchKey(event.text),
      roles,
    ),
    q("INSERT OR IGNORE INTO job_sources SELECT ?,value->>'$.id',? FROM json_each(?)", s, hash, roles),
    q(
      `INSERT INTO job_matches SELECT ?,value->>'$.id',value->>'$.score',value->>'$.fit',value->>'$.priority',value->>'$.rank',value->>'$.reason' FROM json_each(?) WHERE 1 ON CONFLICT(snapshot,job_id) DO UPDATE SET score=excluded.score,fit=excluded.fit,priority=excluded.priority,rank=excluded.rank,reason=excluded.reason`,
      s,
      roles,
    ),
    q(
      `INSERT OR IGNORE INTO run_jobs SELECT ?,a.value->>'$.run',b.value->>'$.id' FROM json_each(?) a CROSS JOIN json_each(?) b WHERE a.value->>'$.run'<>''`,
      u,
      urls,
      roles,
    ),
  ];
  if (listing) {
    writes.splice(
      3,
      0,
      q(
        "DELETE FROM job_sources WHERE snapshot=? AND job_id IN (SELECT value->>'$.id' FROM json_each(?))",
        s,
        roles,
      ),
      q(
        'INSERT INTO board_listings VALUES(?,?,?,?,?) ON CONFLICT(snapshot,external_id) DO UPDATE SET metadata=excluded.metadata,observed=excluded.observed',
        s,
        external,
        listing.provider,
        JSON.stringify(listing.metadata),
        listing.observed,
      ),
    );
    writes.push(
      q('UPDATE board_roles SET active=0 WHERE snapshot=? AND external_id=?', s, external),
      q(
        "INSERT OR REPLACE INTO board_roles SELECT ?,value->>'$.id',?,1 FROM json_each(?)",
        s,
        external,
        roles,
      ),
    );
  }
  if (!old)
    writes.push(
      q(
        `INSERT OR IGNORE INTO notifications(user_id,event_key,message,job_id,created) SELECT ?,'match:'||(value->>'$.id'),value->>'$.title',value->>'$.id',? FROM json_each(?) WHERE value->>'$.fit'<>'low' AND value->>'$.needs'=0`,
        u,
        Date.now(),
        roles,
      ),
    );
  // Tier 2 is bounded per fresh run. Historical backfill never schedules Codex.
  const run = event.sources.find((x) => x.run && Date.parse(x.firstSeenAt) >= Date.now() - 3600000)?.run;
  if (!old && run && jobs.some((j) => j.fit === 'strong' && !j.needs)) {
    const prefix = 'tier2:' + run + ':';
    const now = Date.now();
    writes.push(
      q(
        `INSERT OR IGNORE INTO commands(id,user_id,device,generation,kind,target,request_key,version,jd,status,created,expires)
 SELECT lower(hex(randomblob(16))),?, ?,?,'REANALYZE_JOB',value->>'$.id',?||(value->>'$.id'),?,0,'queued',?,?
 FROM json_each(?) WHERE value->>'$.fit'='strong' AND value->>'$.needs'=0
 AND EXISTS(SELECT 1 FROM quota_snapshots WHERE device=? AND user_id=? AND json_extract(record,'$.time')>? AND max(json_extract(record,'$.primary.usedPercent'),json_extract(record,'$.secondary.usedPercent'))<?)
 ORDER BY value->>'$.score' DESC LIMIT max(0,3-(SELECT count(*) FROM commands WHERE user_id=? AND request_key LIKE ?))`,
        u,
        agent.id,
        agent.generation,
        prefix,
        agent.version,
        now,
        now + 3600000,
        roles,
        agent.id,
        u,
        new Date(now - 600000).toISOString(),
        agent.threshold,
        u,
        prefix + '%',
      ),
    );
  }
  return writes;
}
export async function receive(db: D1Database, a: Agent, data: unknown) {
  const parsed = envelope.safeParse(data);
  if (!parsed.success) return null;
  const { events, version, generation } = parsed.data;
  if (a.primary_id !== a.id || version !== a.version || generation !== a.generation) return null;
  const q = stmt(db),
    u = a.user_id;
  const receipts = [];
  const groups = new Set(
    (
      await q('SELECT url FROM agent_sources WHERE user_id=? AND enabled=1 AND removed=0', u).all<{
        url: string;
      }>()
    ).results.map((x) => x.url),
  );
  for (const { id, payload: p } of events) {
    const hash = await digest(JSON.stringify(p));
    const existing = await q(
      'SELECT hash FROM sync_receipts WHERE device=? AND event_id=?',
      a.id,
      id,
    ).first<string>('hash');
    if (existing) {
      receipts.push({ id, status: existing === hash ? 'duplicate' : 'conflict' });
      continue;
    }
    const writes = [
      q('INSERT INTO sync_receipts VALUES(?,?,?,?,?)', a.id, id, generation, hash, version),
    ];
    if (p.type === 'listing') {
      writes.push(...(await contentWrites(db, a, p)));
    } else if (p.type === 'content') {
      if (p.sources.some((x) => !groups.has(x.group) || !x.url.startsWith(x.group + 'posts/'))) {
        receipts.push({ id, status: 'invalid' });
        continue;
      }
      writes.push(...(await contentWrites(db, a, p)));
    } else if (p.type === 'run') {
      writes.push(
        q(
          'INSERT OR REPLACE INTO worker_runs VALUES (?,?,?,?,?)',
          u,
          p.id,
          a.id,
          JSON.stringify(p),
          p.started,
        ),
        q(
          `INSERT OR REPLACE INTO source_runs SELECT ?,?,s.id,j.value FROM json_each(?) j JOIN agent_sources s ON s.user_id=? AND s.url=j.value->>'$.url'`,
          u,
          p.id,
          JSON.stringify(p.sources),
          u,
        ),
        q(
          "UPDATE snapshots SET summary=json_set(summary,'$.total',max(coalesce(json_extract(summary,'$.total'),0),?)),created_at=CURRENT_TIMESTAMP WHERE id=?",
          p.totalPosts,
          a.snapshot,
        ),
      );
      if (p.summary.fresh || p.summary.phase !== 'Completed')
        writes.push(
          q(
            'INSERT OR IGNORE INTO notifications(user_id,event_key,message,created) VALUES(?,?,?,?)',
            u,
            'run:' + p.id,
            p.summary.phase + ' · ' + p.summary.fresh + ' new',
            p.started,
          ),
        );
    } else if (p.type === 'usage') {
      writes.push(
        q('INSERT OR IGNORE INTO ai_usage VALUES (?,?,?,?)', u, a.id, p.id, JSON.stringify(p)),
      );
    } else
      writes.push(
        q(
          "INSERT INTO quota_snapshots VALUES(?,?,?) ON CONFLICT(user_id,device) DO UPDATE SET record=excluded.record WHERE json_extract(excluded.record,'$.time')>json_extract(record,'$.time')",
          u,
          a.id,
          JSON.stringify(p.value),
        ),
      );
    await db.batch(writes);
    receipts.push({ id, status: 'accepted' });
  }
  return { receipts };
}
