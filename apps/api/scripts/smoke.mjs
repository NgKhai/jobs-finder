import assert from 'node:assert/strict';
export async function smoke(origin) {
  for (const [path, status] of [
    ['/api/v1/health', 200],
    ['/api/v1/jobs', 401],
    ['/api/v1/me', 401],
    ['/api/v1/unknown', 404],
    ['/app/discover', 302],
    ['/login', 200],
    ['/demo/saved', 200],
    ['/api/v1/auth/google', 302],
  ]) {
    const res = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    assert.equal(res.status, status, path);
    if (path === '/app/discover')
      assert.equal(new URL(res.headers.get('location'), origin).pathname, '/login');
    else if (path === '/api/v1/auth/google') {
      const location = new URL(res.headers.get('location'));
      assert.equal(location.origin, 'https://accounts.google.com');
      assert.equal(location.searchParams.get('redirect_uri'), origin + '/api/v1/auth/google/callback');
    } else if (path.startsWith('/api/'))
      assert.match(res.headers.get('content-type') ?? '', /application\/json/);
    else assert.match(await res.text(), /id="root"/);
  }
}
