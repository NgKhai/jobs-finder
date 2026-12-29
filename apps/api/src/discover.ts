import { Hono } from 'hono';
import { discoverQuery, listResult, jobId, detailResult } from '@jobs/contracts';
import { searchKey } from '@jobs/shared';

import { type Env } from './access';
const routes = new Hono<Env>();
const columns = `coalesce(s.saved,0) saved,coalesce(s.hidden,0) hidden,coalesce(s.is_read,0) AS read,coalesce(s.revision,0) revision,j.id,j.title,j.location,j.experience,j.skills,j.first_seen_at AS firstSeenAt,
 j.needs_info AS needsInfo,m.fit,m.priority,m.score,
 (SELECT count(*) FROM job_sources js JOIN posts p ON p.content_hash=js.content_hash AND p.snapshot=js.snapshot
 WHERE js.snapshot=j.snapshot AND js.job_id=j.id) AS sourceCount`;
const tables =
  'jobs j JOIN job_matches m ON j.snapshot=m.snapshot AND j.id=m.job_id LEFT JOIN job_states s ON s.user_id=?1 AND s.job_id=j.id';
function error(requestId: string, code: string, message: string) {
  return { error: { code, message, requestId } };
}

routes.get('/', async (c) => {
  const result = discoverQuery.safeParse(c.req.query());
  if (!result.success)
    return c.json(error(c.var.requestId, 'INVALID_QUERY', 'Check filters, limit and cursor'), 400);
  const { scope, snapshot } = c.var.head;
  const { q, view, fit, priority, sort, limit, cursor } = result.data;
  const conditions = ['j.snapshot=?'];
  const values = [c.var.actor, snapshot];
  const f = result.data;
  if (view !== 'saved' && view !== 'hidden')
    conditions.push(`NOT EXISTS (SELECT 1 FROM board_roles br JOIN board_listings bl USING(snapshot,external_id)
 WHERE br.snapshot=j.snapshot AND br.job_id=j.id AND (br.active=0 OR (bl.metadata->>'$.expiresAt')<=strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  if (f.runId) {
    conditions.push(
      'EXISTS (SELECT 1 FROM run_jobs r WHERE r.user_id=?1 AND r.job_id=j.id AND r.run_id=?)',
    );
    values.push(f.runId);
  }
  if (view === 'hidden') conditions.push('s.hidden=1');
  else if (view === 'saved') conditions.push('s.saved=1');
  else conditions.push('coalesce(s.hidden,0)=0');
  if (f.read) conditions.push('coalesce(s.is_read,0)=' + Number(f.read === 'read'));
  if (f.saved) conditions.push('coalesce(s.saved,0)=' + Number(f.saved === 'yes'));
  if (f.completeness) conditions.push('j.needs_info=' + Number(f.completeness === 'needs-info'));
  if (f.minScore !== undefined) {
    conditions.push('m.score>=CAST(? AS INTEGER)');
    values.push(String(f.minScore));
  }
  if (f.since) {
    conditions.push('j.first_seen_at>=?');
    values.push(f.since);
  }
  for (const [val, col] of [
    [f.location, 'j.location'],
    [f.skill, 'j.skills'],
    [f.experience, 'j.experience'],
  ] as const) {
    if (!val) continue;
    if (val === 'unknown') conditions.push(col + ' IS NULL');
    else {
      conditions.push('instr(lower(' + col + '),lower(?))>0');
      values.push(val);
    }
  }
  if (f.source) {
    conditions.push(
      'EXISTS(SELECT 1 FROM job_sources js JOIN posts p ON p.snapshot=js.snapshot AND p.content_hash=js.content_hash WHERE js.snapshot=j.snapshot AND js.job_id=j.id AND instr(lower(p.source),lower(?))>0)',
    );
    values.push(f.source);
  }
  const modes = {
    remote: "j.search_text LIKE '%remote%'",
    hybrid: "j.search_text LIKE '%hybrid%'",
    onsite:
      "(j.search_text LIKE '%onsite%' OR j.search_text LIKE '%on-site%' OR j.search_text LIKE '%on site%')",
  };
  const levels = {
    intern: "j.title LIKE '%intern%'",
    fresher: "j.title LIKE '%fresher%'",
    junior: "j.title LIKE '%junior%'",
    middle: "(j.title LIKE '%middle%' OR j.title LIKE '%mid-level%')",
    senior: "j.title LIKE '%senior%'",
  };
  if (f.level)
    conditions.push(
      f.level === 'unknown' ? 'NOT (' + Object.values(levels).join(' OR ') + ')' : levels[f.level],
    );
  if (f.mode)
    conditions.push(
      f.mode === 'unknown' ? 'NOT (' + Object.values(modes).join(' OR ') + ')' : modes[f.mode],
    );
  if (f.minSalary !== undefined) {
    // Import reports have no structured salary. Only consider explicit VND amounts in the original post.
    const candidates = await c.env.DB.prepare('SELECT hash,body FROM post_contents WHERE snapshot=?')
      .bind(snapshot)
      .all<{ hash: string; body: string }>();
    const hashes = candidates.results
      .filter((row) => salaryCeiling(row.body) >= (f.minSalary ?? 0))
      .map((row) => row.hash);
    conditions.push(
      'EXISTS (SELECT 1 FROM job_sources js WHERE js.snapshot=j.snapshot AND js.job_id=j.id AND js.content_hash IN (SELECT value FROM json_each(?)))',
    );
    values.push(JSON.stringify(hashes));
  }
  if (f.salary)
    conditions.push(
      (f.salary === 'unknown' ? 'NOT ' : '') +
        "(j.search_text LIKE '%trieu%' OR j.search_text GLOB '*[0-9]tr*' OR j.search_text LIKE '%million%' OR j.search_text LIKE '%usd%' OR j.search_text LIKE '%vnd%' OR j.search_text LIKE '%$%')",
    );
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
    priority: `(m.fit='low'),coalesce((SELECT key FROM json_each((SELECT payload FROM preferences WHERE user_id=?1 ORDER BY revision DESC LIMIT 1),'$.order') WHERE value=m.priority),m.rank),m.score DESC,j.id`,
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
  const items = rows.results.slice(0, limit).map((row) => ({
    ...row,
    read: !!row.read,
    saved: !!row.saved,
    hidden: !!row.hidden,
    needsInfo: Boolean(row.needsInfo),
  }));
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
      `SELECT ${columns},m.reason,pc.body,pc.hash,coalesce(s.notes,'') notes,
 (SELECT body FROM job_revisions WHERE user_id=?1 AND job_id=j.id ORDER BY revision DESC LIMIT 1) supplement,
 (SELECT coalesce(max(revision),0) FROM job_revisions WHERE user_id=?1 AND job_id=j.id) jdRevision FROM ${tables}
 JOIN job_sources js ON js.snapshot=j.snapshot AND js.job_id=j.id
 JOIN post_contents pc ON pc.snapshot=js.snapshot AND pc.hash=js.content_hash
 WHERE j.snapshot=? AND j.id=?`,
    )
    .bind(c.var.actor, snapshot, id)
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
    .bind(c.var.actor, snapshot, row.hash, id)
    .all();
  return c.json(
    detailResult.parse({
      ...row,
      read: !!row.read,
      saved: !!row.saved,
      hidden: !!row.hidden,
      needsInfo: Boolean(row.needsInfo),
      sources: sources.results,
      related: related.results,
    }),
  );
});
export function salaryCeiling(body: string) {
  const amounts = [
    ...searchKey(body).matchAll(
      /\b(\d{1,3}(?:[.,]\d{1,2})?)\s*(?:trieu|tr|million)\b|\b(\d{1,3})[., ]?000[., ]?000\s*(?:vnd|d)\b/g,
    ),
  ];
  return Math.max(-1, ...amounts.map((m) => Number((m[1] ?? m[2]!).replace(',', '.'))));
}
export default routes;
