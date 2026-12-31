// A restored workspace never inherits a browser session or device identity.
import { DatabaseSync, backup } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const [action, source, target] = process.argv.slice(2);
if (!['backup', 'restore'].includes(action) || !source || !target)
  throw Error('Use backup|restore SOURCE NEW_DIRECTORY');
const files = [
  'data/agent.sqlite',
  'data/profile.json',
  ...['groups.json', 'boards.json', 'email.json'].filter((name) => existsSync(join(source, name))),
];
const digest = (root) =>
  Object.fromEntries(
    files.map((file) => [
      file,
      createHash('sha256')
        .update(readFileSync(join(root, file)))
        .digest('hex'),
    ]),
  );
function check(db) {
  assert.equal(db.prepare('pragma integrity_check').get().integrity_check, 'ok');
  assert.equal(db.prepare('pragma foreign_key_check').get(), undefined);
  return db.prepare('select count(*) as runs from runs').get().runs;
}
const manifest = 'jobs-backup.json';
if (action === 'restore')
  assert.deepEqual(digest(source), JSON.parse(readFileSync(join(source, manifest), 'utf8')));
const input = new DatabaseSync(join(source, files[0]), { readOnly: true });
try {
  const runs = check(input);
  mkdirSync(target);
  mkdirSync(join(target, 'data'));
  const output = resolve(target, files[0]);
  if (action === 'backup') await backup(input, output);
  else copyFileSync(join(source, files[0]), output);
  for (const file of files.slice(1)) copyFileSync(join(source, file), join(target, file));
  const db = new DatabaseSync(output, { readOnly: true });
  try {
    assert.equal(check(db), runs);
  } finally {
    db.close();
  }
  const hashes = digest(target);
  if (action === 'backup') writeFileSync(join(target, manifest), JSON.stringify(hashes));
  else assert.deepEqual(hashes, digest(source));
  console.log(action, 'verified', runs, 'runs');
} finally {
  input.close();
}
