import duplicates from './duplicates';
import career from './career';
import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import { drizzle } from 'drizzle-orm/d1';
import { desc, sql } from 'drizzle-orm';
import { demoJobs } from '@jobs/database';
import { healthSchema, querySchema, jobsSchema, errorSchema } from '@jobs/contracts';
import { healthPath, demoPath, jobsPath } from '@jobs/shared';
import { browser, device } from './cloud';
import workspace, { protect } from './workspace';
import discover from './discover';

import { auth, identity, me, type Env } from './access';
const app = new Hono<Env>();
app.use('*', requestId());
app.route('/api/v1/auth', auth);
app.get('/api/v1/me', me);
for (const path of [
  'duplicates',
  'profiles',
  'applications',
  'cv-versions',
  'jobs',
  'overview',
  'preferences',
  'imports',
  'settings',
  'sources',
  'devices',
  'commands',
  'runs',
  'usage',
  'notifications',
  'agent-settings',
  'analysis',
])
  app.use('/api/v1/' + path + '/*', protect);
app.route('/api/v1', workspace);
app.route('/api/v1', browser);
app.route('/api/v1', career);
app.route('/api/v1/agent', device);
app.route('/api/v1', duplicates);
app.route(jobsPath, discover);
function failure(requestId: string, code: string, message: string) {
  return errorSchema.parse({ error: { requestId, code, message } });
}
app.notFound((c) => c.json(failure(c.var.requestId, 'NOT_FOUND', 'Unknown endpoint'), 404));
app.onError((error, c) => {
  console.error(c.var.requestId, error.name);
  return c.json(failure(c.var.requestId, 'INTERNAL_ERROR', 'Request failed'), 500);
});
app.get(healthPath, async (c) => {
  try {
    const db = drizzle(c.env.DB);
    await db.get(sql`SELECT 1`);
  } catch {
    return c.json(failure(c.var.requestId, 'DB_UNAVAILABLE', 'Database unavailable'), 503);
  }
  return c.json(healthSchema.parse({ status: 'ok', database: 'connected' }));
});
app.get(demoPath, async (c) => {
  if (c.env?.STAGE) return c.notFound();
  const query = querySchema.safeParse(c.req.query());
  if (!query.success)
    return c.json(failure(c.var.requestId, 'INVALID_QUERY', 'Expected limit between 1 and 20'), 400);
  const db = drizzle(c.env.DB);
  const items = await db
    .select()
    .from(demoJobs)
    .orderBy(desc(demoJobs.score), demoJobs.id)
    .limit(query.data.limit);
  return c.json(jobsSchema.parse({ items }));
});
app.get('*', async (c) => {
  const { path } = c.req;
  if (path === '/api' || path.startsWith('/api/') || !c.env?.ASSETS) return c.notFound();
  const url = new URL(c.req.url);
  if (url.origin !== c.env.APP_ORIGIN) return c.notFound();
  if (path === '/app' || path.startsWith('/app/')) {
    c.header('Cache-Control', 'private, no-store');
    if (!(await identity(c))) return c.redirect('/login');
  }
  if (path.startsWith('/assets/')) return c.env.ASSETS.fetch(c.req.raw);
  url.pathname = '/index.html';
  url.search = '';
  const html = await c.env.ASSETS.fetch(new Request(url));
  const headers = new Headers(html.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  );
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Content-Type-Options', 'nosniff');
  return new Response(html.body, { status: html.status, headers });
});
export default app;
