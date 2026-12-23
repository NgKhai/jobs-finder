import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { smoke } from './smoke.mjs';

const [stage, action] = process.argv.slice(2);
if (!['staging', 'production'].includes(stage) || !['check', 'deploy'].includes(action))
  throw Error('Expected staging|production check|deploy');
const deploy = action === 'deploy';
const env = process.env;
function required(name, pattern = /\S/) {
  const value = env[name]?.trim();
  if (!value || !pattern.test(value)) throw Error('Missing or invalid ' + name);
  return value;
}
const name = 'jobs-finder-' + stage;
const subdomain = deploy ? required('WORKERS_SUBDOMAIN', /^[a-z0-9-]+$/) : 'preview';
const origin = 'https://' + name + '.' + subdomain + '.workers.dev';
const id = deploy
  ? required('D1_DATABASE_ID', /^[0-9a-f-]{36}$/)
  : '00000000-0000-0000-0000-000000000002';
const secrets = {};
if (deploy) {
  required('CLOUDFLARE_ACCOUNT_ID', /^[a-f0-9]{32}$/);
  required('CLOUDFLARE_API_TOKEN');
  secrets.GOOGLE_CLIENT_ID = required('GOOGLE_CLIENT_ID', /\.apps\.googleusercontent\.com$/);
  secrets.GOOGLE_CLIENT_SECRET = required('GOOGLE_CLIENT_SECRET');
  secrets.INVITED_EMAILS = env.INVITED_EMAILS?.trim() || '[]';
  const emails = JSON.parse(secrets.INVITED_EMAILS);
  if (
    !Array.isArray(emails) ||
    emails.some((email) => typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email))
  )
    throw Error('Invalid INVITED_EMAILS');
  secrets.OWNER_EMAIL = required('OWNER_EMAIL', /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  if (
    env.GITHUB_ACTIONS !== 'true' ||
    env.GITHUB_REPOSITORY !== 'NgKhai/jobs-finder' ||
    env.DEPLOY_STAGE !== stage
  )
    throw Error('Use the reviewed GitHub deployment job');
  if (stage === 'production' && env.GITHUB_REF !== 'refs/heads/main')
    throw Error('Production requires main');
}
const config = {
  name,
  main: 'src/index.ts',
  compatibility_date: '2026-03-01',
  workers_dev: true,
  preview_urls: false,
  vars: { STAGE: stage, APP_ORIGIN: origin },
  assets: { directory: '../web/dist', binding: 'ASSETS', run_worker_first: true, html_handling: 'none' },
  d1_databases: [
    {
      binding: 'DB',
      database_name: name,
      database_id: id,
      migrations_dir: '../../packages/database/migrations',
    },
  ],
  r2_buckets: [{ binding: 'FILES', bucket_name: name + '-private' }],
};
const cwd = fileURLToPath(new URL('../', import.meta.url));
const wrangler = join(cwd, 'node_modules/wrangler/bin/wrangler.js');
const file = join(cwd, 'wrangler.' + stage + '.local.json');
const folder = mkdtempSync(join(tmpdir(), 'jobs-release-'));
const path = join(folder, 'secrets.json');
function run(...args) {
  execFileSync(process.execPath, [wrangler, ...args, '--config', file], { cwd, stdio: 'inherit' });
}
function cleanup() {
  try {
    unlinkSync(path);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  rmdirSync(folder);
  unlinkSync(file);
}
writeFileSync(file, JSON.stringify(config), { flag: 'wx' });
try {
  run('deploy', '--dry-run');
  if (deploy) {
    writeFileSync(path, JSON.stringify(secrets), { mode: 0o600, flag: 'wx' });
    run('d1', 'time-travel', 'info', 'DB', '--json');
    run('d1', 'migrations', 'apply', 'DB', '--remote');
    if (stage === 'staging')
      run('d1', 'execute', 'DB', '--remote', '--file=scripts/staging.sql', '--yes');
    run('deploy', '--secrets-file', path, '--message', required('GITHUB_SHA', /^[a-f0-9]{40}$/));
    console.log('Checking', origin);
    await smoke(origin);
  }
} finally {
  cleanup();
}
