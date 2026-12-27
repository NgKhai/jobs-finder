import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
const dir = new URL('../migrations/', import.meta.url);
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
