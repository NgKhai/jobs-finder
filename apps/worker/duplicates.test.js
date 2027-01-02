import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates } from '../../packages/contracts/src/duplicates.ts';
import { parseJD } from './boards.ts';
import { Store } from './store.ts';
import { cacheKey } from './codex.ts';

const board = {
  id: 'a',
  source: 'board:1',
  hash: 'aa',
  title: 'Software Developer',
  employer: 'TSB Vietnam',
  body: '',
  location: 'Ho Chi Minh',
  skills: 'Java',
  seen: '2026-04-01',
};
const post = {
  ...board,
  id: 'b',
  source: 'fb',
  hash: 'bb',
  body: 'TSB VN tuyển dụng',
  location: 'TP.HCM',
  employer: null,
};
test('TSB multi-role listing suggests two separate comparisons and never collapses levels', () => {
  const rows = [
    { ...board, title: 'Software Developer (0–1 năm)' },
    { ...board, id: 'c', title: 'Software Developer (1–3 năm)' },
    post,
  ];
  assert.deepEqual(
    candidates(rows).map((p) => [p.left, p.right, p.automatic]),
    [
      ['a', 'b', false],
      ['b', 'c', false],
    ],
  );
  assert.ok(
    candidates(
      rows.map((r) => ({
        ...r,
        verifiedApply: 'https://boards-api.greenhouse.io/v1/boards/test/jobs/456',
      })),
    ).every((p) => !p.automatic),
  );
  for (const patch of [
    { title: 'QA Engineer' },
    { location: 'Hanoi' },
    { employer: 'Other' },
    { seen: '2026-01-01' },
    { skills: 'Cobol' },
  ])
    assert.deepEqual(candidates([board, { ...post, ...patch }]), []);
});
test('only a scoped identifier or verified link supports automatic grouping', () => {
  const b = { ...post, employer: board.employer };
  for (const evidence of [
    { requisition: 'EMP-1234' },
    { verifiedApply: 'https://boards-api.greenhouse.io/v1/boards/test/jobs/456' },
  ]) {
    assert.equal(
      candidates([
        { ...board, ...evidence },
        { ...b, ...evidence },
      ])[0].automatic,
      true,
    );
    assert.deepEqual(
      candidates([
        { ...board, ...evidence },
        { ...b, ...evidence, employer: 'Another' },
      ]),
      [],
    );
  }
  const extract = (propertyID) =>
    parseJD(
      '<script type="application/ld+json">' +
        JSON.stringify({
          '@type': 'JobPosting',
          title: board.title,
          description: 'Build APIs using Java. '.repeat(10),
          hiringOrganization: { name: board.employer },
          identifier: { propertyID, value: 'EMP-1234' },
        }) +
        '</script>',
    ).metadata.requisition;
  assert.equal(extract('TopCV'), undefined);
  assert.equal(extract(board.employer), 'EMP-1234');
});
test('tracking changes reuse analysis and one edited JD queues one task', (t) => {
  const profile = { years: 1, summary: 'developer', skills: [], targets: [], avoid: [] };
  const db = new Store(':memory:', profile);
  t.after(() => db.close());
  const job = {
    id: '123',
    url: 'https://www.facebook.com/groups/jobs/posts/123/',
    group: 'https://www.facebook.com/groups/jobs/',
    text: 'Java backend https://example.org/?utm_source=a',
  };
  db.put(job);
  const tasks = db.tasks();
  db.recordBatch(tasks);
  db.complete(cacheKey(job.text, profile), { category: 'discussion', roles: [] });
  db.refresh();
  db.put({ ...job, text: job.text + '1' });
  assert.equal(db.pending(), 0);
  assert.equal(db.metrics(job.group).cacheHits, 1);
  const changed = { ...job, text: 'New requirements ' + job.text };
  db.put(changed);
  assert.equal(db.put(changed), 'known');
  assert.equal(db.pending(), 1);
  assert.equal(db.metrics(job.group).calls, 1);
  assert.equal(db.db.prepare('SELECT count(*) n FROM agent_posts').get().n, 1);
});
