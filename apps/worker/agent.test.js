import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { Store } from './store.ts';
import { Queue, Control, policy, collect, readSource } from './agent.ts';
import { initial } from './protocol.ts';
import { cacheKey } from './codex.ts';
const profile = { years: 1, summary: 'developer', skills: [], targets: [], avoid: [] };
const source = 'https://www.facebook.com/groups/jobs/';
const post = (id, text = 'Post ' + id) => ({
  id: String(id),
  text,
  url: source + 'posts/' + id + '/',
  group: source,
  firstSeenAt: '2026-01-02T10:00:00Z',
});
const result = { category: 'discussion', roles: [] };
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'jobs-tests-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function fixture(t, infer) {
  const store = new Store(':memory:', profile);
  t.after(() => store.close());
  const state = initial();
  state.runId = 'abc';
  store.db.exec("INSERT INTO runs(id,started,status) VALUES ('abc',0,'Running')");
  return new Queue(store, state, new Control(), () => {}, infer);
}
test('snapshot migration reuses validated cache, preserves local edits and updates on CV change', (t) => {
  const dir = temp(t),
    file = join(dir, 'agent.sqlite');
  mkdirSync(join(dir, 'posts'));
  mkdirSync(join(dir, 'codex-cache'));
  const p = post(1);
  writeFileSync(join(dir, 'posts', 'post-1.json'), JSON.stringify(p));
  writeFileSync(join(dir, 'codex-cache', cacheKey(p.text, profile) + '.json'), JSON.stringify(result));
  const s = new Store(file, profile);
  s.seed(dir);
  s.seed(dir);
  assert.equal(s.pending(), 0);
  assert.throws(() => new Store(file, profile), /already running/);
  assert.equal(s.put(post(2, '  POST   1  ')), 'duplicate');
  assert.equal(s.report().entries[0].sources.length, 2);
  assert.equal(s.known('1', 'Post… See more'), true);
  assert.equal(s.known('1', 'Post changed'), false);
  assert.equal(s.put(post(1, 'Post changed')), 'fresh');
  s.db.exec("INSERT INTO runs(id,started,status) VALUES ('x',0,'Running')");
  s.close();
  const next = new Store(file, profile);
  next.seed(dir);
  assert.equal(next.db.prepare('SELECT status FROM runs').get().status, 'Interrupted');
  assert.equal(next.pending(), 1);
  assert.equal(next.tasks()[0].text, 'Post changed');
  next.close();
  const changed = new Store(file, { ...profile, years: 2 });
  changed.seed(dir);
  assert.equal(changed.pending(), 2);
  changed.close();
});
test('limited batches, retry only invalid row, charge usage once and avoid repeated calls', async (t) => {
  const sizes = [];
  const q = fixture(t, async (texts, _, meter) => {
    sizes.push(texts.length);
    meter({ input_tokens: 12, output_tokens: 3, cached_input_tokens: 4 });
    const bad = sizes.length === 1;
    return texts.map((_, i) => (bad && !i ? undefined : result));
  });
  for (let i = 0; i < 65; i++) q.db.put(post(i));
  q.pump();
  assert.equal(q.jobs.size, 3);
  assert.equal(q.active.size, 60);
  await q.drain();
  assert.equal(q.state.tokens, sizes.length * 15);
  assert.equal(q.state.analyzed, 65);
  assert.equal(q.db.pending(), 0);
  assert.equal(
    sizes.reduce((a, b) => a + b),
    66,
  );
  const calls = sizes.length;
  for (let i = 0; i < 65; i++) assert.equal(q.db.put(post(i)), 'known');
  await q.drain();
  assert.equal(sizes.length, calls);
});
test('stop wakes pause, failure preserves pending jobs without an infinite retry', async (t) => {
  const q = fixture(t, async () => {
    throw Error('offline');
  });
  q.db.put(post(1));
  q.control.set(true);
  q.pump(true);
  assert.equal(q.jobs.size, 0);
  const waiting = q.control.gate();
  q.control.set(false);
  await waiting;
  await q.drain();
  assert.equal(q.blocked, true);
  assert.equal(q.db.pending(), 1);
  q.control.set(true);
  const pending = q.control.gate();
  q.control.stop();
  await assert.rejects(pending, { name: 'AbortError' });
});
test('interruption after commit only replays uncommitted work', async (t) => {
  const q = fixture(t, async (texts) => texts.map(() => result));
  for (let i = 0; i < 21; i++) q.db.put(post(i));
  q.pump();
  await Promise.all(q.jobs);
  q.control.stop();
  assert.equal(q.db.report().entries.length, 20);
  assert.equal(q.db.pending(), 1);
  const resumed = new Queue(q.db, initial(), new Control(), () => {}, q.infer);
  await resumed.drain();
  assert.equal(resumed.state.analyzed, 1);
  assert.equal(q.db.pending(), 0);
});
test('bounded scan defaults and deep mode', () => {
  const now = 100 * 3600000;
  assert.equal(policy(0, false, now).limit, 100);
  assert.equal(policy(now, false, now).limit, 50);
  assert.equal(policy(now - 24 * 3600000, false, now).limit, 100);
  assert.equal(policy(now - 72 * 3600000, false, now).wide, true);
  assert.equal(policy(now, true, now).wide, true);
});
test('real Edge with routed feed stops at 20 distinct known IDs, no new inference', async (t) => {
  const browser = await chromium.launch({ channel: 'msedge' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const q = fixture(t, async (texts) => texts.map(() => result));
  let html = '<div role="feed" style="font-size:6px">';
  for (let i = 0; i < 22; i++) {
    const p = post(i);
    html +=
      '<div><a href="' + p.url + '">1h</a><div data-ad-preview="message">' + p.text + '</div></div>';
    q.db.put(p);
  }
  await page.route('**/*', (r) => r.fulfill({ contentType: 'text/html', body: html + '</div>' }));
  await q.drain();
  q.db.db
    .prepare('INSERT INTO source_checkpoints(source,last_success) VALUES (?,?)')
    .run(source, Date.now());
  assert.equal(await collect(page, source, 0, 0, false, q), '20 known');
  assert.equal(q.state.known, 20);
  assert.equal(q.db.pending(), 0);
  assert.equal(q.state.fresh, 0);
});
test('first group retries a failed navigation once, then stops on access denial', async (t) => {
  const browser = await chromium.launch({ channel: 'msedge' });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const q = fixture(t, async (texts) => texts.map(() => result));
  let calls = 0;
  await page.route('**/*', (r) => {
    if (!r.request().isNavigationRequest()) return r.abort();
    calls++;
    if (calls === 1)
      return r.fulfill({ status: 503, contentType: 'text/html', body: 'Temporarily unavailable' });
    if (calls > 2) return r.fulfill({ status: 403, contentType: 'text/html', body: 'Forbidden' });
    return r.fulfill({
      contentType: 'text/html',
      body: '<div role="feed"><div><a href="/groups/jobs/posts/32/">time</a><div data-ad-preview="message">Backend</div></div></div>',
    });
  });
  assert.equal(await readSource(page, source, 0, 1, false, q), 'Limit');
  assert.equal(q.state.seen, 1);
  assert.equal(calls, 2);
  assert.equal(await readSource(page, source, 0, 1, false, q), 'HTTP 403');
  assert.equal(calls, 3);
});
