// Regression check for the private snapshot. Refuse to start any CLI process.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
childProcess.spawn = () => {
  throw Error('Cache miss: blocked external process');
};
syncBuiltinESMExports();
const { analyze } = await import('../apps/worker/analysis.js');
const load = async (name) => JSON.parse(await readFile('data/' + name, 'utf8'));
const original = await load('analysis-codex.json');
const files = (await readdir('data/posts')).filter((file) => /^post-.*\.json$/.test(file)).sort();
const result = await analyze(
  await Promise.all(files.map((f) => load('posts/' + f))),
  await load('profile.json'),
  'data',
);
assert.equal(result.summary.total, 401);
assert.equal(result.summary.unique, 338);
assert.equal(
  JSON.stringify(result.entries) === JSON.stringify(original.entries),
  true,
  'Entry mismatch',
);
assert.deepEqual(result.summary, original.summary);
console.log('Cache verified locally', result.summary);
