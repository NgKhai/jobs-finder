import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { readSnapshot } from './snapshot.ts';
import { transfer, type Query } from './d1-transfer.ts';

async function main() {
  const args = process.argv.slice(2);
  const dry = !args.length || (args.length === 1 && args[0] === '--dry-run');
  if (process.env.CI || (!dry && (args.length !== 2 || args[0] !== '--apply')))
    throw Error('LOCAL_USE_ONLY');
  const s = readSnapshot('local');
  console.log({
    snapshot: s.id,
    sourcePosts: s.stats.total,
    hiringUrls: s.stats.hiringUrls,
    roles: s.stats.roles,
  });
  if (dry) {
    const db = new DatabaseSync(':memory:');
    try {
      const folder = 'packages/database/migrations/';
      for (const file of readdirSync(folder)
        .filter((x) => x.endsWith('.sql'))
        .sort())
        db.exec(readFileSync(folder + file, 'utf8'));
      db.exec(
        "INSERT INTO invitations VALUES('dry@example.org',1,NULL); INSERT INTO users VALUES('dry','test','dry@example.org',1)",
      );
      const query: Query = async (sql, ...params) => db.prepare(sql).all(...params);
      console.log('Local simulation', await transfer(query, s, 'dry@example.org', 'dry'));
      console.log('Replay', await transfer(query, s, 'dry@example.org', 'dry'));
    } finally {
      db.close();
    }
    return;
  }
  if (args[1] !== s.id) throw Error('SNAPSHOT_CHANGED');
  const {
    CLOUDFLARE_API_TOKEN: token,
    CLOUDFLARE_ACCOUNT_ID: account,
    D1_DATABASE_ID: id,
    OWNER_EMAIL: email,
    D1_OWNER_ID: owner,
  } = process.env;
  if (
    !token ||
    !account ||
    !/^[a-f0-9]{32}$/.test(account) ||
    !id ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    !email ||
    !owner
  )
    throw Error('MISSING_CONFIGURATION');
  const base = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/d1/database/' + id;
  async function call(payload?: { sql: string; params: string[] }) {
    const res = await fetch(base + (payload ? '/query' : ''), {
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
      method: payload ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    if (!res.ok) throw Error('D1_HTTP_' + res.status);
    const data = (await res.json()) as { success: boolean; result: unknown };
    if (!data.success) throw Error('D1_FAILED');
    return data.result;
  }
  const db = (await call()) as { name: string; uuid: string };
  if (db.name !== 'jobs-finder-production' || db.uuid !== id) throw Error('WRONG_DATABASE');
  const query: Query = async (sql, ...params) => {
    const [result] = (await call({ sql, params })) as {
      success: boolean;
      results: Record<string, unknown>[];
    }[];
    if (!result?.success) throw Error('QUERY_FAILED');
    return result.results;
  };
  console.log('Production', await transfer(query, s, email.trim().toLowerCase(), owner));
}
main().catch((e) => {
  console.error(
    'Import stopped',
    /^[A-Z0-9_]+$/.test(e.message) ? e.message : 'Check input, configuration and migrations',
  );
  process.exitCode = 1;
});
