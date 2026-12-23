import { Hono } from 'hono';
import { discoverQuery, listResult, jobId, detailResult } from '@jobs/contracts';
import { searchKey } from '@jobs/shared';

import { identity, local, failure, type Env, type Head } from './access';
const routes = new Hono<Env>();
const columns = `j.id,j.title,j.location,j.experience,j.skills,j.first_seen_at AS firstSeenAt,
 j.needs_info AS needsInfo,m.fit,m.priority,m.score,
 (SELECT count(*) FROM job_sources js JOIN posts p ON p.content_hash=js.content_hash AND p.snapshot=js.snapshot
 WHERE js.snapshot=j.snapshot AND js.job_id=j.id) AS sourceCount`;
const tables = 'jobs j JOIN job_matches m ON j.snapshot=m.snapshot AND j.id=m.job_id';
function error(requestId: string, code: string, message: string) {
  return { error: { code, message, requestId } };
}

routes.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (!local(c)) {
    if (!c.env?.STAGE) return c.notFound();
    const user = await identity(c);
    if (!user) return failure(c, 401, 'UNAUTHENTICATED');
    const head =
      c.env.STAGE === 'staging'
        ? await c.env.DB.prepare(
            "SELECT scope,snapshot FROM discover_heads WHERE scope='fixture'",
          ).first<Head>()
        : await c.env.DB.prepare(
            "SELECT 'private' AS scope,snapshot FROM user_snapshots WHERE active=1 AND user_id=?",
          )
            .bind(user.id)
            .first<Head>();
    if (!head) {
      if (c.env.STAGE === 'staging') return failure(c, 503, 'NO_FIXTURE');
      if (c.req.path !== '/api/v1/jobs') return c.notFound();
      if (!discoverQuery.safeParse(c.req.query()).success)
        return c.json(error(c.var.requestId, 'INVALID_QUERY', 'Invalid filters'), 400);
      return c.json(
        listResult.parse({
          dataset: 'private',
          snapshot: '0'.repeat(64),
          items: [],
          nextCursor: null,
          total: 0,
        }),
      );
    }
    c.set('head', head);
    return next();
  }
  const mode = c.env?.DISCOVER;
  const origin = c.req.header('Origin');
  if (origin && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):(5173|8787)$/.test(origin))
    return c.notFound();
  const host = new URL(c.req.url).hostname;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host) || (mode !== 'local' && mode !== 'fixture'))
    return c.notFound();
  c.header('Cache-Control', 'private, no-store');
  const head = await c.env.DB.prepare(
    "SELECT scope,snapshot FROM discover_heads WHERE scope=? OR scope='fixture' ORDER BY scope DESC LIMIT 1",
  )
    .bind(mode)
    .first<Head>();
  if (!head) return c.json(error(c.var.requestId, 'NO_DATA', 'Run db:seed first'), 503);
  c.set('head', head);
  return next();
});

routes.get('/', async (c) => {
  const result = discoverQuery.safeParse(c.req.query());
  if (!result.success)
    return c.json(error(c.var.requestId, 'INVALID_QUERY', 'Check filters, limit and cursor'), 400);
  const { scope, snapshot } = c.var.head;
  const { q, view, fit, priority, sort, limit, cursor } = result.data;
  const conditions = ['j.snapshot=?'];
  const values = [snapshot];
  if (view === 'recommended') conditions.push("m.fit IN ('strong','review') AND j.needs_info=0");
  if (view === 'needs-info') conditions.push('j.needs_info=1');
  if (q) {
    conditions.push('instr(j.search_text,?)>0');
    values.push(searchKey(q));
  }
  if (fit) {
    conditions.push('m.fit=?');
    values.push(fit);
  }
  if (priority) {
    conditions.push('m.priority=?');
    values.push(priority);
  }
  const order = {
    priority: 'm.rank,m.score DESC,j.id',
    score: 'm.score DESC,j.id',
    newest: 'j.first_seen_at DESC,j.id',
  }[sort];
  const where = conditions.join(' AND ');
  const db = c.env.DB;
  const count = await db
    .prepare(`SELECT count(*) AS total FROM ${tables} WHERE ${where}`)
    .bind(...values)
    .first<number>('total');
  const [version, after] = cursor?.split(':') ?? [];
  if (cursor && version !== snapshot)
    return c.json(error(c.var.requestId, 'STALE_CURSOR', 'Refresh job list'), 409);
  const rows = await db
    .prepare(
      `WITH ranked AS (
 SELECT j.id,row_number() OVER (ORDER BY ${order}) AS pos FROM ${tables} WHERE ${where}
 ) SELECT ${columns} FROM ${tables} JOIN ranked r ON r.id=j.id
 WHERE j.snapshot=? AND r.pos>CASE WHEN ? IS NULL THEN 0 ELSE (SELECT pos FROM ranked WHERE id=?) END
 ORDER BY r.pos LIMIT ?`,
    )
    .bind(...values, snapshot, after ?? null, after ?? null, limit + 1)
    .all();
  if (after && !rows.results.length)
    return c.json(error(c.var.requestId, 'INVALID_CURSOR', 'Refresh job list'), 400);
  const items = rows.results
    .slice(0, limit)
    .map((row) => ({ ...row, needsInfo: Boolean(row.needsInfo) }));
  return c.json(
    listResult.parse({
      dataset: scope,
      snapshot,
      total: count,
      items,
      nextCursor: rows.results.length > limit ? snapshot + ':' + rows.results[limit - 1]?.id : null,
    }),
  );
});

routes.get('/:id', async (c) => {
  const id = c.req.param('id');
  if (!jobId.safeParse(id).success) return c.notFound();
  const { snapshot } = c.var.head;
  const db = c.env.DB;
  const row = await db
    .prepare(
      `SELECT ${columns},m.reason,pc.body,pc.hash FROM ${tables}
 JOIN job_sources js ON js.snapshot=j.snapshot AND js.job_id=j.id
 JOIN post_contents pc ON pc.snapshot=js.snapshot AND pc.hash=js.content_hash
 WHERE j.snapshot=? AND j.id=?`,
    )
    .bind(snapshot, id)
    .first();
  if (!row) return c.notFound();
  const sources = await db
    .prepare(
      'SELECT url,source AS "group",first_seen_at AS firstSeenAt FROM posts WHERE snapshot=? AND content_hash=? ORDER BY first_seen_at,url',
    )
    .bind(snapshot, row.hash)
    .all();
  const related = await db
    .prepare(
      `SELECT j.id,j.title,m.score FROM ${tables}
 JOIN job_sources js ON js.snapshot=j.snapshot AND js.job_id=j.id
 WHERE j.snapshot=? AND js.content_hash=? AND j.id<>? ORDER BY m.rank,m.score DESC,j.id`,
    )
    .bind(snapshot, row.hash, id)
    .all();
  return c.json(
    detailResult.parse({
      ...row,
      needsInfo: Boolean(row.needsInfo),
      sources: sources.results,
      related: related.results,
    }),
  );
});
export default routes;
