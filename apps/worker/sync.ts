import { mailSettings } from './alerts.ts';
import { boards } from './boards.ts';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { migrate } from '../../packages/local-database/src/migrate.ts';
import {
  boardOrigins,
  type Provider,
  payload,
  cv,
  groupURL,
  quota,
  type Payload,
} from '../../packages/contracts/src/cloud.ts';
import { z } from 'zod';
import { cacheKey, type Profile } from './codex.ts';

export const configuration = z.object({
  listingProtocol: z.literal(2).optional(),
  emailListings: z.boolean().optional(),
  version: z.int(),
  generation: z.int(),
  profile: cv,
  threshold: z.int(),
  sources: z.array(z.object({ id: z.string(), url: groupURL })),
  preferences: z.record(z.string(), z.unknown()),
});
export type Config = z.infer<typeof configuration>;
export function effectiveProfile(config: Config): Profile {
  const criteria = Object.entries(config.preferences).filter(
    ([k, v]) => k !== 'order' && k !== 'revision' && typeof v === 'string' && v,
  );
  if (!criteria.length) return config.profile;
  return {
    ...config.profile,
    targets: [...config.profile.targets, ...criteria.map(([k, v]) => k + '=' + v)],
  };
}
export const key = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function connect(path = 'data/agent.sqlite') {
  const db = new DatabaseSync(path, { timeout: 3000 });
  migrate(db);
  return db;
}
export function writeCursor(db: DatabaseSync, id: string, c: Config) {
  db.prepare('INSERT OR REPLACE INTO sync_cursors VALUES (?,?,?)').run(id, c.version, JSON.stringify(c));
}
export function enqueue(db: DatabaseSync, device: string, c: Config, data: Payload) {
  const value = payload.parse(data);
  const id = key([device, c.generation, value]);
  db.prepare(
    'INSERT INTO sync_outbox SELECT ?,?,?,?,?,0 WHERE NOT EXISTS(SELECT 1 FROM sync_outbox WHERE device=? AND generation=? AND event_id=? AND acked=1) ON CONFLICT DO NOTHING',
  ).run(device, c.generation, c.version, id, JSON.stringify(value), device, c.generation, id);
}
function permitted(c: Config) {
  const mail = mailSettings();
  const web = new Set<Provider>(
    boards()
      .filter((b) => b.sync)
      .map((b) => b.provider),
  );
  const gmail = new Set<Provider>(c.emailListings && mail?.sync ? mail.providers : []);
  return {
    web,
    gmail,
    allows: (provider: Provider, viaMail: boolean) =>
      c.listingProtocol === 2 && (viaMail ? gmail : web).has(provider),
  };
}
export function materialize(db: DatabaseSync, id: string, c: Config) {
  const own = !db.isTransaction;
  if (own) db.exec('BEGIN IMMEDIATE');
  try {
    const enabled = permitted(c);
    const allowed = new Set(c.sources.map((x) => x.url));
    const messages = new Map<string, Extract<Payload, { type: 'content' }>>();
    const sourceRuns = new Map<string, string>();
    for (const row of db.prepare('SELECT post_id,run_id FROM run_posts ORDER BY rowid').all())
      sourceRuns.set(String(row.post_id), String(row.run_id));
    const total = Number(db.prepare('SELECT count(*) n FROM agent_posts').get()?.n);
    const profile = effectiveProfile(c);
    for (const r of db
      .prepare(
        `SELECT p.id,p.url,p.source,p.first_seen,p.hash,c.content,c.cache_key,a.result FROM agent_posts p JOIN agent_contents c USING(hash) JOIN agent_cache a USING(cache_key) WHERE json_extract(a.result,'$.category')='hiring' ORDER BY p.id`,
      )
      .all()) {
      if (!allowed.has(String(r.source)) || cacheKey(String(r.content), profile) !== r.cache_key)
        continue;
      const hash = String(r.hash);
      const event: Extract<Payload, { type: 'content' }> = messages.get(hash) ?? {
        type: 'content',
        text: String(r.content),
        roles: JSON.parse(String(r.result)).roles,
        sources: [],
      };
      event.sources.push({
        url: String(r.url),
        group: String(r.source),
        firstSeenAt: String(r.first_seen),
        run: sourceRuns.get(String(r.id)) ?? '',
      });
      messages.set(hash, event);
    }
    const push = (p: Payload) => enqueue(db, id, c, p);
    for (const p of messages.values()) push(p);
    for (const r of db
      .prepare(
        `SELECT p.id,p.url,p.first_seen,c.content,c.cache_key,a.result,b.provider,b.external_id,b.metadata,b.observed,b.via_mail
 FROM board_queue b JOIN agent_posts p ON p.id=b.provider||':'||b.external_id JOIN agent_contents c ON p.hash=c.hash JOIN agent_cache a USING(cache_key)
 WHERE b.sync=1 AND b.checked IS NOT NULL AND json_extract(a.result,'$.category')='hiring'`,
      )
      .all()) {
      const provider = r.provider as Provider;
      if (
        !enabled.allows(provider, !!r.via_mail) ||
        cacheKey(String(r.content), profile) !== r.cache_key
      )
        continue;
      const metadata = JSON.parse(String(r.metadata));
      if (metadata.expiresAt && Date.parse(metadata.expiresAt) <= Date.now()) continue;
      push({
        type: 'listing',
        protocol: 2,
        provider,
        externalId: String(r.external_id),
        url: String(r.url),
        metadata,
        observed: Number(r.observed),
        firstSeenAt: String(r.first_seen),
        run: sourceRuns.get(String(r.id)) ?? '',
        text: String(r.content),
        roles: JSON.parse(String(r.result)).roles,
      });
    }
    const mailOrigins = new Set<string>();
    if (c.listingProtocol === 2) {
      for (const provider of enabled.web) allowed.add(boardOrigins[provider]);
      for (const provider of enabled.gmail) mailOrigins.add(boardOrigins[provider]);
    }
    for (const r of db
      .prepare('SELECT * FROM runs WHERE finished IS NOT NULL AND summary IS NOT NULL ORDER BY started')
      .all()) {
      const summary = JSON.parse(String(r.summary));
      const sources = db
        .prepare('SELECT source,record FROM run_sources WHERE run_id=?')
        .all(r.id!)
        .filter((x) =>
          x.source === 'gmail:topcv'
            ? mailOrigins.has(boardOrigins.topcv)
            : allowed.has(String(x.source)) ||
              (x.source !== boardOrigins.topcv && mailOrigins.has(String(x.source))),
        )
        .map((x) => JSON.parse(String(x.record)));
      push({
        type: 'run',
        id: String(r.id),
        trigger: summary.trigger ?? 'desktop',
        started: Number(r.started),
        summary,
        sources,
        totalPosts: summary.totalPosts ?? total,
      });
    }
    for (const r of db.prepare('SELECT rowid,* FROM ai_usage').all()) {
      const u = JSON.parse(String(r.usage));
      push({
        type: 'usage',
        id: String(r.rowid),
        run: String(r.run_id),
        model: String(r.model),
        time: Number(r.recorded),
        size: Number(r.size),
        input: u?.input_tokens ?? 0,
        output: u?.output_tokens ?? 0,
        cached: u?.cached_input_tokens ?? 0,
        unmetered: !u,
      });
    }
    writeCursor(db, id, c);
    if (own) db.exec('COMMIT');
  } catch (error) {
    if (own) db.exec('ROLLBACK');
    throw error;
  }
}
export type Transport = (path: string, data?: unknown) => Promise<unknown>;
export async function flush(db: DatabaseSync, device: string, c: Config, send: Transport) {
  const scope = [device, c.generation, c.version] as const;
  let sent = 0;
  const enabled = permitted(c);
  for (const r of db
    .prepare(
      "SELECT event_id,payload FROM sync_outbox WHERE device=? AND generation=? AND version=? AND acked=0 AND json_extract(payload,'$.type')='listing'",
    )
    .all(...scope)) {
    const value = JSON.parse(String(r.payload));
    const current = db
      .prepare(
        'SELECT via_mail,observed,sync,accepted FROM board_queue WHERE provider=? AND external_id=?',
      )
      .get(value.provider, value.externalId);
    if (
      !current?.sync ||
      !current.accepted ||
      current.observed !== value.observed ||
      !enabled.allows(value.provider, !!current.via_mail) ||
      (value.metadata.expiresAt && Date.parse(value.metadata.expiresAt) <= Date.now())
    )
      db.prepare(
        'DELETE FROM sync_outbox WHERE device=? AND generation=? AND version=? AND event_id=? AND acked=0',
      ).run(...scope, r.event_id!);
  }
  while (true) {
    const rows = db
      .prepare(
        'SELECT event_id,payload FROM sync_outbox WHERE device=? AND generation=? AND version=? AND acked=0 ORDER BY rowid LIMIT 4',
      )
      .all(...scope);
    if (!rows.length) return sent;
    const events = rows.map((r) => ({ id: String(r.event_id), payload: JSON.parse(String(r.payload)) }));
    while (events.length > 1 && Buffer.byteLength(JSON.stringify(events)) > 490000) events.pop();
    const ack = z
      .object({ receipts: z.array(z.object({ id: z.string(), status: z.string() })) })
      .parse(await send('events', { generation: c.generation, version: c.version, events }));
    let accepted = 0;
    for (const event of events) {
      if (ack.receipts.some((x) => x.id === event.id && ['accepted', 'duplicate'].includes(x.status))) {
        db.prepare(
          'UPDATE sync_outbox SET acked=1 WHERE device=? AND generation=? AND version=? AND event_id=?',
        ).run(...scope, event.id);
        accepted++;
      }
    }
    if (accepted !== events.length) throw Error('Sync conflict');
    sent += accepted;
  }
}
export function recordQuota(db: DatabaseSync, device: string, c: Config, value: unknown) {
  enqueue(db, device, c, { type: 'quota', value: quota.parse(value) });
}
