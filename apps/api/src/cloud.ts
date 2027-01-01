import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  createPair,
  approvePair,
  exchange,
  groupSetup,
  settingsCloud,
  setup,
  heartbeat,
  cmd,
  finish,
  jobId,
} from '@jobs/contracts';
import { digest, local, configured, allowed, failure, type Env } from './access';
import { initialize, stmt, receive, type Owner } from './events';
export const browser = new Hono<Env>();

export const device = new Hono<Env>();
const uuid = () => crypto.randomUUID();
const secret = () => uuid() + uuid();
const body = (c: Context<Env>) => c.req.json().catch(() => null);
const invalid = (c: Context<Env>) => failure(c, 400, 'INVALID_REQUEST');
const conflict = (c: Context<Env>) => failure(c, 409, 'REFRESH_REQUIRED');
const actor = (c: Context<Env>) => c.var.actor;
const owner = (c: Context<Env>) =>
  stmt(c.env.DB)('SELECT * FROM agent_ownership WHERE user_id=?', actor(c)).first<Owner>();
const getJD = (db: D1Database, u: string, s: string, id: string) =>
  stmt(db)(
    `SELECT title,pc.body,coalesce((SELECT body FROM job_revisions WHERE user_id=? AND job_id=j.id ORDER BY revision DESC LIMIT 1),'') supplement,coalesce((SELECT max(revision) FROM job_revisions WHERE user_id=? AND job_id=j.id),0) jd FROM jobs j JOIN job_sources js ON j.snapshot=js.snapshot AND j.id=js.job_id JOIN post_contents pc ON pc.snapshot=j.snapshot AND pc.hash=js.content_hash WHERE j.snapshot=? AND j.id=? UNION ALL SELECT 'Manual JD',body,'',0 FROM job_imports WHERE user_id=? AND id=? LIMIT 1`,
    u,
    u,
    s,
    id,
    u,
    id,
  ).first<{ title: string; body: string; supplement: string; jd: number }>();
async function throttle(c: Context<Env>, name: string) {
  const bin = Math.floor(Date.now() / 300000);
  const key = await digest(name + ':' + (c.req.header('cf-connecting-ip') ?? 'local') + ':' + bin);
  const n = await stmt(c.env.DB)(
    'INSERT INTO pairing_attempts VALUES(?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts',
    bin + ':' + key,
  ).first<number>('attempts');
  return Number(n) <= 15;
}
device.use('*', bodyLimit({ maxSize: 512000, onError: (c) => c.json({ error: 'too_large' }, 413) }));
device.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (!local(c) && (!configured(c) || c.env.STAGE !== 'production')) return c.notFound();
  if (c.req.header('Origin') || c.req.header('Cookie')) return failure(c, 403, 'FORBIDDEN');
  return next();
});
device.post('/pairings', async (c) => {
  const r = createPair.safeParse(await body(c));
  if (!r.success || !(await throttle(c, 'create'))) return invalid(c);
  const code = uuid().slice(0, 8).toUpperCase(),
    key = secret(),
    expires = Date.now() + 300000;
  const q = stmt(c.env.DB);
  await c.env.DB.batch([
    q('DELETE FROM device_pairings WHERE expires<=?', Date.now()),
    q('DELETE FROM pairing_attempts WHERE bucket<?', Math.floor(Date.now() / 300000) - 1 + ':'),
    q(
      'INSERT INTO device_pairings VALUES(?,?,?,?,NULL)',
      await digest(code),
      await digest(key),
      r.data.name,
      expires,
    ),
  ]);
  return c.json({ code, secret: key, expires });
});
browser.post('/devices/pair', async (c) => {
  if (c.env.STAGE === 'staging') return failure(c, 403, 'FIXTURE_ONLY');
  const r = approvePair.safeParse(await body(c));
  if (!r.success || !(await throttle(c, 'approve'))) return invalid(c);
  const q = stmt(c.env.DB),
    code = await digest(r.data.code);
  const link = await q(
    'SELECT name FROM device_pairings WHERE code=? AND expires>? AND user_id IS NULL',
    code,
    Date.now(),
  ).first();
  if (!link) return invalid(c);
  await initialize(c.env.DB, actor(c), c.var.head.snapshot);
  const row = await q(
    'UPDATE device_pairings SET user_id=? WHERE code=? AND user_id IS NULL AND expires>? RETURNING name',
    actor(c),
    code,
    Date.now(),
  ).first();
  return row ? c.json(row) : conflict(c);
});
device.post('/pairings/exchange', async (c) => {
  const r = exchange.safeParse(await body(c));
  if (!r.success) return invalid(c);
  const q = stmt(c.env.DB),
    key = await digest(r.data.secret);
  const link = await q(
    'SELECT user_id,name FROM device_pairings WHERE secret=? AND expires>?',
    key,
    Date.now(),
  ).first<{ user_id: string | null; name: string }>();
  if (!link) return invalid(c);
  if (!link.user_id) return c.json({ pending: true }, 202);
  const id = uuid(),
    token = secret(),
    u = link.user_id;
  const [created] = await c.env.DB.batch([
    q(
      'INSERT INTO devices(id,user_id,name,token) SELECT ?,user_id,name,? FROM device_pairings WHERE secret=? AND expires>? AND user_id=? RETURNING id',
      id,
      await digest(token),
      key,
      Date.now(),
      u,
    ),
    q(
      'UPDATE agent_ownership SET primary_id=?,generation=generation+1 WHERE user_id=? AND primary_id IS NULL AND EXISTS(SELECT 1 FROM devices WHERE id=?)',
      id,
      u,
      id,
    ),
    q('DELETE FROM device_pairings WHERE secret=?', key),
  ]);
  if (!created?.results.length) return conflict(c);
  const account = local(c) ? u : await q('SELECT email FROM users WHERE id=?', u).first<string>('email');
  return c.json({ id, token, account });
});
device.use('*', async (c, next) => {
  const auth = c.req.header('Authorization');
  if (!auth?.startsWith('Bearer ')) return failure(c, 401, 'UNAUTHENTICATED');
  const q = stmt(c.env.DB);
  const a = await q(
    'SELECT a.*,d.id FROM devices d JOIN agent_ownership a ON a.user_id=d.user_id WHERE d.token=? AND d.revoked IS NULL',
    await digest(auth.slice(7)),
  ).first<Env['Variables']['agent']>();
  if (!a) return failure(c, 401, 'REVOKED');
  if (!local(c)) {
    const email = await q(
      'SELECT email FROM users JOIN invitations USING(email) WHERE id=? AND revoked_at IS NULL',
      a.user_id,
    ).first<string>('email');
    if (!email || !allowed(c.env, email)) return failure(c, 401, 'REVOKED');
  }
  if (a.id !== a.primary_id && !c.req.path.endsWith('/poll')) return failure(c, 403, 'STANDBY');
  c.set('agent', a);
  return next();
});
browser.get('/devices', async (c) => {
  const a = await owner(c);
  const devices = (
    await stmt(c.env.DB)(
      'SELECT id,name,seen,status FROM devices WHERE user_id=? AND revoked IS NULL ORDER BY seen DESC',
      actor(c),
    ).all()
  ).results;
  return c.json({ devices, primary: a?.primary_id ?? null, until: a?.until_ms ?? 0 });
});
for (const action of ['revoke', 'promote'])
  browser.post('/devices/:id/' + action, async (c) => {
    const q = stmt(c.env.DB),
      id = c.req.param('id'),
      u = actor(c),
      a = await owner(c);
    if (
      !a ||
      !(await q('SELECT 1 FROM devices WHERE id=? AND user_id=? AND revoked IS NULL', id, u).first())
    )
      return c.notFound();
    const revoke = action === 'revoke';
    if (!revoke && a.primary_id === id) return c.json({ ok: true });
    const writes = [];
    if (revoke)
      writes.push(q('UPDATE devices SET revoked=? WHERE user_id=? AND id=?', Date.now(), u, id));
    if (!revoke || a.primary_id === id) {
      writes.push(
        q(
          'UPDATE agent_ownership SET primary_id=?,generation=generation+1,until_ms=0 WHERE user_id=? AND generation=? AND (until_ms<=? OR ?=1) AND EXISTS(SELECT 1 FROM devices WHERE id=? AND user_id=? AND (revoked IS NULL OR ?=1)) RETURNING generation',
          revoke ? null : id,
          u,
          a.generation,
          Date.now(),
          Number(revoke),
          id,
          u,
          Number(revoke),
        ),
        q(
          "UPDATE commands SET status='cancelled' WHERE user_id=? AND generation<>(SELECT generation FROM agent_ownership WHERE user_id=?) AND status IN ('queued','leased','running')",
          u,
          u,
        ),
      );
    }
    const changes = await c.env.DB.batch(writes);
    return !revoke && !changes[0]?.results.length ? conflict(c) : c.json({ ok: true });
  });
browser.get('/sources', async (c) =>
  c.json(
    (
      await stmt(c.env.DB)(
        'SELECT id,url,label,enabled,(SELECT record FROM source_runs r WHERE r.source_id=s.id AND r.user_id=s.user_id ORDER BY rowid DESC LIMIT 1) last FROM agent_sources s WHERE user_id=? AND removed=0 ORDER BY label',
        actor(c),
      ).all()
    ).results,
  ),
);
browser.post('/sources', async (c) => {
  const r = groupSetup.safeParse(await body(c));
  if (!r.success) return invalid(c);
  const { url, label, enabled } = r.data;
  await stmt(c.env.DB)(
    'INSERT INTO agent_sources VALUES(?,?,?,?,?,0) ON CONFLICT(user_id,url) DO UPDATE SET removed=0,label=excluded.label,enabled=excluded.enabled',
    uuid(),
    actor(c),
    url,
    label,
    Number(enabled),
  ).run();
  return c.json({ ok: true });
});
browser.patch('/sources/:id', async (c) => {
  const r = groupSetup.safeParse(await body(c));
  if (!r.success) return invalid(c);
  const row = await stmt(c.env.DB)(
    'UPDATE agent_sources SET label=?,enabled=? WHERE user_id=? AND id=? AND url=? AND removed=0 RETURNING id',
    r.data.label,
    Number(r.data.enabled),
    actor(c),
    c.req.param('id'),
    r.data.url,
  ).first();
  return row ? c.json(row) : c.notFound();
});
browser.delete('/sources/:id', async (c) => {
  await stmt(c.env.DB)(
    'UPDATE agent_sources SET removed=1,enabled=0 WHERE user_id=? AND id=?',
    actor(c),
    c.req.param('id'),
  ).run();
  return c.json({ ok: true });
});
browser.get('/agent-settings', async (c) => {
  const a = await owner(c);
  return c.json(
    a ? { profile: JSON.parse(a.profile ?? 'null'), version: a.version, threshold: a.threshold } : null,
  );
});
browser.put('/agent-settings', async (c) => {
  const r = settingsCloud.safeParse(await body(c));
  if (!r.success) return invalid(c);
  const updated = await stmt(c.env.DB)(
    'UPDATE agent_ownership SET profile=?,threshold=?,version=version+1 WHERE user_id=? AND version=? RETURNING version',
    JSON.stringify(r.data.profile),
    r.data.threshold,
    actor(c),
    r.data.version,
  ).first();
  return updated ? c.json(updated) : conflict(c);
});
device.post('/bootstrap', async (c) => {
  const r = setup.safeParse(await body(c)),
    a = c.var.agent,
    q = stmt(c.env.DB);
  if (!r.success || a.generation !== r.data.generation) return conflict(c);
  if (!a.profile)
    await c.env.DB.batch([
      q(
        `INSERT OR IGNORE INTO agent_sources SELECT lower(hex(randomblob(16))),?,value,value,1,0 FROM json_each(?) WHERE EXISTS(SELECT 1 FROM agent_ownership WHERE primary_id=? AND generation=? AND profile IS NULL)`,
        a.user_id,
        JSON.stringify(r.data.groups),
        a.id,
        a.generation,
      ),
      q(
        'UPDATE agent_ownership SET profile=?,version=version+1 WHERE primary_id=? AND generation=? AND profile IS NULL',
        JSON.stringify(r.data.profile),
        a.id,
        a.generation,
      ),
    ]);
  return c.json({ ok: true });
});
device.get('/config', async (c) => {
  const a = c.var.agent,
    q = stmt(c.env.DB);
  const prefs = await q(
    'SELECT payload FROM preferences WHERE user_id=? ORDER BY revision DESC LIMIT 1',
    a.user_id,
  ).first<string>('payload');
  return c.json({
    version: a.version,
    generation: a.generation,
    listingProtocol: 2,
    emailListings: true,
    threshold: a.threshold,
    profile: JSON.parse(a.profile ?? 'null'),
    preferences: JSON.parse(prefs ?? '{}'),
    sources: (
      await q(
        'SELECT id,url FROM agent_sources WHERE user_id=? AND enabled=1 AND removed=0 ORDER BY rowid',
        a.user_id,
      ).all()
    ).results,
  });
});
device.post('/events', async (c) => {
  const result = await receive(c.env.DB, c.var.agent, await body(c));
  return result ? c.json(result) : conflict(c);
});

const ai = (k: string) => k === 'MATCH_CV' || k === 'REANALYZE_JOB';
const expire = (db: D1Database, u: string) =>
  stmt(db)(
    "UPDATE commands SET status='expired' WHERE user_id=? AND expires<=? AND (status='queued' OR (status IN ('leased','running') AND until_ms<=?))",
    u,
    Date.now(),
    Date.now(),
  ).run();
browser.post('/commands', async (c) => {
  const r = cmd.safeParse(await body(c)),
    q = stmt(c.env.DB),
    u = actor(c),
    a = await owner(c);
  if (!r.success) return invalid(c);
  if (!a?.primary_id) return conflict(c);
  const { kind, target, requestKey } = r.data;
  const prior = await q(
    'SELECT id,kind,target FROM commands WHERE user_id=? AND request_key=?',
    u,
    requestKey,
  ).first();
  if (prior)
    return prior.kind === kind && prior.target === target ? c.json({ id: prior.id }, 202) : conflict(c);
  let jd = 0;
  if (ai(kind)) {
    const detail =
      (jobId.safeParse(target).success || /^[A-Za-z0-9_-]{43}$/.test(target)) &&
      (await getJD(c.env.DB, u, a.snapshot, target));
    if (!detail) return c.notFound();
    jd = detail.jd;
  } else if (kind === 'SCAN_SOURCE') {
    if (
      !(await q(
        'SELECT 1 FROM agent_sources WHERE id=? AND user_id=? AND enabled=1 AND removed=0',
        target,
        u,
      ).first())
    )
      return c.notFound();
  } else if (target) return invalid(c);
  await expire(c.env.DB, u);
  const now = Date.now(),
    id = uuid();
  const added = await q(
    "INSERT OR IGNORE INTO commands(id,user_id,device,generation,kind,target,request_key,version,jd,status,created,expires) VALUES(?,?,?,?,?,?,?,?,?,'queued',?,?) RETURNING id",
    id,
    u,
    a.primary_id,
    a.generation,
    kind,
    target,
    requestKey,
    a.version,
    jd,
    now,
    now + (ai(kind) || kind === 'ANALYZE_PENDING' ? 86400000 : 300000),
  ).first();
  const item =
    added ??
    (await q(
      "SELECT id FROM commands WHERE user_id=? AND kind=? AND target=? AND status IN ('queued','leased','running')",
      u,
      kind,
      target,
    ).first());
  return item ? c.json(item, 202) : conflict(c);
});
browser.post('/commands/:id/cancel', async (c) => {
  const row = await stmt(c.env.DB)(
    "UPDATE commands SET status='cancelled' WHERE user_id=? AND id=? AND status='queued' RETURNING id",
    actor(c),
    c.req.param('id'),
  ).first();
  return row ? c.json(row) : conflict(c);
});
browser.get('/commands', async (c) => {
  await expire(c.env.DB, actor(c));
  return c.json(
    (
      await stmt(c.env.DB)(
        'SELECT id,kind,target,status,created,expires,result FROM commands WHERE user_id=? ORDER BY created DESC LIMIT 50',
        actor(c),
      ).all()
    ).results,
  );
});
device.post('/poll', async (c) => {
  const r = heartbeat.safeParse(await body(c));
  if (!r.success) return invalid(c);
  const p = r.data,
    a = c.var.agent,
    now = Date.now(),
    q = stmt(c.env.DB),
    u = a.user_id;
  const { phase, seen, group, pending, busy } = p;
  await q(
    'UPDATE devices SET seen=?,status=? WHERE id=? AND revoked IS NULL',
    now,
    JSON.stringify({ phase, seen, group, pending, busy }),
    a.id,
  ).run();
  if (a.primary_id !== a.id) return c.json({ primary: false, generation: a.generation });
  const until = now + 120000;
  const live = await q(
    'UPDATE agent_ownership SET until_ms=? WHERE primary_id=? AND generation=? RETURNING version',
    until,
    a.id,
    a.generation,
  ).first();
  if (!live) return conflict(c);
  const base = {
    primary: true,
    until,
    version: a.version,
    generation: a.generation,
    bootstrap: !a.profile,
  };
  if (a.until_ms && a.until_ms < now)
    await q(
      'INSERT OR IGNORE INTO notifications(user_id,event_key,message,created) VALUES(?,?,?,?)',
      u,
      'offline:' + a.until_ms,
      'Agent reconnected after missed heartbeat',
      now,
    ).run();
  if (p.alert)
    await q(
      'INSERT OR IGNORE INTO notifications(user_id,event_key,message,created) VALUES(?,?,?,?)',
      u,
      'alert:' + p.alert + ':' + Math.floor(now / 3600000),
      p.alert,
      now,
    ).run();
  if (p.lease)
    await q(
      "UPDATE commands SET until_ms=? WHERE device=? AND lease=? AND status='running' AND generation=? AND until_ms>?",
      until,
      a.id,
      p.lease,
      a.generation,
      now,
    ).run();
  if (p.version !== a.version || p.generation !== a.generation || !a.profile) return c.json(base);
  await expire(c.env.DB, u);
  const lease = uuid();
  const item = await q(
    `UPDATE commands SET lease=?,until_ms=?,status='running' WHERE id=(
 SELECT id FROM commands WHERE device=? AND generation=? AND expires>? AND (status='queued' OR (status IN ('leased','running') AND until_ms<=?))
 AND (?=0 OR kind NOT IN ('MATCH_CV','REANALYZE_JOB','ANALYZE_PENDING')) AND (?=0 OR kind IN ('PAUSE_WORKER','RESUME_WORKER')) ORDER BY kind IN ('PAUSE_WORKER','RESUME_WORKER') DESC,created LIMIT 1)
 RETURNING id,kind,target,version,jd`,
    lease,
    until,
    a.id,
    a.generation,
    now,
    now,
    Number(p.alert === 'Codex quota threshold'),
    Number(p.busy),
  ).first<{ id: string; kind: string; target: string; version: number; jd: number }>();
  if (!item) return c.json(base);
  const detail = ai(item.kind) ? await getJD(c.env.DB, u, a.snapshot, item.target) : null;
  if (ai(item.kind) && (item.version !== a.version || !detail || detail.jd !== item.jd)) {
    await q(
      "UPDATE commands SET status='failed',result='Stale CV or JD. Request again.' WHERE lease=?",
      lease,
    ).run();
    return c.json(base);
  }
  return c.json({ ...base, command: { ...item, lease, detail } });
});
device.post('/commands/:id/result', async (c) => {
  const r = finish.safeParse(await body(c)),
    a = c.var.agent,
    q = stmt(c.env.DB),
    u = a.user_id,
    id = c.req.param('id');
  if (!r.success || r.data.generation !== a.generation) return conflict(c);
  const { lease, status, message, analysis } = r.data;
  const item = await q(
    "SELECT * FROM commands WHERE id=? AND device=? AND lease=? AND generation=? AND status='running' AND until_ms>?",
    id,
    a.id,
    lease,
    a.generation,
    Date.now(),
  ).first<{ kind: string; target: string; version: number; jd: number }>();
  if (!item) return conflict(c);
  const writes = [];
  let outcome: string = status,
    info = message ?? status;
  if (ai(item.kind) && status === 'succeeded') {
    const detail = await getJD(c.env.DB, u, a.snapshot, item.target);
    if (!analysis || a.version !== item.version || detail?.jd !== item.jd) {
      outcome = 'failed';
      info = 'Stale CV or JD. Request again.';
    } else
      writes.push(
        q(
          `INSERT OR REPLACE INTO analyses SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM agent_ownership WHERE primary_id=? AND generation=? AND version=?) AND (SELECT coalesce(max(revision),0) FROM job_revisions WHERE user_id=? AND job_id=?)=?`,
          u,
          item.target,
          a.version,
          item.jd,
          JSON.stringify(analysis),
          Date.now(),
          a.id,
          a.generation,
          item.version,
          u,
          item.target,
          item.jd,
        ),
        q(
          'INSERT OR IGNORE INTO notifications(user_id,event_key,message,job_id,created) VALUES(?,?,?,?,?)',
          u,
          id,
          'Analysis complete',
          item.target,
          Date.now(),
        ),
      );
  }
  const [updated] = await c.env.DB.batch([
    q(
      "UPDATE commands SET status=?,result=? WHERE id=? AND lease=? AND status='running' AND EXISTS(SELECT 1 FROM agent_ownership WHERE primary_id=? AND generation=?) RETURNING id",
      outcome,
      info,
      id,
      lease,
      a.id,
      a.generation,
    ),
    ...writes,
  ]);
  return updated?.results.length ? c.json({ ok: true }) : conflict(c);
});
browser.get('/analysis/:id', async (c) => {
  const u = actor(c),
    id = c.req.param('id');
  const row = await stmt(c.env.DB)(
    `SELECT record,created FROM analyses WHERE user_id=? AND job_id=? AND version=(SELECT version FROM agent_ownership WHERE user_id=?) AND jd=(SELECT coalesce(max(revision),0) FROM job_revisions WHERE user_id=? AND job_id=?)`,
    u,
    id,
    u,
    u,
    id,
  ).first();
  return c.json(row ? { ...JSON.parse(String(row.record)), created: row.created } : null);
});
browser.get('/runs', async (c) =>
  c.json(
    (
      await stmt(c.env.DB)(
        'SELECT record, EXISTS(SELECT 1 FROM run_jobs j WHERE j.user_id=r.user_id AND j.run_id=r.id) AS linked FROM worker_runs r WHERE user_id=? ORDER BY started DESC LIMIT 50',
        actor(c),
      ).all()
    ).results.map((x) => ({ ...JSON.parse(String(x.record)), hasResults: Boolean(x.linked) })),
  ),
);
browser.get('/runs/:id', async (c) => {
  const r = await stmt(c.env.DB)(
    'SELECT record FROM worker_runs WHERE user_id=? AND id=?',
    actor(c),
    c.req.param('id'),
  ).first<string>('record');
  return r ? c.json(JSON.parse(r)) : c.notFound();
});
browser.get('/usage', async (c) => {
  const u = actor(c),
    q = stmt(c.env.DB);
  const quota = await q(
    "SELECT record FROM quota_snapshots WHERE user_id=? ORDER BY json_extract(record,'$.time') DESC LIMIT 1",
    u,
  ).first<string>('record');
  const rows = await q(
    `SELECT json_extract(record,'$.run') run,sum(json_extract(record,'$.input')) AS inputs,sum(json_extract(record,'$.output')) outputs,sum(json_extract(record,'$.cached')) cached,count(*) calls,sum(json_extract(record,'$.unmetered')) missing FROM ai_usage WHERE user_id=? GROUP BY 1 ORDER BY max(json_extract(record,'$.time')) DESC`,
    u,
  ).all();
  return c.json({ quota: quota ? JSON.parse(quota) : null, rows: rows.results });
});
browser.get('/notifications', async (c) =>
  c.json(
    (
      await stmt(c.env.DB)(
        'SELECT event_key AS id,message,job_id,created,seen FROM notifications WHERE user_id=? ORDER BY created DESC LIMIT 100',
        actor(c),
      ).all()
    ).results,
  ),
);
browser.post('/notifications/read', async (c) => {
  await stmt(c.env.DB)('UPDATE notifications SET seen=1 WHERE user_id=?', actor(c)).run();
  return c.json({ ok: true });
});
