import { candidates, type Vacancy, type Pair } from '../../../packages/contracts/src/duplicates.ts';
import { duplicateChange as change } from '@jobs/contracts';
import { Hono } from 'hono';
import { type Env, failure } from './access';
import { stmt } from './events';

type Decision = {
  left: string;
  right: string;
  revision: number;
  action: 'merge' | 'separate' | 'undo';
  reason: Pair['reason'];
};
type Row = Vacancy & { inactive: number; needs: number; expires: string | null; size: number };
export async function resolveJobs(db: D1Database, snapshot: string, user: string) {
  const q = stmt(db);
  const [rows, history] = await Promise.all([
    q(
      `SELECT j.id,j.title,j.location,j.skills,j.experience,j.first_seen_at AS seen,j.needs_info needs,
 pc.hash,substr(pc.body,1,600) body,length(pc.body) size,coalesce(br.external_id,pc.hash) source,
 coalesce(1-br.active,0) inactive,bl.metadata->>'$.employer' employer,bl.metadata->>'$.expiresAt' expires,
 bl.metadata->>'$.postedAt' posted,bl.metadata->>'$.requisition' requisition,bl.metadata->>'$.verifiedApply' verifiedApply
 FROM jobs j JOIN job_sources js ON j.snapshot=js.snapshot AND j.id=js.job_id
 JOIN post_contents pc ON js.snapshot=pc.snapshot AND js.content_hash=pc.hash
 LEFT JOIN board_roles br ON br.snapshot=j.snapshot AND br.job_id=j.id
 LEFT JOIN board_listings bl ON bl.snapshot=j.snapshot AND bl.external_id=br.external_id
 WHERE j.snapshot=? ORDER BY j.id`,
      snapshot,
    ).all<Row>(),
    q(
      `SELECT left_id AS "left",right_id AS "right",action,reason,max(revision) revision FROM merge_history WHERE user_id=? AND snapshot=? GROUP BY left_id,right_id`,
      user,
      snapshot,
    ).all<Decision>(),
  ]);
  const jobs = new Map(rows.results.map((v) => [v.id, v]));
  const pairs = candidates([...jobs.values()].filter((v) => !v.inactive));
  const index = new Map(pairs.map((p) => [p.left + p.right, p]));
  const decisions = new Map(history.results.map((d) => [d.left + d.right, d]));
  for (const d of history.results)
    if (!index.has(d.left + d.right) && d.action !== 'undo')
      index.set(d.left + d.right, { ...d, automatic: false });
  const links = [...index.values()].map((p) => {
    const d = decisions.get(p.left + p.right);
    const state = d && d.action !== 'undo' ? d.action : p.automatic ? 'automatic' : 'pending';
    return { ...p, state, revision: d?.revision ?? 0 };
  });
  const groups = new Map<string, Set<string>>();
  const separate = new Set(links.filter((p) => p.state === 'separate').map((p) => p.left + p.right));
  for (const link of links.sort((a, b) => Number(b.state === 'merge') - Number(a.state === 'merge'))) {
    if (link.state !== 'merge' && link.state !== 'automatic') continue;
    const a = groups.get(link.left) ?? new Set([link.left]),
      b = groups.get(link.right) ?? new Set([link.right]);
    if (a === b) continue;
    if (
      [...a].some((x) =>
        [...b].some(
          (y) => jobs.get(x)?.source === jobs.get(y)?.source || separate.has(x < y ? x + y : y + x),
        ),
      )
    ) {
      link.state = 'pending';
      continue;
    }
    for (const member of b) a.add(member);
    for (const member of a) groups.set(member, a);
  }
  const aliases: Record<string, string> = {};
  const expired = (r: Row) => r.inactive || !!(r.expires && Date.parse(r.expires) <= Date.now());
  for (const members of new Set(groups.values())) {
    const best = [...members]
      .map((x) => jobs.get(x)!)
      .sort(
        (a, b) =>
          Number(expired(a)) - Number(expired(b)) ||
          a.needs - b.needs ||
          Number(!!b.employer) - Number(!!a.employer) ||
          b.size - a.size ||
          a.id.localeCompare(b.id),
      )[0]!;
    for (const id of members) aliases[id] = best.id;
  }
  // A manual decision on one role cannot imply a match with a sibling role.
  const visible = links.filter((p) => {
    if (p.state !== 'pending') return true;
    const left = groups.get(p.left) ?? new Set([p.left]),
      right = groups.get(p.right) ?? new Set([p.right]);
    return (
      left !== right &&
      ![...left].some((x) =>
        [...right].some(
          (y) => jobs.get(x)?.source === jobs.get(y)?.source || separate.has(x < y ? x + y : y + x),
        ),
      )
    );
  });
  const pending = [
    ...new Set(visible.filter((p) => p.state === 'pending').flatMap((p) => [p.left, p.right])),
  ];
  return { jobs, links: visible, aliases, groups, pending };
}

const app = new Hono<Env>();
app.get('/duplicates', async (c) => {
  const { snapshot } = c.var.head;
  const { jobs, links } = await resolveJobs(c.env.DB, snapshot, c.var.actor);
  function summary(id: string) {
    const v = jobs.get(id)!;
    return {
      id,
      title: v.title,
      employer: v.employer,
      location: v.location,
      experience: v.experience,
      skills: v.skills,
      seen: v.seen,
      excerpt: v.body,
      expires: v.expires,
    };
  }
  return c.json({
    snapshot,
    pairs: links.map((p) => ({ ...p, left: summary(p.left), right: summary(p.right) })),
  });
});
app.post('/duplicates', async (c) => {
  const body = change.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return failure(c, 400, 'INVALID_PAIR');
  const { left, right, snapshot, revision, action } = body.data;
  if (snapshot !== c.var.head.snapshot) return failure(c, 409, 'STALE_SNAPSHOT');
  const { links } = await resolveJobs(c.env.DB, snapshot, c.var.actor);
  const pair = links.find((p) => p.left === left && p.right === right);
  if (!pair) return c.notFound();
  if (pair.revision !== revision) return failure(c, 409, 'STALE_PAIR');
  const r = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO merge_history(user_id,snapshot,left_id,right_id,revision,action,reason) VALUES(?,?,?,?,?,?,?)`,
  )
    .bind(c.var.actor, snapshot, left, right, revision + 1, action, pair.reason)
    .run();
  if (!r.meta.changes) return failure(c, 409, 'STALE_PAIR');
  return c.json({ revision: revision + 1 });
});
export default app;
