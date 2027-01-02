import { resolveJobs } from './duplicates';
import { Hono } from 'hono';
import { discoverQuery, listResult, jobId, detailResult } from '@jobs/contracts';
import { searchKey } from '@jobs/shared';

import { type Env } from './access';
const routes = new Hono<Env>();
const root = 'coalesce(alias.root,j.id)';
const linkCount = `(SELECT count(DISTINCT x.url) FROM job_source_links x WHERE x.snapshot=j.snapshot AND x.job_id IN (SELECT j.id UNION ALL SELECT member FROM mapping WHERE mapping.root=${root}))`;
const prefix = 'WITH mapping AS (SELECT key member,value root FROM json_each(?3))';
const expired =
  "(coalesce(br.active,1)=0 OR coalesce((bl.metadata->>'$.expiresAt')<=strftime('%Y-%m-%dT%H:%M:%fZ','now'),0))";
const columns = `coalesce(s.saved,0) saved,coalesce(s.hidden,0) hidden,coalesce(s.is_read,0) AS read,coalesce(s.revision,0) revision,j.id,j.title,j.location,j.experience,j.skills,j.first_seen_at AS firstSeenAt,
 j.needs_info AS needsInfo,m.fit,m.priority,m.score,
 bl.metadata->>'$.employer' employer,bl.metadata->>'$.salary' salary,bl.metadata->>'$.workMode' workMode,bl.metadata->>'$.seniority' seniority,bl.metadata->>'$.postedAt' postedAt,bl.metadata->>'$.expiresAt' expiresAt,
 ${expired} AS inactive,alias.root IS NOT NULL AS merged,${linkCount} AS sourceCount`;
const tables =
  'jobs j JOIN job_matches m ON j.snapshot=m.snapshot AND j.id=m.job_id LEFT JOIN job_states s ON s.user_id=?1 AND s.job_id=j.id LEFT JOIN mapping alias ON alias.member=j.id LEFT JOIN board_roles br ON br.snapshot=j.snapshot AND br.job_id=j.id LEFT JOIN board_listings bl ON bl.snapshot=j.snapshot AND bl.external_id=br.external_id';
function error(requestId: string, code: string, message: string) {
  return { error: { code, message, requestId } };
}

routes.get('/', async (c) => {
  const result = discoverQuery.safeParse(c.req.query());
  if (!result.success)
    return c.json(error(c.var.requestId, 'INVALID_QUERY', 'Check filters, limit and cursor'), 400);
  const { scope, snapshot } = c.var.head;
  const { q, view, fit, priority, sort, limit, cursor } = result.data;
  const plan = await resolveJobs(c.env.DB, snapshot, c.var.actor);
  const conditions = ['j.snapshot=?2'];
  const values = [c.var.actor, snapshot, JSON.stringify(plan.aliases)];
  const f = result.data;
  if (f.deadline === 'expired') conditions.push(view === 'recommended' ? '0' : expired);
  else if ((view !== 'saved' && view !== 'hidden') || f.deadline) conditions.push('NOT ' + expired);
  if (f.deadline === 'active') conditions.push("bl.metadata->>'$.expiresAt' IS NOT NULL");
  if (f.deadline === 'unknown') conditions.push("bl.metadata->>'$.expiresAt' IS NULL");
  if (f.deadline === 'soon')
    conditions.push("(bl.metadata->>'$.expiresAt')<=strftime('%Y-%m-%dT%H:%M:%fZ','now','+7 days')");
  if (f.company) {
    conditions.push("instr(lower(bl.metadata->>'$.employer'),lower(?))>0");
    values.push(f.company);
  }
  if (f.grouping === 'multiple') conditions.push(linkCount + '>1');
  if (f.grouping === 'merged') conditions.push('alias.root IS NOT NULL');
  if (f.grouping === 'suspected') {
    conditions.push('j.id IN (SELECT value FROM json_each(?))');
    values.push(JSON.stringify(plan.pending));
  }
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
      'EXISTS(SELECT 1 FROM job_source_links p WHERE p.snapshot=j.snapshot AND p.job_id=j.id AND instr(lower(p.source),lower(?))>0)',
    );
    values.push(f.source);
  }
  const modes = {
    remote: "j.search_text LIKE '%remote%'",
    hybrid: "j.search_text LIKE '%hybrid%'",
    onsite:
      "(j.search_text LIKE '%onsite%' OR j.search_text LIKE '%on-site%' OR j.search_text LIKE '%on site%')",
  };
  const levelText = "lower(j.title||' '||coalesce(bl.metadata->>'$.seniority',''))";
  const levels = {
    intern: levelText + " LIKE '%intern%'",
    fresher: levelText + " LIKE '%fresher%'",
    junior: levelText + " LIKE '%junior%'",
    middle: '(' + levelText + " LIKE '%middle%' OR " + levelText + " LIKE '%mid-level%')",
    senior: levelText + " LIKE '%senior%'",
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
    .prepare(`${prefix} SELECT count(DISTINCT ${root}) AS total FROM ${tables} WHERE ${where}`)
    .bind(...values)
    .first<number>('total');
  const [version, after] = cursor?.split(':') ?? [];
  if (cursor && version !== snapshot)
    return c.json(error(c.var.requestId, 'STALE_CURSOR', 'Refresh job list'), 409);
  const rows = await db
    .prepare(
      `${prefix}, choices AS (
 SELECT j.id,row_number() OVER (PARTITION BY ${root} ORDER BY (j.id<>${root}),${order}) AS pick FROM ${tables} WHERE ${where}
 ),ranked AS (
 SELECT j.id,row_number() OVER (ORDER BY ${order}) AS pos FROM ${tables} JOIN choices ON choices.id=j.id AND choices.pick=1 WHERE j.snapshot=?2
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
    inactive: !!row.inactive,
    merged: !!row.merged,
    suspected: plan.pending.includes(String(row.id)),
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
  const plan = await resolveJobs(db, snapshot, c.var.actor);
  const row = await db
    .prepare(
      `${prefix} SELECT ${columns},m.reason,pc.body,pc.hash,coalesce(s.notes,'') notes,
 (SELECT body FROM job_revisions WHERE user_id=?1 AND job_id=j.id ORDER BY revision DESC LIMIT 1) supplement,
 (SELECT coalesce(max(revision),0) FROM job_revisions WHERE user_id=?1 AND job_id=j.id) jdRevision FROM ${tables}
 JOIN job_sources js ON js.snapshot=j.snapshot AND js.job_id=j.id
 JOIN post_contents pc ON pc.snapshot=js.snapshot AND pc.hash=js.content_hash
 WHERE j.snapshot=?2 AND j.id=?4`,
    )
    .bind(c.var.actor, snapshot, JSON.stringify(plan.aliases), id)
    .first();
  if (!row) return c.notFound();
  const members = [...(plan.groups.get(id) ?? [id])];
  const sources = await db
    .prepare(
      'SELECT url,source AS "group",first_seen_at AS firstSeenAt FROM job_source_links WHERE snapshot=? AND job_id IN (SELECT value FROM json_each(?)) GROUP BY url ORDER BY first_seen_at,url',
    )
    .bind(snapshot, JSON.stringify(members))
    .all();
  const related = await db
    .prepare(
      `${prefix} SELECT j.id,j.title,m.score FROM ${tables}
 JOIN job_sources js ON js.snapshot=j.snapshot AND js.job_id=j.id
 WHERE j.snapshot=?2 AND js.content_hash=?4 AND j.id<>?5 ORDER BY m.rank,m.score DESC,j.id`,
    )
    .bind(c.var.actor, snapshot, JSON.stringify(plan.aliases), row.hash, id)
    .all();
  return c.json(
    detailResult.parse({
      ...row,
      inactive: !!row.inactive,
      merged: !!row.merged,
      suspected: plan.pending.includes(String(row.id)),
      read: !!row.read,
      saved: !!row.saved,
      hidden: !!row.hidden,
      needsInfo: Boolean(row.needsInfo),
      members: members
        .filter((m) => m !== id)
        .map((m) => ({ id: m, title: plan.jobs.get(m)?.title ?? '' })),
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
