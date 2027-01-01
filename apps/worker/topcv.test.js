import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { Store } from './store.ts';
import { Control, scan, needsFallback } from './agent.ts';
import { initial } from './protocol.ts';
import { collectBoard, configure, config, reader } from './boards.ts';
import { collectAlerts, enableMail, mailConfig, mailLink } from './alerts.ts';
import { materialize, flush } from './sync.ts';

const profile = { years: 1, summary: 'developer', targets: [], avoid: [], skills: [] };
const web = config.parse({
  provider: 'topcv',
  enabled: true,
  details: true,
  store: true,
  match: true,
  sync: true,
});
const mail = mailConfig.parse({ enabled: true, providers: ['topcv'], match: true, sync: true });
const url = 'https://www.topcv.vn/viec-lam/backend/123.html';
const search = '<div data-box="BoxSearchResult"><a href="' + url + '?trk=website">';
const detail = (title = 'Engineer') =>
  '<script type="application/ld+json">' +
  JSON.stringify({
    '@type': 'JobPosting',
    title,
    hiringOrganization: { name: 'Example' },
    url: url.replace('backend', 'another-slug') + '?trk=mail',
    description: 'Implement backend services and write tests. '.repeat(5),
  }) +
  '</script>';
const link = '<a href="' + url + '?trk=mail">Engineer</a>';

function fixture(t) {
  const db = new Store(':memory:', profile);
  t.after(() => db.close());
  configure(db, [web]);
  const state = initial(),
    ctl = new Control();
  const site = (get = async (u) => (u.includes('tim-viec') ? search : detail())) =>
    collectBoard(web, db, state, ctl, () => {}, false, get);
  const inbox = (body, id = '1') =>
    collectAlerts(mail, 'topcv', db, state, ctl, () => {}, {
      account: 'sample',
      request: async (path, q) => {
        if (path === 'messages') {
          assert.match(q.q, /from:topcv\.vn /);
          return { messages: [{ id }] };
        }
        return {
          internalDate: '100',
          payload: {
            mimeType: 'text/html',
            headers: [
              { name: 'From', value: 'alerts@jobs.topcv.vn' },
              {
                name: 'Authentication-Results',
                value: 'mx.google.com; dmarc=pass header.from=topcv.vn',
              },
            ],
            body: { data: Buffer.from(body).toString('base64url') },
          },
        };
      },
    });
  return { db, state, site, inbox };
}
function workspace(t) {
  const cwd = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), 'topcv-test-'));
  process.chdir(dir);
  t.after(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync('data');
  writeFileSync('data/profile.json', JSON.stringify(profile));
  writeFileSync('boards.json', JSON.stringify([web]));
  writeFileSync('email.json', JSON.stringify(mail));
  writeFileSync('data/gmail.dpapi', 'invalid-test-credential');
}
test('Cloudflare response, persisted six hour pause, retry and ordinary 403', async (t) => {
  const { db, site } = fixture(t);
  const get = reader(new AbortController().signal, () => assert.fail());
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('<title>Attention Required! | Cloudflare</title>', { status: 403 }),
  );
  const start = Date.now();
  await assert.rejects(site(get), /HTTP 403 Cloudflare \(search\) paused until/);
  const until = db.db.prepare('SELECT retry_after FROM board_state').get().retry_after;
  assert(until >= start + 21600000 && until <= Date.now() + 21600000);
  configure(db, [web]);
  const reason = await site(() => assert.fail('no HTTP during pause'));
  assert.match(reason, /403 Cloudflare.*cooldown/);
  assert(needsFallback(reason));
  db.db.exec('UPDATE board_state SET retry_after=0');
  await assert.rejects(
    site(async (u) => {
      if (u.includes('tim-viec')) return search;
      throw Error('HTTP 403');
    }),
    /HTTP 403 \(JD\)/,
  );
  db.db.exec('UPDATE board_state SET retry_after=0');
  assert.equal(await site(), 'Completed');
  assert(!needsFallback('Completed'));
  assert(!needsFallback('HTTP 500'));
  assert(needsFallback('HTTP challenge'));
  assert(needsFallback('HTTP 429 cooldown'));
});
test('mixed scan keeps website and mail diagnostics distinct and boards-only never reads mail', async (t) => {
  workspace(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return new Response('Forbidden', { status: 403 });
  });
  const first = await scan(new Control(), false, () => {});
  assert.equal(first.phase, 'Partial failure');
  assert.equal(first.total, 2);
  assert.match(first.reasons[0], /→ Gmail/);
  assert.match(first.reasons[0], /HTTP 403/);
  assert.match(first.reasons[1], /Gmail topcv .*Read error/);
  const db = new Store('data/agent.sqlite', profile);
  try {
    assert.equal(
      db.db.prepare('select count(*) n from run_sources where run_id=?').get(first.runId).n,
      2,
    );
  } finally {
    db.close();
  }
  const next = await scan(new Control(), true, () => {}, { boardsOnly: true });
  assert.equal(next.reasons.length, 1);
  assert.match(next.reasons[0], /cooldown/);
  assert.equal(calls, 1);
  const restored = new Store('data/agent.sqlite', profile);
  restored.db.exec('UPDATE board_state SET retry_after=0');
  restored.close();
  writeFileSync(
    'boards.json',
    JSON.stringify([{ ...web, store: false, match: false, sync: false, details: false }]),
  );
  globalThis.fetch.mock.mockImplementation(async () => new Response(search));
  const healthy = await scan(new Control(), false, () => {});
  assert.equal(healthy.total, 1);
  assert.equal(healthy.phase, 'Completed');
  assert.equal(healthy.reasons.length, 1);
});
test('TopCV email link and website share one ID and pending link is resolved', async (t) => {
  const { db, site, inbox } = fixture(t);
  assert.equal(mailLink('topcv', url.replace('www.', '') + '?secret=x#x').url, url);
  assert.equal(mailLink('topcv', url.replace('.vn/', '.vn.evil/')), undefined);
  await inbox(link + link);
  assert.equal(db.report().pendingLinks.length, 1);
  assert.equal(db.pending(), 0);
  await site();
  assert.equal(db.report().pendingLinks.length, 0);
  assert.equal(db.db.prepare('SELECT count(*) n FROM enrichment_queue').get().n, 0);
  assert.equal(db.pending(), 1);
  const key = db.tasks()[0].key;
  await inbox(detail('Old title'), '2');
  assert.equal(db.tasks()[0].key, key);
  assert.equal(db.db.prepare('SELECT count(*) n FROM agent_posts').get().n, 1);
  assert.equal(db.db.prepare('SELECT via_mail FROM board_queue').get().via_mail, 0);
});
test('mail first, permission isolation, recovery with changed slug reuses analysis and stable ID', async (t) => {
  workspace(t);
  const { db, site, inbox } = fixture(t);
  await inbox(detail() + link);
  assert.equal(db.pending(), 1);
  configure(db, [web]);
  enableMail(db, { ...mail, match: false, sync: false });
  db.refresh();
  assert.equal(db.pending(), 0);
  enableMail(db, mail);
  db.refresh();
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
  const c = { profile, generation: 1, version: 1, preferences: {}, sources: [], listingProtocol: 2 };
  const count = () => db.db.prepare('select count(*) n from sync_outbox').get().n;
  materialize(db.db, 'device', c);
  assert.equal(count(), 0);
  c.emailListings = true;
  materialize(db.db, 'device', c);
  assert.equal(count(), 1);
  writeFileSync('email.json', JSON.stringify({ ...mail, sync: false }));
  assert.equal(await flush(db.db, 'device', c, () => assert.fail('revoked')), 0);
  await site();
  assert.equal(db.pending(), 0);
  assert.equal(db.db.prepare('select count(*) n from agent_posts').get().n, 1);
  assert.equal(db.db.prepare('select url from agent_posts').get().url, url);
  assert.equal(db.db.prepare('select via_mail from board_queue').get().via_mail, 0);
  materialize(db.db, 'device', c);
  assert.equal(count(), 1);
});
