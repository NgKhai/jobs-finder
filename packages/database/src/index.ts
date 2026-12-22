import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
// Static, synthetic records only. Never point the public endpoint at personal tables.
export const demoJobs = sqliteTable('demo_jobs', {
  id: text().primaryKey(),
  title: text().notNull(),
  company: text().notNull(),
  location: text().notNull(),
  score: integer().notNull(),
  skills: text({ mode: 'json' }).$type<string[]>().notNull(),
  summary: text().notNull(),
});
