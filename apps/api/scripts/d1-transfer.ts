import { projection } from './store.ts';
import type { Snapshot } from './snapshot.ts';
export type Query = (sql: string, ...params: string[]) => Promise<Record<string, unknown>[]>;

// A one-time import may populate an empty account only. A partial batch is never visible.
export async function transfer(query: Query, s: Snapshot, email: string, userId: string) {
  if (!s.stats.roles) throw Error('EMPTY_REPORT');
  const [owner] = await query(
    'SELECT id FROM users JOIN invitations USING(email) WHERE email=? AND id=? AND revoked_at IS NULL AND accepted_at IS NOT NULL',
    email,
    userId,
  );
  if (!owner) throw Error('OWNER_MISMATCH');
  const [current] = await query(
    'SELECT snapshot FROM user_snapshots WHERE user_id=? AND active=1',
    userId,
  );
  if (current && current.snapshot !== s.id) throw Error('ALREADY_HAS_DATA');
  const [existing] = await query(
    'SELECT s.id,b.user_id FROM snapshots s LEFT JOIN import_batches b ON b.snapshot=s.id WHERE s.id=?',
    s.id,
  );
  if (existing && existing.user_id !== userId) throw Error('UNCLAIMED_OR_OTHER_OWNER');
  if (!existing) {
    await query(
      "INSERT INTO snapshots(id,scope,model,summary) VALUES(?,'local',?,?)",
      s.id,
      s.model,
      JSON.stringify(s.stats),
    );
    await query('INSERT INTO import_batches VALUES(?,?)', s.id, userId);
  }
  const tables = projection(s);
  const counts: Record<string, number> = {};
  for (const [table, rows] of Object.entries(tables)) {
    if (!current) {
      const fields = rows[0]!.map((_, i) => "json_extract(value,'$[" + i + "]')").join(',');
      for (let i = 0; i < rows.length; i += 20) {
        await query(
          'INSERT INTO ' +
            table +
            ' SELECT ' +
            fields +
            ' FROM json_each(?) WHERE 1 ON CONFLICT DO NOTHING',
          JSON.stringify(rows.slice(i, i + 20)),
        );
      }
    }
    const [row] = await query('SELECT count(*) n FROM ' + table + ' WHERE snapshot=?', s.id);
    if (row?.n !== rows.length) throw Error('COUNT_MISMATCH_' + table);
    counts[table] = rows.length;
  }
  if (!current)
    await query(
      `INSERT INTO user_snapshots(snapshot,user_id,active)
 SELECT b.snapshot,u.id,1 FROM import_batches b JOIN users u ON u.id=b.user_id JOIN invitations i ON i.email=u.email
 WHERE b.snapshot=? AND u.id=? AND u.email=? AND i.revoked_at IS NULL AND i.accepted_at IS NOT NULL`,
      s.id,
      userId,
      email,
    );
  const [active] = await query(
    'SELECT snapshot FROM user_snapshots WHERE user_id=? AND active=1',
    userId,
  );
  if (active?.snapshot !== s.id) throw Error('ACTIVATION_FAILED');
  return { counts, alreadyActive: !!current };
}
