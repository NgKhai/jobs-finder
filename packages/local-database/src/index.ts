import { DatabaseSync } from 'node:sqlite';

import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const outbox = sqliteTable('outbox', {
  eventId: text('event_id').primaryKey(),
  payload: text().notNull(),
  status: text().notNull().default('pending'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});
export { migrate } from './migrate.ts';
export async function seed(db: DatabaseSync) {
  const orm = drizzle(async (query, params, method) => {
    if (method !== 'run') throw Error('Expected a write');
    db.prepare(query).run(...params);
    return { rows: [] };
  });
  await orm
    .insert(outbox)
    .values({ eventId: 'demo-check', payload: '{"fixture":true}', status: 'synced' })
    .onConflictDoNothing()
    .run();
}
