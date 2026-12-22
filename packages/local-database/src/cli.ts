import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { migrate, seed } from './index.ts';
const directory = new URL('../../../data/', import.meta.url);
mkdirSync(directory, { recursive: true });
const db = new DatabaseSync(new URL('foundation.sqlite', directory));
try {
  if (process.argv[2] === 'migrate') migrate(db);
  else if (process.argv[2] === 'seed') await seed(db);
  else throw Error('Expected migrate or seed');
} finally {
  db.close();
}
