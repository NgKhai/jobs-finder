import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hash, readSnapshot } from './snapshot.ts';
import { stage, publish } from './store.ts';

async function main() {
  const args = process.argv.slice(2);
  const mode = args[0] ?? '--dry-run';
  if (args.length > 1 || !['--fixture', '--dry-run', '--apply'].includes(mode))
    throw Error('Expected --dry-run, --apply or --fixture');
  if (mode === '--apply' && process.env.CI) throw Error('Private import is disabled in CI');
  const s = readSnapshot(mode === '--fixture' ? 'fixture' : 'local');
  console.log({
    snapshot: s.id,
    scope: s.scope,
    ...s.stats,
    verifiedCache: s.cache.size,
    usage: s.metrics,
  });
  if (mode === '--dry-run') return;
  if (s.scope === 'local') {
    const folder = join('data', 'backups', s.id);
    for (const [name, digest] of Object.entries(s.manifest)) {
      const target = join(folder, name);
      if (!existsSync(target)) {
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, readFileSync(name), { flag: 'wx' });
      }
      if (hash(readFileSync(target, 'utf8')) !== digest) throw Error('Snapshot changed during backup');
    }
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify(s.manifest));
  }
  const db = new DatabaseSync('data/foundation.sqlite');
  try {
    const staged = stage(db, s);
    const { getPlatformProxy } = await import('wrangler');
    const proxy = await getPlatformProxy<{ DB: D1Database }>({
      configPath: 'apps/api/wrangler.jsonc',
      persist: { path: 'apps/api/.wrangler/state/v3' },
      remoteBindings: false,
    });
    try {
      const published = await publish(proxy.env.DB, s);
      const counts = await proxy.env.DB.prepare(
        `SELECT (SELECT count(*) FROM jobs WHERE snapshot=?1) AS roles,
        (SELECT count(*) FROM job_matches WHERE snapshot=?1) AS matches,
        (SELECT count(*) FROM job_sources WHERE snapshot=?1) AS links,
        (SELECT count(*) FROM post_contents WHERE snapshot=?1) AS contents,
        (SELECT count(*) FROM posts WHERE snapshot=?1) AS urls`,
      )
        .bind(s.id)
        .first();
      if (
        counts?.roles !== s.stats.roles ||
        counts.matches !== s.stats.roles ||
        counts.links !== s.stats.roles ||
        counts.contents !== (s.stats.categories.hiring ?? 0) ||
        counts.urls !== s.stats.hiringUrls
      )
        throw Error('D1 count mismatch');
      db.prepare("UPDATE imports SET checkpoint='published' WHERE id=? AND checkpoint='local'").run(
        s.id,
      );
      console.log({ staged, published, counts });
    } finally {
      await proxy.dispose();
    }
  } finally {
    db.close();
  }
}
main().catch((error) => {
  console.error('Import stopped:', error.name === 'ZodError' ? 'Invalid input schema' : error.message);
  process.exitCode = 1;
});
