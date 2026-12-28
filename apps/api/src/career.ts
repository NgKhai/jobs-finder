import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';

import {
  resume,
  profileInput,
  versionInput,
  createApplication,
  editApplication,
  applicationFilters,
  matchVersion,
  pdfLimit,
  type Resume,
} from '@jobs/contracts';
import { failure, type Env } from './access';
import { stmt } from './events';

const career = new Hono<Env>();
const invalid = (c: Context<Env>) => failure(c, 400, 'INVALID_INPUT');
const conflict = (c: Context<Env>) => failure(c, 409, 'REFRESH_REQUIRED');
const body = (c: Context<Env>) => c.req.json().catch(() => null);
const versionQuery = `SELECT v.id,p.name,v.profile_id AS profileId,v.version,v.snapshot,v.created,
 f.checksum,length(f.data) bytes,coalesce(s.version_id=v.id,0) active,
 (SELECT count(*) FROM applications a WHERE a.user_id=v.user_id AND a.cv_version_id=v.id) uses,
 EXISTS(SELECT 1 FROM applications a WHERE a.user_id=v.user_id AND a.cv_version_id=v.id AND a.status<>'Draft') locked
 FROM cv_versions v JOIN cv_profiles p ON p.id=v.profile_id
 LEFT JOIN cv_selected s ON s.user_id=v.user_id LEFT JOIN cv_files f ON f.version_id=v.id
 WHERE v.user_id=?`;
career.get('/profiles', async (c) => {
  const q = stmt(c.env.DB),
    u = c.var.actor;
  const rows = await q(versionQuery + ' ORDER BY v.created DESC,v.version DESC', u).all();
  const agent = await q('SELECT profile,version FROM agent_ownership WHERE user_id=?', u).first();
  return c.json({
    versions: rows.results.map((row) => ({ ...row, snapshot: JSON.parse(String(row.snapshot)) })),
    agent: agent?.profile
      ? { profile: JSON.parse(String(agent.profile)), version: agent.version }
      : null,
  });
});
career.post('/profiles', async (c) => {
  const input = profileInput.safeParse(await body(c));
  if (!input.success) return invalid(c);
  const q = stmt(c.env.DB),
    u = c.var.actor,
    p = crypto.randomUUID(),
    id = crypto.randomUUID();
  const [inserted] = await c.env.DB.batch([
    q('INSERT OR IGNORE INTO cv_profiles VALUES(?,?,?) RETURNING id', p, u, input.data.name),
    q(
      'INSERT INTO cv_versions SELECT ?,?,?,1,?,? WHERE EXISTS(SELECT 1 FROM cv_profiles WHERE id=?)',
      id,
      u,
      p,
      JSON.stringify(input.data.snapshot),
      Date.now(),
      p,
    ),
    q(
      'INSERT OR IGNORE INTO cv_selected SELECT ?,? WHERE EXISTS(SELECT 1 FROM cv_versions WHERE id=?)',
      u,
      id,
      id,
    ),
  ]);
  return inserted?.results.length ? c.json({ id, profileId: p }, 201) : conflict(c);
});
career.post('/profiles/:id/versions', async (c) => {
  const input = versionInput.safeParse(await body(c));
  if (!input.success) return invalid(c);
  const { previous, snapshot } = input.data,
    id = crypto.randomUUID();
  const row = await stmt(c.env.DB)(
    `INSERT INTO cv_versions
 SELECT ?,user_id,id,?,?,? FROM cv_profiles p WHERE user_id=? AND id=?
 AND (SELECT max(version) FROM cv_versions WHERE profile_id=p.id)=? RETURNING id`,
    id,
    previous + 1,
    JSON.stringify(snapshot),
    Date.now(),
    c.var.actor,
    c.req.param('id'),
    previous,
  ).first();
  return row ? c.json({ id }, 201) : conflict(c);
});
career.post('/cv-versions/:id/select', async (c) => {
  const row = await stmt(c.env.DB)(
    'INSERT OR REPLACE INTO cv_selected SELECT user_id,id FROM cv_versions WHERE user_id=? AND id=? RETURNING version_id',
    c.var.actor,
    c.req.param('id'),
  ).first();
  return row ? c.json({ ok: true }) : c.notFound();
});
// Publish only matching fields. Do not pass contact data or PDF bytes to the agent.
function matching(s: Resume) {
  const { years, skills, targets, avoid } = s;
  return {
    years,
    summary: [s.summary, s.experience, s.projects, s.education, s.languages].filter(Boolean).join('\n'),
    skills,
    targets,
    avoid,
  };
}
career.post('/cv-versions/:id/matching', async (c) => {
  const input = matchVersion.safeParse(await body(c));
  if (!input.success) return invalid(c);
  const u = c.var.actor,
    q = stmt(c.env.DB);
  const data = await q(
    'SELECT snapshot FROM cv_versions WHERE user_id=? AND id=?',
    u,
    c.req.param('id'),
  ).first<string>('snapshot');
  if (!data) return c.notFound();
  const profile = matching(resume.parse(JSON.parse(data)));
  if (profile.summary.length > 4000) return failure(c, 400, 'SUMMARY_TOO_LONG');
  const row = await q(
    'UPDATE agent_ownership SET profile=?,version=version+1 WHERE user_id=? AND version=? AND profile IS NOT NULL RETURNING version',
    JSON.stringify(profile),
    u,
    input.data.version,
  ).first();
  return row ? c.json(row) : conflict(c);
});
const filePath = '/cv-versions/:id/file';
career.post(
  filePath,
  bodyLimit({ maxSize: pdfLimit, onError: (c) => c.json({ error: 'too_large' }, 413) }),
  async (c) => {
    const u = c.var.actor,
      id = c.req.param('id'),
      q = stmt(c.env.DB);
    if (!(await q('SELECT id FROM cv_versions WHERE user_id=? AND id=?', u, id).first()))
      return c.notFound();
    const data = await c.req.arrayBuffer(),
      bytes = new Uint8Array(data),
      decode = new TextDecoder();
    const trailer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(decode.decode(bytes.slice(-1024)));
    const offset = Number(trailer?.[1]);
    const xref = decode.decode(bytes.subarray(offset, offset + 100));
    if (
      !Number.isSafeInteger(offset) ||
      offset < 9 ||
      offset >= bytes.length ||
      !/^(xref\s|\d+\s+\d+\s+obj\b)/.test(xref) ||
      !/^%PDF-(1\.[0-7]|2\.0)/.test(decode.decode(bytes.subarray(0, 10)))
    )
      return invalid(c);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    const added = await q(
      `INSERT OR IGNORE INTO cv_files SELECT ?,?,? WHERE NOT EXISTS
 (SELECT 1 FROM applications WHERE user_id=? AND cv_version_id=? AND status<>'Draft') RETURNING checksum`,
      id,
      hash,
      data,
      u,
      id,
    ).first();
    return added ? c.json(added, 201) : conflict(c);
  },
);
career.get(filePath, async (c) => {
  const row = await stmt(c.env.DB)(
    `SELECT f.data FROM cv_files f JOIN cv_versions v ON v.id=f.version_id
 WHERE v.user_id=? AND v.id=?`,
    c.var.actor,
    c.req.param('id'),
  ).first<{ data: number[] | ArrayBuffer }>();
  if (!row) return c.notFound();
  return new Response(new Uint8Array(row.data), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition':
        (c.req.query('download') === '1' ? 'attachment' : 'inline') + '; filename="resume.pdf"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': "frame-ancestors 'self'",
    },
  });
});

async function vacancy(c: Context<Env>, id: string) {
  return stmt(c.env.DB)(
    `SELECT title,(SELECT url FROM posts WHERE snapshot=j.snapshot AND content_hash=js.content_hash ORDER BY first_seen_at LIMIT 1) url
 FROM jobs j JOIN job_sources js ON j.snapshot=js.snapshot AND j.id=js.job_id WHERE j.snapshot=? AND j.id=?
 UNION ALL SELECT substr(body,1,110),url FROM job_imports WHERE user_id=? AND id=? LIMIT 1`,
    c.var.head.snapshot,
    id,
    c.var.actor,
    id,
  ).first<{ title: string; url: string | null }>();
}
career.get('/applications/job/:id', async (c) => {
  const job = await vacancy(c, c.req.param('id'));
  return job ? c.json(job) : c.notFound();
});
career.get('/applications', async (c) => {
  const query = applicationFilters.safeParse(c.req.query());
  if (!query.success) return invalid(c);
  const { status, jobId, cvVersion, page } = query.data;
  const where = ['user_id=?'],
    params = [c.var.actor];
  for (const [column, value] of [
    ['status', status],
    ['job_id', jobId],
    ['cv_version_id', cvVersion],
  ] as const)
    if (value) {
      where.push(column + '=?');
      params.push(value);
    }
  const rows = await stmt(c.env.DB)(
    `SELECT id,job_id jobId,title,company,cv_version_id cvVersion,method,recipient,status,applied_at appliedAt,notes,revision,updated
 FROM applications WHERE ${where.join(' AND ')} ORDER BY updated DESC,id LIMIT 31 OFFSET ?`,
    ...params,
    (page - 1) * 30,
  ).all();
  return c.json({ items: rows.results.slice(0, 30), more: rows.results.length > 30 });
});
career.get('/applications/:id/events', async (c) => {
  const result = await stmt(c.env.DB)(
    `SELECT e.* FROM application_events e JOIN applications a ON a.id=e.application_id
 WHERE a.user_id=? AND a.id=? ORDER BY e.revision DESC`,
    c.var.actor,
    c.req.param('id'),
  ).all();
  return result.results.length ? c.json(result.results) : c.notFound();
});
async function ownsVersion(c: Context<Env>, id: string | null) {
  return (
    !id ||
    !!(await stmt(c.env.DB)(
      'SELECT id FROM cv_versions WHERE user_id=? AND id=?',
      c.var.actor,
      id,
    ).first())
  );
}
career.post('/applications', async (c) => {
  const parsed = createApplication.safeParse(await body(c));
  if (!parsed.success) return invalid(c);
  const { jobId, company, method, recipient, status, notes, appliedAt, cvVersion, allowDuplicate } =
    parsed.data;
  if ((status === 'Draft') !== (appliedAt === null)) return invalid(c);
  const job = await vacancy(c, jobId);
  if (!job || !(await ownsVersion(c, cvVersion))) return c.notFound();
  const id = crypto.randomUUID(),
    u = c.var.actor;
  const row = await stmt(c.env.DB)(
    `INSERT INTO applications
 SELECT ?,?,?,?,?,?,?,?,?,?,?,1,? WHERE ?=1 OR NOT EXISTS(SELECT 1 FROM applications WHERE user_id=? AND job_id=?) RETURNING id`,
    id,
    u,
    jobId,
    job.title,
    company,
    cvVersion,
    method,
    recipient,
    status,
    appliedAt,
    notes,
    Date.now(),
    Number(allowDuplicate),
    u,
    jobId,
  ).first();
  return row ? c.json({ id }, 201) : failure(c, 409, 'DUPLICATE_JOB');
});
career.patch('/applications/:id', async (c) => {
  const parsed = editApplication.safeParse(await body(c));
  if (!parsed.success) return invalid(c);
  const { revision, company, method, recipient, status, notes, appliedAt, cvVersion } = parsed.data;
  if ((status === 'Draft') !== (appliedAt === null)) return invalid(c);
  if (!(await ownsVersion(c, cvVersion))) return c.notFound();
  const row = await stmt(c.env.DB)(
    `UPDATE applications SET company=?,cv_version_id=?,method=?,recipient=?,status=?,applied_at=?,notes=?,revision=revision+1,updated=?
 WHERE user_id=? AND id=? AND revision=? AND (status='Draft' OR (?<>'Draft' AND cv_version_id IS ?)) RETURNING revision`,
    company,
    cvVersion,
    method,
    recipient,
    status,
    appliedAt,
    notes,
    Date.now(),
    c.var.actor,
    c.req.param('id'),
    revision,
    status,
    cvVersion,
  ).first();
  return row ? c.json(row) : conflict(c);
});
export default career;
