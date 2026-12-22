import { expect, it } from 'vitest';
// Offline spike only. The real callback must verify tokens before accepting claims.
function simulateCallback(
  url: string,
  expectedState: string,
  verifiedEmail: string | null,
  allowlist: Set<string>,
) {
  const query = new URL(url).searchParams;
  if (!expectedState || query.get('state') !== expectedState || !query.get('code')) return 400;
  if (!verifiedEmail || !allowlist.has(verifiedEmail.toLowerCase())) return 403;
  return 200;
}
it('checks the invite boundary with a mock Google callback and no external requests', () => {
  const redirect = 'http://localhost:8787/api/v1/auth/google/callback';
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: 'fixture',
    redirect_uri: redirect,
    scope: 'openid email',
    response_type: 'code',
    state: 'test-state',
  }).toString();
  const callback = auth.searchParams.get('redirect_uri') + '?state=test-state&code=fake';
  const invited = new Set(['invited@example.org']);
  expect(simulateCallback(callback, 'test-state', 'invited@example.org', invited)).toBe(200);
  expect(simulateCallback(callback, 'wrong', 'invited@example.org', invited)).toBe(400);
  expect(simulateCallback(callback, 'test-state', null, invited)).toBe(403);
  expect(simulateCallback(callback, 'test-state', 'outsider@example.org', invited)).toBe(403);
});
