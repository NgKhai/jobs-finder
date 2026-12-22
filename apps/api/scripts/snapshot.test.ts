import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { searchKey } from '@jobs/shared';
import { fixture } from './fixture.ts';
import { readSnapshot, reconcile } from './snapshot.ts';
import { stage } from './store.ts';

it('keeps original sources and every position, even with repeated titles', () => {
  const { posts, groups, report } = fixture();
  const first = report.entries[0]!;
  first.roles[1]!.title = first.roles[0]!.title;
  const { contents, stats } = reconcile(posts, groups, report);
  expect(stats).toMatchObject({
    unique: 26,
    total: 27,
    roles: 27,
    multiRole: 1,
    multiSource: 1,
    needsInfo: 1,
  });
  const ids = contents.flatMap((c) => c.jobs.map((j) => j.id));
  expect(new Set(ids).size).toBe(27);
  expect(
    reconcile(posts.reverse(), groups, report).contents.flatMap((c) => c.jobs.map((j) => j.id)),
  ).toEqual(ids);
  expect(searchKey('  Đà Nẵng ')).toBe('da nang');
});
it('rejects conflicting and incomplete inputs', () => {
  const { posts, groups, report } = fixture();
  expect(() => reconcile([...posts, posts[0]!], groups, report)).toThrow('DUPLICATE_POST');
  expect(() => reconcile(posts, [], report)).toThrow('INVALID_POST_SOURCE');
  report.entries[0]!.sources.pop();
  expect(() => reconcile(posts, groups, report)).toThrow('SOURCE_COUNT_MISMATCH');
});
it('rolls back incomplete staging and skips a repeated snapshot', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const s = readSnapshot('fixture');
    expect(() => stage(db, { ...s, contents: [...s.contents, s.contents[0]!] })).toThrow();
    expect(db.prepare('SELECT count(*) AS n FROM imports').get()?.n).toBe(0);
    expect(stage(db, s)).toBe(true);
    expect(stage(db, readSnapshot('fixture'))).toBe(false);
    expect(db.prepare('SELECT count(*) AS n FROM collected_posts').get()?.n).toBe(27);
  } finally {
    db.close();
  }
});
