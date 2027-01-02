import { resolveJobs } from './duplicates';
import { Hono, type MiddlewareHandler } from 'hono';
import {
  jobId,
  statePatch,
  feedbackSchema,
  prefsSchema,
  settingsSchema,
  importSchema,
  jdSchema,
  overviewSchema,
} from '@jobs/contracts';
import { priorities } from '@jobs/shared';
import { identity, local, failure, digest, type Env, type Head } from './access';

export const protect: MiddlewareHandler<Env> = async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  const origin = c.req.header('Origin');
  if (
    c.req.method !== 'GET' &&
    (!origin ||
      c.req.header('X-Jobs-CSRF') !== 'workspace' ||
      c.req.header('Content-Type')?.split(';')[0] !==
        (/^\/api\/v1\/cv-versions\/[^/]+\/file$/.test(c.req.path)
          ? 'application/pdf'
          : 'application/json'))
  )
    return failure(c, 403, 'FORBIDDEN');
  const db = c.env?.DB;
  if (local(c)) {
    if (origin && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):(5173|8787)$/.test(origin))
      return c.notFound();
    const head = await db
      .prepare(
        "SELECT scope,snapshot FROM discover_heads WHERE scope=? OR scope='fixture' ORDER BY scope DESC LIMIT 1",
      )
      .bind(c.env.DISCOVER)
      .first<Head>();
    if (!head) return failure(c, 503, 'NO_DATA');
    c.set('head', head);
    c.set(
      'actor',
      c.env.DISCOVER === 'fixture' ? 'test:' + (c.env.TEST_RUN ?? 'fixture') : 'dev:' + head.scope,
    );
  } else {
    if (!c.env?.STAGE) return c.notFound();
    if (origin && origin !== c.env.APP_ORIGIN) return failure(c, 403, 'FORBIDDEN');
    const user = await identity(c);
    if (!user) return failure(c, 401, 'UNAUTHENTICATED');
    const staging = c.env.STAGE === 'staging';
    const head = await (
      staging
        ? db.prepare("SELECT scope,snapshot FROM discover_heads WHERE scope='fixture'")
        : db
            .prepare(
              "SELECT 'private' AS scope,snapshot FROM user_snapshots WHERE active=1 AND user_id=?",
            )
            .bind(user.id)
    ).first<Head>();
    if (!head && staging) return failure(c, 503, 'NO_FIXTURE');
    c.set('head', head ?? { scope: 'private', snapshot: '0'.repeat(64) });
    c.set('actor', user.id);
  }
  const live = await db
    .prepare('SELECT snapshot FROM agent_ownership WHERE user_id=?')
    .bind(c.var.actor)
    .first<string>('snapshot');
  if (live) c.set('head', { ...c.var.head, snapshot: live });
  return next();
};
const app = new Hono<Env>();
app.use('/jobs/:id/*', async (c, next) => {
  if (c.req.method === 'GET' || c.req.path === '/api/v1/jobs/import') return next();
  const id = c.req.param('id');
  if (
    !jobId.safeParse(id).success ||
    !(await c.env.DB.prepare('SELECT 1 FROM jobs WHERE snapshot=? AND id=?')
      .bind(c.var.head.snapshot, id)
      .first())
  )
    return c.notFound();
  return next();
});
app.patch('/jobs/:id/state', async (c) => {
  const r = statePatch.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return failure(c, 400, 'INVALID_STATE');
  const { revision, notes, read, hidden, saved } = r.data;
  const keys = [c.var.actor, c.req.param('id')];
  const flag = (v?: boolean) => (v === undefined ? null : Number(v));
  const result =
    revision === 0
      ? await c.env.DB.prepare(
          'INSERT INTO job_states(user_id,job_id,revision,notes,is_read,hidden,saved) VALUES(?,?,1,?,?,?,?) ON CONFLICT DO NOTHING RETURNING revision',
        )
          .bind(...keys, notes ?? '', Number(!!read), Number(!!hidden), Number(!!saved))
          .first()
      : await c.env.DB.prepare(
          'UPDATE job_states SET notes=coalesce(?,notes),is_read=coalesce(?,is_read),hidden=coalesce(?,hidden),saved=coalesce(?,saved),revision=revision+1,updated_at=CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE updated_at END WHERE user_id=? AND job_id=? AND revision=? RETURNING revision',
        )
          .bind(notes ?? null, flag(read), flag(hidden), flag(saved), flag(saved), ...keys, revision)
          .first();
  return result ? c.json(result) : failure(c, 409, 'STALE_REVISION');
});
app.post('/jobs/:id/feedback', async (c) => {
  const r = feedbackSchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return failure(c, 400, 'INVALID_FEEDBACK');
  await c.env.DB.prepare('INSERT INTO feedback(user_id,job_id,reason,comment) VALUES(?,?,?,?)')
    .bind(c.var.actor, c.req.param('id'), r.data.reason, r.data.comment)
    .run();
  return c.json({ ok: true }, 201);
});
app.post('/jobs/:id/revisions', async (c) => {
  const r = jdSchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return failure(c, 400, 'INVALID_JD');
  const row = await c.env.DB.prepare(
    'INSERT INTO job_revisions SELECT ?1,?2,?3+1,?4,CURRENT_TIMESTAMP WHERE ?3=(SELECT coalesce(max(revision),0) FROM job_revisions WHERE user_id=?1 AND job_id=?2) RETURNING revision',
  )
    .bind(c.var.actor, c.req.param('id'), r.data.revision, r.data.body)
    .first();
  return row ? c.json(row, 201) : failure(c, 409, 'STALE_REVISION');
});
app.post('/jobs/import', async (c) => {
  const r = importSchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return failure(c, 400, 'INVALID_JD');
  const { body, url, notes } = r.data;
  const id = await digest(body.replace(/\s+/g, ' ').toLowerCase());
  const row = await c.env.DB.prepare(
    'INSERT INTO job_imports(user_id,id,body,url,notes) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id',
  )
    .bind(c.var.actor, id, body, url, notes)
    .first();
  return c.json({ id, duplicate: !row }, row ? 201 : 200);
});
app.get('/imports', async (c) =>
  c.json(
    (
      await c.env.DB.prepare(
        'SELECT id,body,url,notes,created_at FROM job_imports WHERE user_id=? ORDER BY rowid DESC',
      )
        .bind(c.var.actor)
        .all()
    ).results,
  ),
);
app.get('/preferences', async (c) => {
  const row = await c.env.DB.prepare(
    'SELECT payload FROM preferences WHERE user_id=? ORDER BY revision DESC LIMIT 1',
  )
    .bind(c.var.actor)
    .first<string>('payload');
  return c.json(
    row
      ? prefsSchema.parse(JSON.parse(row))
      : {
          revision: 0,
          order: priorities,
          titles: '',
          technologies: '',
          avoid: '',
          experience: '',
          location: '',
          mode: '',
          contract: '',
          salary: '',
          required: '',
          preferred: '',
        },
  );
});
app.put('/preferences', async (c) => {
  const r = prefsSchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return failure(c, 400, 'INVALID_PREFERENCES');
  const next = { ...r.data, revision: r.data.revision + 1 };
  const row = await c.env.DB.prepare(
    'INSERT INTO preferences(user_id,revision,payload) SELECT ?1,?2+1,?3 WHERE ?2=(SELECT coalesce(max(revision),0) FROM preferences WHERE user_id=?1) RETURNING revision',
  )
    .bind(c.var.actor, r.data.revision, JSON.stringify(next))
    .first();
  return row ? c.json(next) : failure(c, 409, 'STALE_REVISION');
});
app.get('/settings', async (c) => {
  const row = await c.env.DB.prepare('SELECT payload FROM user_settings WHERE user_id=?')
    .bind(c.var.actor)
    .first<string>('payload');
  return c.json(
    row
      ? settingsSchema.parse(JSON.parse(row))
      : { revision: 0, theme: 'system', language: 'en', layout: 'split' },
  );
});
app.patch('/settings', async (c) => {
  const r = settingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!r.success) return failure(c, 400, 'INVALID_SETTINGS');
  const next = { ...r.data, revision: r.data.revision + 1 };
  const row = await c.env.DB.prepare(
    'INSERT INTO user_settings SELECT ?1,?2+1,?3 WHERE ?2=coalesce((SELECT revision FROM user_settings WHERE user_id=?1),0) ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload RETURNING revision',
  )
    .bind(c.var.actor, r.data.revision, JSON.stringify(next))
    .first();
  return row ? c.json(next) : failure(c, 409, 'STALE_REVISION');
});
app.get('/overview', async (c) => {
  const db = c.env.DB;
  const snap = c.var.head.snapshot;
  const days = c.req.query('days') ?? 'all';
  if (!['all', '7', '30', '90'].includes(days)) return failure(c, 400, 'INVALID_RANGE');
  const since = days === 'all' ? '' : new Date(Date.now() - Number(days) * 86400000).toISOString();
  const { aliases } = await resolveJobs(db, snap, c.var.actor);
  const suppressed = Object.keys(aliases).filter((k) => aliases[k] !== k);
  const from = ` FROM jobs j JOIN job_matches m ON j.id=m.job_id AND j.snapshot=m.snapshot LEFT JOIN job_states s ON s.job_id=j.id AND s.user_id=?1 WHERE j.snapshot=?2 AND j.first_seen_at>=?3 AND j.id NOT IN (SELECT value FROM json_each(?4))`;
  const query = (select: string, tail = '') =>
    db
      .prepare('SELECT ' + select + from + tail)
      .bind(c.var.actor, snap, since, JSON.stringify(suppressed));
  const recommended =
    "m.fit IN ('strong','review') AND j.needs_info=0 AND coalesce(s.hidden,0)=0 AND NOT EXISTS (SELECT 1 FROM board_roles br JOIN board_listings bl USING(snapshot,external_id) WHERE br.snapshot=j.snapshot AND br.job_id=j.id AND (br.active=0 OR julianday(bl.metadata->>'$.expiresAt')<=julianday('now')))";
  const grouped = (field: string, order = 'count DESC,label') =>
    query(field + ' AS label,count(*) AS count', ' GROUP BY label ORDER BY ' + order + ' LIMIT 10');
  const [totals, timeline, locations, distribution, skills, latest, recent] = await db.batch<
    Record<string, unknown>
  >([
    query(
      `count(*) roles,count(*) FILTER(WHERE ${recommended}) recommended,count(*) FILTER(WHERE j.needs_info=1) missing,count(*) FILTER(WHERE s.saved=1) saved,count(*) FILTER(WHERE s.hidden=1) hidden`,
    ),
    grouped('substr(j.first_seen_at,1,10)', 'label DESC'),
    grouped("coalesce(j.location,'unknown')"),
    grouped('m.fit'),
    query('j.skills', ' AND j.skills IS NOT NULL'),
    query(
      'j.id,j.title,m.score',
      ' AND ' + recommended + ' ORDER BY j.first_seen_at DESC,m.score DESC LIMIT 5',
    ),
    query('j.id,j.title,m.score', ' AND s.saved=1 ORDER BY s.updated_at DESC,s.rowid DESC LIMIT 5'),
  ]);
  const stats = await db
    .prepare(
      "SELECT created_at updated,CASE WHEN ?2='' THEN coalesce(json_extract(summary,'$.total'),(SELECT count(*) FROM posts WHERE snapshot=?1)) ELSE (SELECT count(*) FROM posts WHERE snapshot=?1 AND first_seen_at>=?2) END posts FROM snapshots WHERE id=?1",
    )
    .bind(snap, since)
    .first();
  const freq = new Map<string, number>();
  for (const row of skills!.results)
    for (const skill of new Set(
      String(row.skills)
        .split(/[,;|]/)
        .map((x) => x.trim())
        .filter(Boolean),
    ))
      freq.set(skill, (freq.get(skill) ?? 0) + 1);
  return c.json(
    overviewSchema.parse({
      ...totals!.results[0],
      ...(stats ?? { posts: 0, updated: null }),
      timeline: timeline!.results.reverse(),
      locations: locations!.results,
      distribution: distribution!.results,
      skills: [...freq]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([label, count]) => ({ label, count })),
      latest: latest!.results,
      recent: recent!.results,
    }),
  );
});
export default app;
