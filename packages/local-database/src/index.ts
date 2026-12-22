import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
const dir = new URL('../migrations/', import.meta.url);
export const outbox = sqliteTable('outbox', {
  eventId: text('event_id').primaryKey(),
  payload: text().notNull(),
  status: text().notNull().default('pending'),
  createdAt: text('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});
export function migrate(db: DatabaseSync) {
  db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
  for (const name of readdirSync(dir)
    .filter((x) => x.endsWith('.sql'))
    .sort()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!db.prepare('SELECT 1 FROM migrations WHERE name=?').get(name)) {
        db.exec(readFileSync(new URL(name, dir), 'utf8'));
        db.prepare('INSERT INTO migrations VALUES (?)').run(name);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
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
