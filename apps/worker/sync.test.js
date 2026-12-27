import { Cloud } from './cloud.ts';
import { initial } from './protocol.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connect, enqueue, flush, effectiveProfile } from './sync.ts';

test('partial ACK, retry, generation and version boundaries', async (t) => {
  const db = connect(':memory:');
  t.after(() => db.close());
  const c = { generation: 1, version: 1 };
  const data = (id) => ({
    type: 'usage',
    id,
    run: 'test',
    model: 'demo',
    time: 10,
    size: 1,
    input: 0,
    output: 0,
    cached: 0,
    unmetered: true,
  });
  enqueue(db, 'a', c, data('1'));
  enqueue(db, 'a', c, data('2'));
  const transport = async (_, { events }) => ({ receipts: [{ id: events[0].id, status: 'duplicate' }] });
  await assert.rejects(flush(db, 'a', c, transport), /Sync conflict/);
  assert.equal(await flush(db, 'b', c, transport), 0);
  assert.equal(await flush(db, 'a', { ...c, generation: 2 }, transport), 0);
  assert.equal(await flush(db, 'a', c, transport), 1);
  const updated = { ...c, version: 2 };
  enqueue(db, 'a', updated, data('1'));
  assert.equal(await flush(db, 'a', updated, transport), 0);
});
test('priority sorting alone does not invalidate matching', () => {
  const profile = { targets: ['backend'] };
  assert.equal(effectiveProfile({ profile, preferences: { order: ['other'], revision: 3 } }), profile);
  assert.deepEqual(effectiveProfile({ profile, preferences: { must: 'Java' } }).targets, [
    'backend',
    'must=Java',
  ]);
});

test('offline primary stops when lease expires, reconnects without a scan and loses permission on standby', async (t) => {
  let stopped = 0;
  let started = 0;
  const cloud = new Cloud(
    () => ({ state: initial(), busy: false }),
    async () => {
      started++;
      return { status: 'succeeded' };
    },
    () => {},
    () => stopped++,
  );
  t.after(() => {
    clearTimeout(cloud.timer);
    clearTimeout(cloud.leaseTimer);
  });
  cloud.auth = { id: 'test', token: 'fixture', account: 'fixture' };
  cloud.config = {
    version: 1,
    generation: 1,
    threshold: 95,
    sources: [],
    preferences: {},
    profile: { targets: [] },
  };
  cloud.quotaAt = Date.now();
  cloud.sync = async () => {};
  cloud.request = async () => {
    throw Error('network');
  };
  cloud.until = Date.now() - 1;
  await cloud.tick();
  assert.equal(stopped, 1);
  assert.throws(() => cloud.options(), /permission/);
  cloud.request = async () => ({ primary: true, generation: 1, version: 1, until: Date.now() + 60000 });
  await cloud.tick();
  assert.deepEqual(cloud.options().sources, []);
  cloud.request = async () => ({ primary: false, generation: 2 });
  await cloud.tick();
  assert.equal(cloud.status, 'Standby');
  assert.equal(started, 0);
  assert.throws(() => cloud.options(), /permission/);
});
