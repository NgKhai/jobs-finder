import { DatabaseSync } from 'node:sqlite';
import type { Snapshot } from './snapshot.ts';
import { migrate } from '../../../packages/local-database/src/index.ts';

export function stage(db: DatabaseSync, s: Snapshot) {
  migrate(db);
  if (db.prepare('SELECT id FROM imports WHERE id=?').get(s.id)) return false;
  db.exec('BEGIN IMMEDIATE');
  try {
    const { targets, avoid, ...cv } = s.profile ?? { targets: [], avoid: [] };
    db.prepare(
      "INSERT INTO imports(id,manifest,profile,preferences,sources,metrics,checkpoint) VALUES(?,?,?,?,?,?,'local')",
    ).run(
      s.id,
      JSON.stringify(s.manifest),
      JSON.stringify(cv),
      JSON.stringify({ targets, avoid }),
      JSON.stringify(s.config),
      JSON.stringify(s.metrics),
    );
    const content = db.prepare('INSERT INTO contents VALUES(?,?,?,?,?)');
    const post = db.prepare('INSERT INTO collected_posts VALUES(?,?,?,?,?,?,?,?)');
    const raw = new Map(s.posts.map((p) => [p.url, p]));
    for (const { key, entry } of s.contents) {
      content.run(s.id, key, entry.category, entry.text, JSON.stringify(entry.roles));
      for (const { url } of entry.sources) {
        const p = raw.get(url)!;
        post.run(s.id, 'facebook', p.id, p.url, p.group, p.text, p.firstSeenAt, key);
      }
    }
    const insertCache = db.prepare('INSERT INTO analysis_cache VALUES(?,?,?)');
    for (const [key, value] of s.cache) insertCache.run(s.id, 'codex-v1:' + key, value);
    const history = db.prepare('INSERT INTO worker_history VALUES(?,?,?,?)');
    for (const [kind, rows] of Object.entries({ usage: s.usage, quota: s.quota }))
      rows.forEach((row, i) => history.run(s.id, kind, i, JSON.stringify(row)));
    db.exec('COMMIT');
    return true;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

// One local D1 batch either publishes the full snapshot or leaves the old head intact.
export async function publish(db: D1Database, s: Snapshot) {
  const sql = (query: string, ...args: (string | number | null)[]) => db.prepare(query).bind(...args);
  const activate = sql(
    'INSERT INTO discover_heads VALUES(?,?) ON CONFLICT(scope) DO UPDATE SET snapshot=excluded.snapshot',
    s.scope,
    s.id,
  );
  const exists = await sql(
    'SELECT h.snapshot AS active FROM snapshots s LEFT JOIN discover_heads h ON h.scope=s.scope WHERE s.id=? AND s.scope=?',
    s.id,
    s.scope,
  ).first<{ active: string | null }>();
  if (exists) {
    if (exists.active === s.id) return false;
    await activate.run();
    return true;
  }
  const batch = [
    sql(
      'INSERT INTO snapshots(id,scope,model,summary) VALUES(?,?,?,?)',
      s.id,
      s.scope,
      s.model,
      JSON.stringify(s.stats),
    ),
  ];
  for (const [table, rows] of Object.entries(projection(s))) {
    for (const row of rows)
      batch.push(sql('INSERT INTO ' + table + ' VALUES(' + row.map(() => '?').join(',') + ')', ...row));
  }
  batch.push(activate);
  await db.batch(batch);
  return true;
}
export function projection(s: Snapshot) {
  const tables: Record<string, (string | number | null)[][]> = {
    sources: [],
    post_contents: [],
    posts: [],
    jobs: [],
    job_sources: [],
    job_matches: [],
  };
  const raw = new Map(s.posts.map((p) => [p.url, p]));
  const groups = new Set<string>();
  for (const { entry, key, jobs } of s.contents) {
    if (!jobs.length) continue;
    tables.post_contents!.push([s.id, key, entry.text]);
    for (const p of entry.sources) {
      groups.add(p.group);
      tables.posts!.push([s.id, raw.get(p.url)!.id, key, p.url, p.group, p.firstSeenAt]);
    }
    const first = entry.sources.map((x) => x.firstSeenAt).sort()[0]!;
    for (const j of jobs) {
      tables.jobs!.push([
        s.id,
        j.id,
        j.title,
        j.location || null,
        j.experience || null,
        j.skills || null,
        first,
        j.search,
        Number(j.needsInfo),
      ]);
      tables.job_sources!.push([s.id, j.id, key]);
      tables.job_matches!.push([s.id, j.id, j.score, j.fit, j.priority, j.rank, j.reason]);
    }
  }
  for (const group of groups) tables.sources!.push([s.id, group]);
  return tables;
}
