import { cpSync, realpathSync, readdirSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmdirSync, existsSync, rmSync } from 'node:fs';
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Windows x64 required');
mkdirSync('src-tauri/binaries', { recursive: true });
mkdirSync('src-tauri/icons', { recursive: true });
const path = 'src-tauri/binaries/jobs-node-x86_64-pc-windows-msvc.exe';
copyFileSync(process.execPath, path);
if (execFileSync(path, ['--version'], { encoding: 'utf8' }).trim() !== process.version)
  throw Error('Node probe failed');
// Minimal ICO with 32-bit Windows DIB and a monochrome J.
const ico = Buffer.alloc(22 + 40 + 16 * 16 * 4 + 64);
ico[2] = 1;
ico[4] = 1;
ico[6] = 16;
ico[7] = 16;
ico[10] = 1;
ico[12] = 32;
ico.writeUInt32LE(ico.length - 22, 14);
ico[18] = 22;
ico[22] = 40;
ico[26] = 16;
ico[30] = 32;
ico[34] = 1;
ico[36] = 32;
for (let y = 0; y < 16; y++)
  for (let x = 0; x < 16; x++) {
    const ink =
      (x >= 9 && x <= 11 && y >= 4 && y < 13) ||
      (x >= 4 && x < 11 && y >= 3 && y <= 5) ||
      (x >= 4 && x <= 6 && y === 6);
    ico.writeUInt32LE(ink ? 0xffffffff : 0xff181818, 62 + (y * 16 + x) * 4);
  }
writeFileSync('src-tauri/icons/icon.ico', ico);

const runtime = 'src-tauri/runtime/';
// Regenerate only the dedicated build tree. Never carry stale files into a release.
const generated = resolve('src-tauri/runtime');
if (resolve('src-tauri') !== realpathSync('src-tauri')) throw Error('Unexpected Tauri directory');
if (existsSync(generated)) {
  if (realpathSync(generated) !== generated) throw Error('Unexpected runtime link');
  rmSync(generated, { recursive: true });
}
for (const path of [
  'apps/worker',
  'packages/local-database/src',
  'packages/contracts/src',
  'node_modules/@jobs',
])
  mkdirSync(runtime + path, { recursive: true });
copyFileSync('scripts/recovery.mjs', runtime + 'recovery.mjs');
for (const name of [
  'agent.ts',
  'boards.ts',
  'alerts.ts',
  'gmail.ts',
  'vault.ts',
  'analysis.ts',
  'cloud.ts',
  'codex.ts',
  'collector.ts',
  'protocol.ts',
  'sidecar.ts',
  'store.ts',
  'sync.ts',
  'usage.ts',
  'package.json',
])
  copyFileSync('../worker/' + name, runtime + 'apps/worker/' + name);
copyFileSync(
  '../../packages/local-database/src/migrate.ts',
  runtime + 'packages/local-database/src/migrate.ts',
);
copyFileSync(
  '../../packages/contracts/src/duplicates.ts',
  runtime + 'packages/contracts/src/duplicates.ts',
);
copyFileSync('../../packages/contracts/src/cloud.ts', runtime + 'packages/contracts/src/cloud.ts');
cpSync('../../packages/local-database/migrations', runtime + 'packages/local-database/migrations', {
  recursive: true,
});
for (const name of ['zod', 'playwright-core', '@jobs/prompts']) {
  const dir = realpathSync('../worker/node_modules/' + name);
  cpSync(dir, runtime + 'node_modules/' + name, {
    recursive: true,
    filter: (path) => !path.slice(dir.length).includes('node_modules'),
  });
}
for (const entry of readdirSync(runtime, { recursive: true })) {
  if (/(^|[\\/])(groups\.json|profile\.json|device\.dpapi|\.env.*|.*\.(sqlite.*|pdf|log))$/i.test(entry))
    throw Error('Unexpected private file in runtime');
}
// Exercise the copied sidecar outside the workspace, with no profile or Codex on PATH.
const scratch = mkdtempSync(resolve(tmpdir(), 'jobs-probe-'));
try {
  const output = execFileSync(resolve(path), [resolve(runtime, 'apps/worker/sidecar.ts')], {
    cwd: scratch,
    env: { SystemRoot: process.env.SystemRoot, PATH: '' },
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
    input:
      [
        { version: 1, requestId: 1, action: 'start', shell: 'invalid' },
        { version: 1, requestId: 2, action: 'status' },
        { version: 1, requestId: 3, action: 'quit' },
      ]
        .map((x) => JSON.stringify(x))
        .join('\n') + '\n',
  });
  const events = output
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x));
  if (
    events.length !== 2 ||
    events[1].requestId !== 2 ||
    events.some((x) => x.busy || x.phase !== 'Idle' || x.version !== 1)
  )
    throw Error('Sidecar protocol failed');
} finally {
  rmdirSync(scratch);
}
