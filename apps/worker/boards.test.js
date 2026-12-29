import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { materialize, flush } from './sync.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './store.ts';
import { Control } from './agent.ts';
import { initial } from './protocol.ts';
import { collectBoard, configure, config, parseJD, discover } from './boards.ts';
import { listingId, payload } from '../../packages/contracts/src/cloud.ts';
const profile = { years: 1, summary: 'dev', skills: [], targets: [], avoid: [] };
const url = 'https://www.topcv.vn/viec-lam/backend/123.html';
const sar = 'https://saramin.vn/viec-lam/backend-20261229-00001';
const vw = 'https://www.vietnamworks.com/backend-123-451-jv';
const html = '<div data-box="BoxSearchResult"><a href="' + url + '?tracker=1">';
const job = {
  '@type': 'JobPosting',
  title: 'Engineer',
  description: '<p>Implement APIs &amp; services</p>'.repeat(6),
  validThrough: '2099-02-01',
};
const script = (x) => '<script type="application/ld+json">' + JSON.stringify(x) + '</script>';
const board = config.parse({
  provider: 'topcv',
  enabled: true,
  details: true,
  store: true,
  match: true,
});
test('flat, graph and array JobPosting, local deadline and missing fields', () => {
  for (const v of [job, [job], { '@graph': [job] }]) {
    const jd = parseJD(script(v));
    assert.equal(jd.metadata.expiresAt, '2099-02-01T16:59:59.000Z');
    assert.equal(jd.metadata.salary, null);
    assert.match(jd.text, /APIs & services/);
  }
  assert.throws(() => parseJD(script([job, job])));
  assert.throws(() => parseJD('<title>captcha</title>'));
});
test('fixed origins, sitemap paths and IDs only', async () => {
  assert.equal(listingId('vietnamworks', vw), '451');
  assert.equal(listingId('saramin', sar), '20261229-00001');
  for (const v of [url + '?token=x', url.replace('.vn/', '.vn.evil/'), url.replace('backend', '../x')])
    assert.equal(listingId('topcv', v), undefined);
  assert.equal(config.safeParse({ ...board, searches: ['https://evil'] }).success, false);
  assert.equal(config.safeParse({ ...board, match: false, sync: true }).success, false);
  for (const [provider, link] of [
    ['vietnamworks', vw],
    ['saramin', sar],
  ]) {
    const links = await discover({ ...board, provider }, async (u) =>
      u.endsWith('/sitemap.xml')
        ? '<loc>https://saramin.vn/sitemaps/jobs-vi-1.xml</loc>'
        : '<url><loc>' + link + '</loc></url>',
    );
    assert.equal(links[0].url, link);
  }
  assert.equal(payload.safeParse({ type: 'listing', protocol: 2, url }).success, false);
});
test('persistent queue, cap, checkpoint, AI permission, expired and changed listing', async (t) => {
  const db = new Store(':memory:', profile);
  t.after(() => db.close());
  const control = new Control(),
    state = initial();
  let calls = 0,
    current = job;
  const run = async (c, deep = false) => {
    configure(db, [c]);
    db.refresh();
    return collectBoard(
      c,
      db,
      state,
      control,
      () => {},
      deep,
      async (u) => {
        if (u.includes('tim-viec')) return html + html + html.replace('123', '456');
        calls++;
        return script(current);
      },
    );
  };
  await run({ ...board, details: false, store: false, match: false });
  assert.equal(calls, 0);
  assert.equal(db.report().pendingLinks.length, 2);
  await run({ ...board, match: false, limit: 1 });
  assert.equal(db.pending(), 0);
  await run(board);
  assert.equal(calls, 2);
  assert.equal(db.pending(), 1);
  db.complete(db.tasks()[0].key, { category: 'discussion', roles: [] });
  await run(board);
  assert.equal(calls, 2);
  assert.equal(db.pending(), 0);
  current = { ...job, title: 'Developer' };
  await run(board, true);
  assert.equal(db.pending(), 1);
  current = { ...job, validThrough: '2001-01-01' };
  await run(board, true);
  assert.equal(db.pending(), 0);
  assert.equal(db.db.prepare('select count(*) n from agent_posts').get().n, 2);
  db.db.prepare('UPDATE board_state SET retry_after=?').run(Date.now() + 60000);
  assert.match(await run(board), /429/);
});

test('microdata fallback and changed location approval', async (t) => {
  const detail =
    '<section itemtype="https://schema.org/JobPosting"><h2 itemprop="title">Backend</h2><div itemprop="description">' +
    job.description +
    '</div></section>';
  assert.equal(parseJD(detail).metadata.title, 'Backend');
  const db = new Store(':memory:', profile);
  t.after(() => db.close());
  const c = { ...board, locations: ['Hồ Chí Minh'] };
  const get = async (url) =>
    url.includes('tim-viec')
      ? html
      : script({ ...job, jobLocation: { address: { addressRegion: 'Hà Nội' } } });
  for (const source of [c, board]) {
    configure(db, [source]);
    await collectBoard(source, db, initial(), new Control(), () => {}, false, get);
    assert.equal(db.pending(), source === c ? 0 : 1);
  }
});
test('listing v2 validates domain and ID and v1 stays scoped to Facebook', () => {
  const listing = {
    type: 'listing',
    protocol: 2,
    provider: 'topcv',
    externalId: '123',
    url,
    metadata: parseJD(script(job)).metadata,
    firstSeenAt: new Date().toISOString(),
    observed: 1,
    run: '',
    text: 'test',
    roles: [
      {
        title: 'test',
        location: '',
        experience: '',
        skills: '',
        reason: '',
        score: 30,
        fit: 'low',
        priority: 'other',
      },
    ],
  };
  assert.equal(payload.safeParse(listing).success, true);
  for (const patch of [
    { externalId: '456' },
    { provider: 'saramin' },
    { url: url + '?redirect=x' },
    { protocol: 1 },
  ])
    assert.equal(payload.safeParse({ ...listing, ...patch }).success, false);
  assert.equal(
    payload.safeParse({
      ...listing,
      type: 'content',
      sources: [{ url, group: 'https://www.topcv.vn/', firstSeenAt: listing.firstSeenAt, run: '' }],
    }).success,
    false,
  );
});

test('local opt-in plus v2 server are both required before delivery, revocation drops unsent JD', async (t) => {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'boards-'));
  process.chdir(dir);
  const db = new Store(':memory:', profile);
  t.after(() => {
    db.close();
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  const source = { ...board, sync: true };
  writeFileSync('boards.json', JSON.stringify([source]));
  configure(db, [source]);
  await collectBoard(
    source,
    db,
    initial(),
    new Control(),
    () => {},
    false,
    async (u) => (u.includes('tim-viec') ? html : script(job)),
  );
  db.complete(db.tasks()[0].key, {
    category: 'hiring',
    roles: [
      {
        title: 'Dev',
        location: '',
        experience: '',
        skills: '',
        reason: '',
        score: 60,
        fit: 'review',
        priority: 'other',
      },
    ],
  });
  const legacy = { profile, generation: 1, version: 1, preferences: {}, sources: [] };
  const modern = { ...legacy, listingProtocol: 2 };
  const count = () => db.db.prepare('SELECT count(*) n FROM sync_outbox').get().n;
  materialize(db.db, 'device', legacy);
  assert.equal(count(), 0);
  materialize(db.db, 'device', modern);
  materialize(db.db, 'device', modern);
  assert.equal(count(), 1);
  writeFileSync('boards.json', '[]');
  assert.equal(await flush(db.db, 'device', modern, () => assert.fail('revoked')), 0);
  assert.equal(count(), 0);
});
