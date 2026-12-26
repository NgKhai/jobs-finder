import { transfer, type Query } from './d1-transfer.ts';
import { expect, it, vi, afterEach } from 'vitest';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import app from '../src/index.ts';
import { digest } from '../src/access.ts';
import { publish } from './store.ts';
import { probe, smoke } from './smoke.mjs';
import { readSnapshot } from './snapshot.ts';

const origin = 'https://jobs.example.org';
it('retries transient edge 404s even after health succeeds', async () => {
  const pause = vi.fn(async () => undefined);
  const network = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ok: true }))
    .mockResolvedValueOnce(new Response('Not Found', { status: 404 }))
    .mockResolvedValueOnce(Response.json({}, { status: 401 }));
  vi.stubGlobal('fetch', network);
  expect((await probe(origin, '/api/v1/health', pause)).status).toBe(200);
  expect((await probe(origin, '/api/v1/me', pause)).status).toBe(401);
  expect(pause).toHaveBeenCalledOnce();
});
it('preserves application errors and stops after 30 seconds of backoff', async () => {
  const pause = vi.fn(async () => undefined);
  const network = vi.fn(async () => new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', network);
  network
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response('ok'));
  expect((await probe(origin, '/api/v1/health', pause)).status).toBe(200);
  expect(pause).toHaveBeenCalledOnce();
  pause.mockClear();
  network.mockResolvedValueOnce(Response.json({}, { status: 404 }));
  expect((await probe(origin, '/api/v1/jobs', pause)).status).toBe(404);
  network.mockResolvedValueOnce(new Response(null, { status: 503 }));
  expect((await probe(origin, '/api/v1/health', pause)).status).toBe(503);
  expect(pause).not.toHaveBeenCalled();
  expect((await probe(origin, '/api/v1/health', pause)).status).toBe(404);
  expect(pause.mock.calls).toEqual([[1000], [2000], [4000], [8000], [15000]]);
});
const owner = 'owner@example.org';
const callback = '/api/v1/auth/google/callback';
const pair = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test', alg: 'RS256' };
function database() {
  const db = new DatabaseSync(':memory:');
  const migrations = new URL('../../../packages/database/migrations/', import.meta.url);
  for (const file of readdirSync(migrations).sort())
    db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  function prepare(sql: string, args: SQLInputValue[] = []) {
    const stmt = db.prepare(sql);
    return {
      bind: (...values: SQLInputValue[]): unknown => prepare(sql, values),
      first: (column?: string) => {
        const row = stmt.get(...args);
        return column ? row?.[column] : row;
      },
      all: async () =>
        stmt.columns().length
          ? { results: stmt.all(...args) }
          : { results: [], meta: stmt.run(...args) },
      run: () => ({ meta: stmt.run(...args) }),
    };
  }

  const DB = {
    prepare,
    batch: (statements: { all: () => Promise<unknown> }[]) =>
      Promise.all(statements.map((s) => s.all())),
  } as unknown as D1Database;
  const env = {
    DB,
    APP_ORIGIN: origin,
    STAGE: 'production',
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'test-only',
    OWNER_EMAIL: owner,
  };
  const request = async (
    path: string,
    cookie = '',
    headers: Record<string, string> = {},
    method = 'GET',
  ) => app.request(origin + path, { headers: { cookie, ...headers }, method }, env);
  return { request, db, env };
}
afterEach(() => vi.unstubAllGlobals());
const firstCookie = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((s) => s.includes('__Host-flow='))
    ?.split(';')[0] ?? '';
it('binds the callback to a browser, checks Google claims and revokes sessions', async () => {
  const { db, request } = database();
  let token = '';
  const network = vi.fn(async (url: string | URL) =>
    String(url).includes('/certs') ? Response.json({ keys: [jwk] }) : Response.json({ id_token: token }),
  );
  vi.stubGlobal('fetch', network);
  async function login(overrides: Record<string, unknown> = {}) {
    const start = await request('/api/v1/auth/google');
    const params = new URL(start.headers.get('Location')!).searchParams;
    expect(params.get('redirect_uri')).toBe(origin + callback);
    expect(params.get('code_challenge_method')).toBe('S256');
    const url = callback + '?state=' + params.get('state') + '&code=example';
    const browser = firstCookie(start);
    const calls = network.mock.calls.length;
    expect((await request(url, browser + 'x')).headers.get('location')).toContain('denied');
    expect(network.mock.calls.length).toBe(calls);
    token = await new SignJWT({
      email: owner,
      email_verified: true,
      sub: 'subject',
      iss: 'https://accounts.google.com',
      aud: 'client',
      nonce: params.get('nonce'),
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60,
      ...overrides,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .sign(pair.privateKey);
    const result = await request(url, browser);
    expect((await request(url, browser)).headers.get('Location')).toContain('denied');
    return result;
  }
  for (const bad of [
    { email: 'other@example.org' },
    { email_verified: false },
    { nonce: 'wrong' },
    { exp: 1 },
    { aud: 'other' },
    { iss: 'bad' },
  ])
    expect((await login(bad)).headers.get('location')).toContain('denied');
  const success = await login();
  expect(network).toHaveBeenCalledWith(
    'https://oauth2.googleapis.com/token',
    expect.objectContaining({ method: 'POST', redirect: 'manual' }),
  );
  expect(success.headers.get('location')).toBe('/app/discover');
  const value = success.headers.getSetCookie().find((c) => c.startsWith('__Host-jobs='))!;
  expect(value).toMatch(/HttpOnly/);
  expect(value).toMatch(/Secure/);
  const cookie = value.split(';')[0]!;
  expect((await request('/api/v1/me', cookie)).status).toBe(200);
  expect((await login({ sub: 'different' })).headers.get('location')).toContain('denied');
  const second = await login();
  const fresh = second.headers
    .getSetCookie()
    .find((c) => c.startsWith('__Host-jobs='))!
    .split(';')[0]!;
  const logout = '/api/v1/auth/logout';
  expect((await request(logout, cookie, { Origin: 'https://outside.example.org' }, 'POST')).status).toBe(
    403,
  );
  expect(
    (await request(logout, cookie, { Origin: origin, 'X-Jobs-CSRF': 'logout' }, 'POST')).status,
  ).toBe(204);
  expect((await request('/api/v1/me', cookie)).status).toBe(401);
  db.exec('UPDATE invitations SET revoked_at=1');
  expect((await request('/api/v1/me', fresh)).status).toBe(401);
  expect((await login()).headers.get('location')).toContain('denied');
  db.close();
});
it('checks cloud routing and idempotent staging seed through the deployment smoke suite', async () => {
  const { request, env, db } = database();
  env.STAGE = 'staging';
  const seed = readFileSync(new URL('./staging.sql', import.meta.url), 'utf8');
  db.exec(seed);
  db.exec(seed);
  const assets = {
    fetch: async (req: Request) =>
      new Response(new URL(req.url).pathname === '/index.html' ? '<div id="root"></div>' : 'unexpected'),
  };
  vi.stubGlobal('fetch', async (url: string) => app.request(url, {}, { ...env, ASSETS: assets }));
  await smoke(origin);
  expect((await request('/api/v1/demo/jobs')).status).toBe(404);
  db.prepare('INSERT INTO invitations(email) VALUES(?)').run(owner);
  db.prepare('INSERT INTO users VALUES(?,?,?,1)').run('mine', 'sub', owner);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(await digest('valid'), 'mine', 4102444800);
  const cookie = '__Host-jobs=valid';
  const list = (await (await request('/api/v1/jobs', cookie)).json()) as { items: { id: string }[] };
  expect(list.items).toHaveLength(1);
  expect((await request('/api/v1/jobs/' + list.items[0]!.id, cookie)).status).toBe(200);
  db.close();
});
it('isolates production users, staging, and expired cookies', async () => {
  const { request, env, db } = database();
  const snapshot = readSnapshot('fixture');
  await publish(env.DB, snapshot);
  const path = '/api/v1/jobs';
  const detail = path + '/' + snapshot.contents[0]!.jobs[0]!.id;
  expect((await request(path)).status).toBe(401);
  expect((await request('/app/discover')).status).toBe(404);
  db.prepare('INSERT INTO invitations(email) VALUES(?)').run(owner);
  db.prepare('INSERT INTO users VALUES(?,?,?,1)').run('mine', 'sub', owner);
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(await digest('valid'), 'mine', 4102444800);
  const cookie = '__Host-jobs=valid';
  expect(await (await request(path, cookie)).json()).toMatchObject({ items: [], dataset: 'private' });
  expect((await request(detail, cookie)).status).toBe(404);
  env.STAGE = 'staging';
  expect((await request(detail, cookie)).status).toBe(200);
  env.STAGE = 'production';
  db.prepare('INSERT INTO user_snapshots VALUES(?,?,1)').run(snapshot.id, 'mine');
  expect((await request(detail, cookie)).status).toBe(200);
  db.exec(
    "INSERT INTO invitations(email) VALUES('other@example.org'); INSERT INTO users VALUES('other','sub2','other@example.org',1); UPDATE user_snapshots SET user_id='other'",
  );
  expect((await request(detail, cookie)).status).toBe(404);
  db.exec('UPDATE sessions SET expires_at=1');
  expect((await request(path, cookie)).status).toBe(401);
  db.close();
});
it('keeps writes scoped to a role and actor, rejects tampering and stale changes', async () => {
  const { db, env } = database();
  const s = readSnapshot('fixture');
  await publish(env.DB, s);
  env.STAGE = 'staging';
  Object.assign(env, { INVITED_EMAILS: '["two@example.org"]' });
  for (const [user, email] of [
    ['one', owner],
    ['two', 'two@example.org'],
  ] as const) {
    db.prepare('INSERT INTO invitations VALUES(?,1,NULL)').run(email);
    db.prepare('INSERT INTO users VALUES(?,?,?,1)').run(user, user, email);
    db.prepare('INSERT INTO sessions VALUES(?,?,4102444800)').run(await digest(user), user);
  }
  const request = (path: string, body?: unknown, user = 'one', method = 'PATCH', site = origin) =>
    app.request(
      origin + '/api/v1/' + path,
      {
        headers: {
          Cookie: '__Host-jobs=' + user,
          Origin: site,
          'X-Jobs-CSRF': 'workspace',
          'Content-Type': 'application/json',
        },
        ...(body ? { method, body: JSON.stringify(body) } : {}),
      },
      env,
    );
  const id = s.contents[0]!.jobs[0]!.id,
    job = 'jobs/' + id;
  const patch = { revision: 0, saved: true, notes: 'private', read: true };
  expect((await request(job + '/state', patch, 'one', 'PATCH', 'https://example.net')).status).toBe(403);
  expect((await request(job + '/state', patch, 'guest')).status).toBe(401);
  expect((await request(job + '/state', { ...patch, user_id: 'two' })).status).toBe(400);
  expect((await request('jobs/' + 'f'.repeat(64) + '/state', patch)).status).toBe(404);
  expect((await request(job + '/state', patch)).status).toBe(200);
  expect((await request(job + '/state', patch)).status).toBe(409);
  expect(await (await request(job)).json()).toMatchObject({ saved: true, notes: 'private', read: true });
  expect(await (await request(job, undefined, 'two')).json()).toMatchObject({ saved: false, notes: '' });
  expect(await (await request('jobs/' + s.contents[0]!.jobs[1]!.id)).json()).toMatchObject({
    saved: false,
    notes: '',
  });
  expect(await (await request('jobs?view=saved&read=read')).json()).toMatchObject({ total: 1 });
  expect(await (await request('jobs?view=all&skill=flutter&mode=remote')).json()).toMatchObject({
    total: 5,
  });
  expect(await (await request('jobs?view=all&location=unknown')).json()).toMatchObject({ total: 1 });
  expect(await (await request('overview')).json()).toMatchObject({
    roles: 27,
    posts: 27,
    saved: 1,
    missing: 1,
  });
  expect(
    (await request(job + '/feedback', { reason: 'level', comment: 'test' }, 'one', 'POST')).status,
  ).toBe(201);
  expect((await request(job + '/revisions', { body: 'extra', revision: 0 }, 'one', 'POST')).status).toBe(
    201,
  );
  expect(await (await request(job)).json()).toMatchObject({
    supplement: 'extra',
    body: s.contents[0]!.entry.text,
  });
  expect(await (await request(job, undefined, 'two')).json()).toMatchObject({ supplement: null });
  const jd = { body: 'test role', notes: '', url: null };
  for (const status of [201, 200])
    expect((await request('jobs/import', jd, 'one', 'POST')).status).toBe(status);
  expect(await (await request('imports', undefined, 'two')).json()).toEqual([]);
  for (const path of ['preferences', 'settings']) {
    const value = await (await request(path)).json();
    const method = path === 'preferences' ? 'PUT' : 'PATCH';
    expect((await request(path, value, 'one', method)).status).toBe(200);
    expect((await request(path, value, 'one', method)).status).toBe(409);
    expect(await (await request(path)).json()).toMatchObject({ revision: 1 });
  }
  expect((await request(job + '/state', { revision: 1, hidden: true })).status).toBe(200);
  expect(await (await request('jobs?view=hidden')).json()).toMatchObject({ total: 1 });
  expect(await (await request('jobs?view=all&minSalary=15')).json()).toMatchObject({ total: 0 });
  const prefs = (await (await request('preferences')).json()) as { order: string[] };
  expect(
    (await request('preferences', { ...prefs, order: prefs.order.reverse() }, 'one', 'PUT')).status,
  ).toBe(200);
  expect(await (await request('jobs?limit=1')).json()).toMatchObject({ total: 24 });
  env.STAGE = 'production';
  expect((await request(job + '/state', { revision: 1, saved: false })).status).toBe(404);
  db.close();
});
it('resumes a partial D1 import and never activates data for another account', async () => {
  const { db } = database();
  const s = readSnapshot('fixture');
  const query: Query = async (sql, ...values) => db.prepare(sql).all(...values);
  db.prepare('INSERT INTO invitations VALUES(?,1,NULL)').run(owner);
  db.prepare("INSERT INTO users VALUES('one','sub',?,1)").run(owner);
  await expect(transfer(query, s, owner, 'other')).rejects.toThrow('OWNER_MISMATCH');
  await expect(
    transfer(
      async (sql, ...values) => {
        if (sql.includes('INSERT INTO jobs ')) throw Error('STOP');
        return query(sql, ...values);
      },
      s,
      owner,
      'one',
    ),
  ).rejects.toThrow('STOP');
  expect(await query('SELECT * FROM user_snapshots')).toHaveLength(0);
  expect(await transfer(query, s, owner, 'one')).toMatchObject({
    counts: { jobs: 27 },
    alreadyActive: false,
  });
  expect(await transfer(query, s, owner, 'one')).toMatchObject({ alreadyActive: true });
  await expect(transfer(query, { ...s, id: 'x' }, owner, 'one')).rejects.toThrow('ALREADY_HAS_DATA');
  db.exec('UPDATE invitations SET revoked_at=2');
  await expect(transfer(query, s, owner, 'one')).rejects.toThrow('OWNER_MISMATCH');
  db.close();
});
