import { Hono } from 'hono';
import { requestId } from 'hono/request-id';
import { drizzle } from 'drizzle-orm/d1';
import { desc, sql } from 'drizzle-orm';
import { demoJobs } from '@jobs/database';
import { healthSchema, querySchema, jobsSchema, errorSchema } from '@jobs/contracts';
import { healthPath, demoPath, jobsPath } from '@jobs/shared';
import discover from './discover';

const app = new Hono<{ Bindings: { DB: D1Database }; Variables: { requestId: string } }>();
app.use('*', requestId());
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
export default app;
