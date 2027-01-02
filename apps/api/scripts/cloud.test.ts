import { checkCareer } from './check-career.ts';
import { it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { publish } from './store.ts';
import { readSnapshot } from './snapshot.ts';
import app from '../src/index.ts';
import { configuration, connect, flush, materialize } from '../../worker/sync.ts';
import { initial } from '../../worker/protocol.ts';
import { stmt } from '../src/events.ts';
const root = resolve('../..');
const real = process.env.JOBS_VERIFY_ARCHIVE === '670';
it(
  (real ? '670 posts replay: ' : 'fixture: ') +
    'sync, replay, device permissions, private PDF and application history',
  async () => {
    const wrangler = createRequire(import.meta.url)('wrangler') as typeof import('wrangler');
    const proxy = await wrangler.getPlatformProxy<{ DB: D1Database }>({
      configPath: 'wrangler.jsonc',
      persist: false,
      remoteBindings: false,
    });
    const db = proxy.env.DB,
      q = stmt(db);
    const local = connect(':memory:');
    try {
      const migrations = resolve(root, 'packages/database/migrations');
      for (const file of readdirSync(migrations).sort()) {
        const sql = readFileSync(resolve(migrations, file), 'utf8').replace(/^--.*$/gm, '');
        for (const statement of sql.split(/;\s*(?=CREATE |$)/).filter((x) => x.trim()))
          await db.prepare(statement.trim()).run();
      }
      const snap = readSnapshot(real ? 'local' : 'fixture', root);
      await publish(db, snap);
      const env = { DB: db, DISCOVER: snap.scope };
      const origin = 'http://127.0.0.1:8787';
      const url = origin + '/api/v1/';
      const api = async (path: string, data?: unknown, token?: string, status = 200) => {
        const res = await app.request(
          url + path,
          {
            method: path === 'agent-settings' && data ? 'PUT' : data === undefined ? 'GET' : 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(path.startsWith('agent/')
                ? token
                  ? { Authorization: 'Bearer ' + token }
                  : {}
                : { Origin: origin, 'X-Jobs-CSRF': 'workspace' }),
            },
            ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
          },
          env,
        );
        expect(res.status, path).toBe(status);
        return res.json() as Promise<{
          id: string;
          code: string;
          secret: string;
          token: string;
          generation: number;
          receipts: { status: string }[];
          posts: number;
          score: number;
          command: { id: string; lease: string };
        }>;
      };
      const old = snap.contents[0]!.jobs[0]!.id;
      const user = real ? 'dev:local' : 'test:fixture';
      await q(
        'INSERT INTO job_states(user_id,job_id,revision,saved,hidden,is_read,notes) VALUES(?,?,1,1,1,1,?)',
        user,
        old,
        'retain',
      ).run();
      const pair = await api('agent/pairings', { name: 'test' });
      await api('devices/pair', { code: pair.code });
      const { token, id } = await api('agent/pairings/exchange', { secret: pair.secret });
      await api('agent/pairings/exchange', { secret: pair.secret }, undefined, 400);
      const send = (path: string, data?: unknown) => api('agent/' + path, data, token);
      const profile = snap.profile ?? { years: 1, summary: 'dev', skills: [], targets: [], avoid: [] };
      const poll = { ...initial(), busy: false, version: 0, generation: 0 };
      const { generation } = await send('poll', poll);
      await send('bootstrap', { groups: snap.config.groups, profile, generation });
      const config = configuration.parse(await send('config'));
      if (real) {
        const src = new DatabaseSync(resolve(root, 'data/agent.sqlite'), { readOnly: true });
        try {
          for (const table of [
            'agent_contents',
            'agent_posts',
            'agent_cache',
            'runs',
            'ai_usage',
            'run_posts',
            'run_sources',
          ]) {
            if (!src.prepare('SELECT name FROM sqlite_master WHERE name=?').get(table)) continue;
            for (const row of src.prepare('SELECT * FROM ' + table).all()) {
              local
                .prepare(
                  'INSERT INTO ' +
                    table +
                    ' VALUES(' +
                    Object.keys(row)
                      .map(() => '?')
                      .join(',') +
                    ')',
                )
                .run(...Object.values(row));
            }
          }
        } finally {
          src.close();
        }
        expect(local.prepare('SELECT count(*) n FROM agent_posts').get()?.n).toBe(670);
      } else {
        const { Store } = await import('../../worker/store.ts');
        const store = new Store(':memory:', profile);
        const group = config.sources[0]!.url;
        store.put({ id: '888', group, url: group + 'posts/888/', text: 'New backend opening' });
        store.complete(store.tasks()[0]!.key, {
          category: 'hiring',
          roles: snap.contents[0]!.entry.roles,
        });
        for (const table of ['agent_contents', 'agent_posts', 'agent_cache']) {
          for (const row of store.db.prepare('SELECT * FROM ' + table).all())
            local
              .prepare(
                'INSERT INTO ' +
                  table +
                  ' VALUES(' +
                  Object.keys(row)
                    .map(() => '?')
                    .join(',') +
                  ')',
              )
              .run(...Object.values(row));
        }
        store.close();
      }
      materialize(local, id, config);
      await expect(
        flush(local, id, config, async (p, b) => {
          await send(p, b);
          throw Error('lost ACK');
        }),
      ).rejects.toThrow('lost ACK');
      const sent = await flush(local, id, config, send);
      expect(sent).toBeGreaterThan(0);
      materialize(local, id, config);
      expect(await flush(local, id, config, send)).toBe(0);
      const detail = await api('jobs/' + old);
      expect(detail).toMatchObject({ saved: true, hidden: true, read: true, notes: 'retain' });
      const stats = await api('overview');
      const counts = await q(
        'SELECT (SELECT count(*) FROM jobs WHERE snapshot=a.snapshot) roles,(SELECT count(*) FROM posts WHERE snapshot=a.snapshot) urls,(SELECT count(*) FROM post_contents WHERE snapshot=a.snapshot) contents FROM agent_ownership a WHERE user_id=?',
        user,
      ).first();
      if (real) {
        console.log('isolated D1 replay', counts, 'events', sent);
        expect(counts).toEqual({ roles: 750, urls: 600, contents: 491 });
        expect(stats.posts).toBe(670);
      } else expect(Number(counts?.roles)).toBeGreaterThan(snap.stats.roles);
      if (!real) {
        const listing = {
          type: 'listing',
          protocol: 2,
          provider: 'topcv',
          externalId: '123',
          url: 'https://www.topcv.vn/viec-lam/backend/123.html',
          firstSeenAt: new Date().toISOString(),
          run: '',
          observed: 1,
          metadata: {
            title: 'Backend',
            employer: 'Test',
            requisition: 'EMP-1234',
            location: null,
            postedAt: null,
            expiresAt: null,
            salary: null,
            workMode: null,
            seniority: null,
          },
          text: 'Backend test',
          roles: snap.contents[0]!.entry.roles.slice(0, 1).map((r) => ({ ...r, location: 'HCM' })),
        };
        for (const [i, observed] of [1, 2, 1].entries()) {
          const event = {
            id: String(observed).repeat(64),
            payload: { ...listing, observed, text: listing.text + observed },
          };
          const response = await send('events', {
            generation,
            version: config.version,
            events: [event],
          });
          expect(response.receipts[0]!.status).toBe(i === 2 ? 'duplicate' : 'accepted');
        }
        const saved = await q(
          'SELECT b.observed,c.body FROM board_listings b JOIN posts p USING(snapshot,external_id) JOIN post_contents c ON c.snapshot=p.snapshot AND c.hash=p.content_hash WHERE b.external_id=?',
          'topcv:123',
        ).first();
        expect(saved).toMatchObject({ observed: 2, body: 'Backend test2' });
        const active = await q(
          'SELECT count(*) n FROM board_roles WHERE external_id=? AND active=1',
          'topcv:123',
        ).first();
        expect(active).toMatchObject({ n: 1 });
        expect(config.emailListings).toBe(true);
        const emailListing = {
          ...listing,
          provider: 'linkedin',
          url: 'https://www.linkedin.com/jobs/view/12345678/',
          externalId: '12345678',
          text: 'Email job only',
        };
        const batch = {
          generation,
          version: config.version,
          events: [{ id: 'e'.repeat(64), payload: emailListing }],
        };
        expect((await send('events', batch)).receipts[0]!.status).toBe('accepted');
        expect((await send('events', batch)).receipts[0]!.status).toBe('duplicate');
        const row = await q(
          'SELECT provider,external_id FROM board_listings WHERE external_id=?',
          'linkedin:12345678',
        ).first();
        expect(row).toMatchObject({ provider: 'linkedin', external_id: 'linkedin:12345678' });
        const review = async () =>
          (await api('duplicates')) as unknown as {
            snapshot: string;
            pairs: { left: { id: string }; right: { id: string }; state: string; reason: string }[];
          };
        const { snapshot, pairs } = await review();
        const pair = pairs.find((p) => p.reason === 'employer-code')!;
        expect(pair.state).toBe('automatic');
        const decision = {
          snapshot,
          left: pair.left.id,
          right: pair.right.id,
          revision: 0,
          action: 'separate',
        };
        expect(await api('jobs?view=all&grouping=merged&company=Test')).toMatchObject({
          total: 1,
          items: [{ sourceCount: 2 }],
        });
        await api('duplicates', decision);
        await api('duplicates', decision, undefined, 409);
        expect(await api('jobs?view=all&grouping=merged')).toMatchObject({ total: 0 });
        await api('duplicates', { ...decision, action: 'undo', revision: 1 });
        expect(await api('jobs/' + pair.left.id)).toMatchObject({ merged: true, sourceCount: 2 });
        await q(
          "UPDATE board_listings SET metadata=json_remove(metadata,'$.requisition') WHERE external_id IN ('topcv:123','linkedin:12345678')",
        ).run();
        expect((await review()).pairs.find((p) => p.left.id === pair.left.id)?.state).toBe('pending');
        await api('duplicates', { ...decision, action: 'merge', revision: 2 });
        expect(await api('jobs?view=all&grouping=multiple&company=Test')).toMatchObject({ total: 1 });
        await api('duplicates', { ...decision, action: 'undo', revision: 3 });
        expect(await api('jobs?view=all&company=Test')).toMatchObject({ total: 2 });
        await q(
          "UPDATE board_listings SET metadata=json_set(metadata,'$.expiresAt','2020-01-01T00:00:00.000Z') WHERE external_id='topcv:123'",
        ).run();
        expect(await api('jobs?view=all&company=Test')).toMatchObject({ total: 1 });
        expect(await api('jobs?view=recommended&company=Test&deadline=expired')).toMatchObject({
          total: 0,
        });
        expect(await api('jobs?view=all&company=Test&deadline=expired')).toMatchObject({ total: 1 });
      }
      const command = { kind: 'SCAN_ALL', requestKey: crypto.randomUUID() };
      const queued = await api('commands', command, undefined, 202);
      expect(await api('commands', command, undefined, 202)).toEqual(queued);
      await api('commands/' + queued.id + '/cancel', {});
      const next = await api(
        'commands',
        { kind: 'MATCH_CV', target: old, requestKey: crypto.randomUUID() },
        undefined,
        202,
      );
      expect(
        await send('poll', {
          ...poll,
          generation,
          version: config.version,
          alert: 'Codex quota threshold',
        }),
      ).not.toHaveProperty('command');
      const lease = (await send('poll', { ...poll, generation, version: config.version })).command;
      expect(lease.id).toBe(next.id);
      await send('commands/' + lease.id + '/result', {
        lease: lease.lease,
        generation,
        status: 'succeeded',
        analysis: { score: 90, evidence: 'a', gaps: 'b', questions: 'c', recommendation: 'd' },
      });
      expect((await api('analysis/' + old)).score).toBe(90);

      // A second, approved device stays standby and cannot write or promote over a live primary.
      const second = await api('agent/pairings', { name: 'standby' });
      await api('devices/pair', { code: second.code });
      const standby = await api('agent/pairings/exchange', { secret: second.secret });
      await api('agent/config', undefined, standby.token, 403);
      await api('devices/' + standby.id + '/promote', {}, undefined, 409);
      await api('commands', { ...command, kind: 'DELETE_ALL' }, undefined, 400);
      const oldEvent = local.prepare('SELECT event_id,payload FROM sync_outbox LIMIT 1').get()!;
      const conflict = {
        generation,
        version: config.version,
        events: [
          {
            id: oldEvent.event_id,
            payload: {
              type: 'quota',
              value: {
                time: new Date().toISOString(),
                primary: { resetsAt: 1, usedPercent: 15 },
                secondary: { resetsAt: 1, usedPercent: 35 },
              },
            },
          },
        ],
      };
      expect(await send('events', conflict)).toMatchObject({ receipts: [{ status: 'conflict' }] });
      if (!real) {
        const imported = await api(
          'jobs/import',
          { body: 'Backend developer with Java and SQL', notes: '', url: null },
          undefined,
          201,
        );
        const manual = await api(
          'commands',
          { kind: 'MATCH_CV', target: imported.id, requestKey: crypto.randomUUID() },
          undefined,
          202,
        );
        const task = (await send('poll', { ...poll, generation, version: config.version })).command;
        expect(task).toMatchObject({
          id: manual.id,
          detail: { body: 'Backend developer with Java and SQL' },
        });
        await send('commands/' + manual.id + '/result', {
          lease: task.lease,
          generation,
          status: 'succeeded',
          analysis: { score: 55, evidence: 'a', gaps: 'b', questions: 'c', recommendation: 'd' },
        });
        expect((await api('analysis/' + imported.id)).score).toBe(55);
        const event = JSON.parse(String(oldEvent.payload));
        const url = config.sources[0]!.url;
        const quota = conflict.events[0]!.payload;
        const run = crypto.randomUUID();
        const post = {
          ...event,
          text: 'Strong new job',
          sources: [{ url: url + 'posts/889/', group: url, firstSeenAt: new Date().toISOString(), run }],
          roles: [{ ...event.roles[0], fit: 'strong', score: 95, location: 'Hanoi' }],
        };
        await send('events', {
          generation,
          version: config.version,
          events: [
            { id: 'a'.repeat(64), payload: quota },
            { id: 'b'.repeat(64), payload: post },
          ],
        });
        expect(await api('commands')).toContainEqual(
          expect.objectContaining({ kind: 'REANALYZE_JOB', status: 'queued' }),
        );
        expect(await api('jobs?view=all&runId=' + run)).toMatchObject({ total: 1 });
        const historical = crypto.randomUUID();
        for (const runId of [historical, run]) {
          await q(
            'INSERT INTO worker_runs VALUES (?,?,?,?,?)',
            user,
            runId,
            id,
            JSON.stringify({ id: runId }),
            Date.now(),
          ).run();
        }
        expect(await api('runs')).toEqual(
          expect.arrayContaining([
            { id: historical, hasResults: false },
            { id: run, hasResults: true },
          ]),
        );
      }
      await api('jobs/' + old + '/revisions', { revision: 0, body: 'New requirements' }, undefined, 201);
      expect(await api('analysis/' + old)).toBeNull();
      if (!real) {
        await api('agent-settings', {
          profile: { ...profile, years: 7 },
          threshold: 90,
          version: config.version,
        });
        await api('agent/events', conflict, token, 409);
        const changed = configuration.parse(await send('config'));
        expect(changed.profile.years).toBe(7);
        await send('poll', {
          ...poll,
          generation,
          version: changed.version,
          alert: 'Facebook session expired',
        });
        expect(await api('commands')).toContainEqual(
          expect.objectContaining({ kind: 'REANALYZE_JOB', status: 'failed' }),
        );
        expect(await api('notifications')).toContainEqual(
          expect.objectContaining({ message: 'Facebook session expired' }),
        );
      }
      await checkCareer(env, old, real ? process.env.JOBS_VERIFY_PDF : undefined);
      if (real && process.env.JOBS_VERIFY_PDF)
        console.log('Private PDF round trip and application history verified');
      await api('devices/' + id + '/revoke', {});
      await api('devices/' + standby.id + '/promote', {});
      const replacement = await api('agent/poll', poll, standby.token);
      expect(replacement.generation).toBeGreaterThan(generation);
      await api('agent/events', conflict, standby.token, 409);

      await api('agent/poll', poll, token, 401);
    } finally {
      local.close();
      await proxy.dispose();
    }
  },
  180000,
);
