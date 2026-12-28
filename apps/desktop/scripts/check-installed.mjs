import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';
const root = resolve(process.argv[2]);
const clean = mkdtempSync(join(tmpdir(), 'jobs-installed-'));
try {
  assert.ok(existsSync(join(root, 'jobs-finder-desktop.exe')));
  const input =
    ['status', 'quit']
      .map((action, i) => JSON.stringify({ version: 1, action, requestId: i + 1 }))
      .join('\n') + '\n';
  const events = execFileSync(
    join(root, 'jobs-node.exe'),
    [join(root, 'runtime/apps/worker/sidecar.ts')],
    {
      cwd: clean,
      encoding: 'utf8',
      env: { SystemRoot: process.env.SystemRoot, PATH: '' },
      windowsHide: true,
      input,
      timeout: 30000,
    },
  )
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  assert.equal(events.length, 2);
  for (const e of events) {
    assert.equal(e.phase, 'Idle');
    assert.equal(e.busy, false);
    assert.equal(e.ready.total, 0);
    assert.equal(e.cloud.linked, false);
  }
  console.log('Installed runtime starts offline without Node, Codex or workspace on PATH.');
} finally {
  rmdirSync(clean);
}
