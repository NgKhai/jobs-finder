import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { migrate, seed } from './index.ts';
test('replaying migrations and fixtures never queues duplicates', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  for (let i = 0; i < 2; i++) {
    migrate(db);
    await seed(db);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM outbox').get()?.n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM outbox WHERE status='pending'").get()?.n, 0);
});
