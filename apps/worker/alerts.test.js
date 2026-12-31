import { inspectMessage } from './eml.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from './store.ts';
import { initial } from './protocol.ts';
import { Control } from './agent.ts';
import { collectAlerts, mailLink, mailConfig, parseAlert } from './alerts.ts';
import { listingId } from '../../packages/contracts/src/cloud.ts';

const job = 'https://www.linkedin.com/jobs/view/123456789/';
const second = 'https://vn.linkedin.com/comm/jobs/view/88888888?trackingId=secret';
const msg = (body, type = 'text/html') => ({
  mimeType: type,
  body: { data: Buffer.from(body).toString('base64url') },
  headers: [
    { name: 'From', value: 'Jobs <alert@e.linkedin.com>' },
    { name: 'Authentication-Results', value: 'mx.google.com; dmarc=pass header.from=linkedin.com' },
  ],
});
const sample =
  '<img src="https://tracker.invalid/x"><a href="' +
  job +
  '?trk=secret"><b>Engineer</b></a><a href="' +
  second +
  '">QA</a>';
const full = (validThrough = '2099-03-01') =>
  msg(
    '<script type="application/ld+json">' +
      JSON.stringify({
        '@type': 'JobPosting',
        url: job,
        title: 'Engineer',
        hiringOrganization: { name: 'Example' },
        description: 'Build software and support testing. '.repeat(8),
        validThrough,
      }) +
      '</script>',
  );
const cfg = mailConfig.parse({ enabled: true, providers: ['linkedin'], match: true, limit: 3 });
function fixture(t) {
  const store = new Store(':memory:', { years: 1, skills: [], summary: 'dev', avoid: [], targets: [] });
  t.after(() => store.close());
  const state = initial();
  const run = (request, account = 'a') =>
    collectAlerts(cfg, 'linkedin', store, state, new Control(), () => {}, { account, request });
  return { store, state, run };
}
test('only approved job pages survive canonicalization', () => {
  for (const [p, url, id] of [
    ['itviec', 'https://itviec.com/it-jobs/backend-dev-company-3501', '3501'],
    ['jobsgo', 'https://jobsgo.vn/viec-lam/engineer-12345678.html', '12345678'],
    ['careerviet', 'https://careerviet.vn/vi/tim-viec-lam/backend.35b8a9bd.html', '35B8A9BD'],
    ['linkedin', second, '88888888'],
  ]) {
    const x = mailLink(p, url + '?private=123#personal');
    assert.equal(x.id, id);
    assert.equal(listingId(p, x.url), id);
    assert(!x.url.includes('?'));
  }
  for (const u of [
    'http://www.linkedin.com/jobs/view/1234567/',
    job.replace('.com', '.com.evil'),
    job.replace('www.', 'a@www.'),
    'https://lnkd.in/abcd',
    job + 'redirect',
    'javascript:alert(1)',
  ])
    assert.equal(mailLink('linkedin', u), undefined);
  assert.throws(() => mailConfig.parse({ ...cfg, match: false, sync: true }));
});
test('multipart email deduplicates links, excludes attachments, pixels and spoofed senders', () => {
  const x = msg(sample);
  const parts = [
    msg(job, 'text/plain'),
    x,
    { ...msg(job.replace('123456789', '7777777'), 'text/plain'), filename: 'private.txt' },
  ];
  const alerts = parseAlert('linkedin', { ...x, mimeType: 'multipart/alternative', parts });
  assert.deepEqual(
    alerts.map((a) => a.title),
    ['Engineer', 'QA'],
  );
  assert(!JSON.stringify(alerts).includes('secret'));
  x.headers[1].value = 'mx.google.com; dmarc=fail';
  assert.deepEqual(parseAlert('linkedin', x), []);
  assert.deepEqual(parseAlert('itviec', msg(sample)), []);
});
test('replay after failure reads only outstanding mail and promotes a complete JD once', async (t) => {
  const { store, run } = fixture(t);
  const requests = [];
  let broken = true;
  const request = async (path, q) => {
    if (path === 'messages') {
      assert.match(q.q, /from:linkedin.com/);
      return { messages: [{ id: '1' }, { id: '2' }] };
    }
    requests.push(path);
    if (path.endsWith('2') && broken) throw Error('offline');
    return { payload: path.endsWith('2') ? full() : msg(sample) };
  };
  await assert.rejects(run(request), /offline/);
  assert.equal(store.pending(), 0);
  assert.equal(store.report().pendingLinks.length, 2);
  broken = false;
  await run(request);
  await run(request);
  assert.deepEqual(requests, ['messages/1', 'messages/2', 'messages/2']);
  assert.equal(store.pending(), 1);
  assert.equal(store.report().pendingLinks.length, 1);
  assert.equal(store.db.prepare('select count(*) n from email_messages').get().n, 2);
  assert.equal(store.db.prepare('pragma foreign_key_check').get(), undefined);
});
test('page cursor survives bounded run and expires old links without AI', async (t) => {
  const { store, run } = fixture(t);
  let page = 0;
  const req = async (path, q) => {
    if (path !== 'messages') return { payload: full('2001-01-01') };
    page++;
    if (page === 1) return { messages: [{ id: '1' }, { id: '2' }, { id: '3' }], nextPageToken: 'next' };
    assert.equal(q.pageToken, 'next');
    return {};
  };
  await run(req);
  await run(req);
  assert.equal(store.pending(), 0);
  assert.equal(store.db.prepare('select count(*) n from agent_posts').get().n, 0);
  assert.equal(store.db.prepare('select page from email_checkpoints').get().page, null);
});

test('offline original MIME with quoted-printable, HTML only and no tracking query', async () => {
  const raw = [
    'From: Alerts <alerts@itviec.com>',
    'Authentication-Results: mx.google.com; dmarc=pass header.from=itviec.com',
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=utf-8',
    'Content-Transfer-Encoding: quoted-printable',
    '',
    '<a href=3D"https://itviec.com/it-jobs/test-dev-1234?token=3Dabc">Developer</a>',
  ].join('\r\n');
  assert.deepEqual(await inspectMessage(Buffer.from(raw)), [
    {
      provider: 'itviec',
      url: 'https://itviec.com/it-jobs/test-dev-1234',
      id: '1234',
      title: 'Developer',
      level: 'snippet',
    },
  ]);
});
test('an unrelated signing domain cannot introduce a job even with a valid From header', () => {
  const body = msg(sample);
  body.headers[1].value = 'mx.google.com; dmarc=pass header.from=bogus.example';
  assert.deepEqual(parseAlert('linkedin', body), []);
});

test('explicit plain-text blocks omit newsletter content and mask personal links', () => {
  const block = [
    'Hello reader',
    'Job title: Backend Engineer',
    'Company: Example',
    'Location: HCM',
    'Job description: ' + 'Backend developer. '.repeat(9),
    'Requirements: C# and database experience. Contact me@example.com',
    'Job URL: ' + job + '?tracking=123',
    'Unsubscribe',
  ].join('\n');
  const [x] = parseAlert('linkedin', msg(block, 'text/plain'));
  assert.equal(x.jd.metadata.employer, 'Example');
  assert.doesNotMatch(JSON.stringify(x), /Hello reader|Unsubscribe|me@example|tracking/);
});

test('older mail in a backfill cannot expire a newer JD', async (t) => {
  const { store, run } = fixture(t);
  await run(async (path) =>
    path === 'messages'
      ? { messages: [{ id: '2' }, { id: '1' }] }
      : path.endsWith('2')
        ? { internalDate: '200', payload: full() }
        : { internalDate: '100', payload: full('2001-01-01') },
  );
  assert.equal(store.pending(), 1);
  assert.equal(store.db.prepare('SELECT accepted FROM board_queue').get().accepted, 1);
});
