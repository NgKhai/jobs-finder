import { Hono, type Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { sessionSchema } from '@jobs/contracts';

type Identity = { id: string; email: string };
type Bindings = {
  DB: D1Database;
  DISCOVER?: string;
  TEST_RUN?: string;
  STAGE?: string;
  APP_ORIGIN?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  OWNER_EMAIL?: string;
  INVITED_EMAILS?: string;
  ASSETS?: Fetcher;
};
export type Head = { scope: 'local' | 'fixture' | 'private'; snapshot: string };
export type Env = {
  Bindings: Bindings;
  Variables: { requestId: string; head: Head; actor: string; agent: import('./events').Agent };
};
type RequestContext = Context<Env>;
const callback = '/api/v1/auth/google/callback';
const cookie = '__Host-jobs';
const flow = '__Host-flow';
const options = { path: '/', secure: true, httpOnly: true, sameSite: 'Lax' as const };
const now = () => Math.floor(Date.now() / 1000);
const expire = 7 * 86400;
const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));
export async function digest(s: string) {
  return encode(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
}
const keys = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
export async function verifyGoogle(token: string, audience: string, nonce: string, jwks = keys) {
  const { payload } = await jwtVerify(token, jwks, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience,
    algorithms: ['RS256'],
    requiredClaims: ['exp', 'iat', 'sub', 'email', 'nonce'],
  });
  if (
    payload.nonce !== nonce ||
    payload.email_verified !== true ||
    typeof payload.email !== 'string' ||
    !payload.sub ||
    (payload.azp !== undefined && payload.azp !== audience) ||
    (Array.isArray(payload.aud) && payload.aud.length !== 1)
  )
    throw Error('Unverified identity');
  return { sub: payload.sub, email: payload.email.trim().toLowerCase() };
}

export function local(c: RequestContext) {
  const env = c.env;
  return (
    !env?.STAGE &&
    !env?.APP_ORIGIN &&
    (env?.DISCOVER === 'local' || env?.DISCOVER === 'fixture') &&
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname)
  );
}
export function configured(c: RequestContext) {
  const e = c.env;
  return (
    (e?.STAGE === 'staging' || e?.STAGE === 'production') &&
    e.APP_ORIGIN?.startsWith('https://') &&
    new URL(c.req.url).origin === e.APP_ORIGIN &&
    e.GOOGLE_CLIENT_ID &&
    e.GOOGLE_CLIENT_SECRET &&
    e.OWNER_EMAIL?.trim()
  );
}
export function allowed(env: Bindings, email: string) {
  const extra: unknown = JSON.parse(env.INVITED_EMAILS || '[]');
  return (
    env.OWNER_EMAIL?.trim().toLowerCase() === email ||
    (Array.isArray(extra) &&
      extra.some((value) => typeof value === 'string' && value.trim().toLowerCase() === email))
  );
}
export async function identity(c: RequestContext) {
  const token = getCookie(c, cookie);
  if (!configured(c) || !token) return null;
  const user = await c.env.DB.prepare(
    `SELECT u.id,u.email FROM sessions s JOIN users u ON s.user_id=u.id
 JOIN invitations i ON i.email=u.email WHERE s.token_hash=? AND s.expires_at>? AND i.revoked_at IS NULL`,
  )
    .bind(await digest(token), now())
    .first<Identity>();
  return user && allowed(c.env, user.email) ? user : null;
}
export function failure(c: RequestContext, status: 400 | 401 | 403 | 404 | 409 | 503, code: string) {
  return c.json({ error: { code, message: code, requestId: c.var.requestId } }, status);
}
export const auth = new Hono<Env>();
auth.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  c.header('Referrer-Policy', 'no-referrer');
  return next();
});
auth.get('/google', async (c) => {
  if (!configured(c)) return failure(c, 503, 'AUTH_UNAVAILABLE');
  const state = random(),
    browser = random(),
    nonce = random(),
    verifier = random();
  const db = c.env.DB;
  await db.batch([
    db.prepare('DELETE FROM oauth_flows WHERE expires_at<=?').bind(now()),
    db.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now()),
    db
      .prepare('INSERT INTO oauth_flows VALUES(?,?,?,?,?)')
      .bind(await digest(state), await digest(browser), nonce, verifier, now() + 600),
  ]);
  setCookie(c, flow, browser, { ...options, maxAge: 600 });
  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: c.env.APP_ORIGIN + callback,
    scope: 'openid email',
    response_type: 'code',
    state,
    nonce,
    code_challenge: await digest(verifier),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  return c.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params);
});
auth.get('/google/callback', async (c) => {
  if (!configured(c)) return failure(c, 503, 'AUTH_UNAVAILABLE');
  const { code, state } = c.req.query();
  const browser = getCookie(c, flow);
  const denied = () => c.redirect('/login?error=denied');
  if (!state || !code || !browser) return denied();
  const db = c.env.DB;
  const record = await db
    .prepare(
      'DELETE FROM oauth_flows WHERE state_hash=? AND browser_hash=? AND expires_at>? RETURNING nonce,verifier',
    )
    .bind(await digest(state), await digest(browser), now())
    .first<{ nonce: string; verifier: string }>();
  if (!record) return denied();
  setCookie(c, flow, '', { ...options, maxAge: 0 });
  let claims;
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      // Workers supports manual redirects on our compatibility date. res.ok rejects 3xx.
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({
        code,
        code_verifier: record.verifier,
        client_id: c.env.GOOGLE_CLIENT_ID!,
        client_secret: c.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: c.env.APP_ORIGIN + callback,
        grant_type: 'authorization_code',
      }),
    });
    if (!res.ok) return denied();
    const tokens = (await res.json()) as { id_token?: string };
    if (!tokens.id_token) return denied();
    claims = await verifyGoogle(tokens.id_token, c.env.GOOGLE_CLIENT_ID!, record.nonce);
  } catch {
    return denied();
  }
  const { email, sub } = claims;
  if (!allowed(c.env, email)) return denied();
  const token = random();
  const session = await digest(token);
  const old = getCookie(c, cookie);
  const results = await db.batch([
    db.prepare('INSERT OR IGNORE INTO invitations(email) VALUES(?)').bind(email),
    db
      .prepare(
        'INSERT OR IGNORE INTO users SELECT ?,?,email,? FROM invitations WHERE email=? AND revoked_at IS NULL',
      )
      .bind(crypto.randomUUID(), sub, now(), email),
    db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await digest(old ?? '')),
    db
      .prepare(
        `INSERT INTO sessions SELECT ?,u.id,? FROM users u JOIN invitations i ON i.email=u.email
 WHERE u.email=? AND u.google_sub=? AND i.revoked_at IS NULL`,
      )
      .bind(session, now() + expire, email, sub),
    db
      .prepare(
        'UPDATE invitations SET accepted_at=COALESCE(accepted_at,?) WHERE email=? AND revoked_at IS NULL',
      )
      .bind(now(), email),
  ]);
  if (!results[3]?.meta.changes) return denied();
  setCookie(c, cookie, token, { ...options, maxAge: expire });
  return c.redirect('/app/discover');
});
auth.post('/logout', async (c) => {
  if (
    !configured(c) ||
    c.req.header('Origin') !== c.env.APP_ORIGIN ||
    c.req.header('X-Jobs-CSRF') !== 'logout'
  )
    return failure(c, 403, 'FORBIDDEN');
  const token = getCookie(c, cookie);
  if (token)
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash=?')
      .bind(await digest(token))
      .run();
  setCookie(c, cookie, '', { ...options, maxAge: 0 });
  return c.body(null, 204);
});
export async function me(c: RequestContext) {
  c.header('Cache-Control', 'private, no-store');
  if (local(c)) return c.json(sessionSchema.parse({ mode: 'local' }));
  const user = await identity(c);
  if (!user) return failure(c, 401, 'UNAUTHENTICATED');
  return c.json(sessionSchema.parse({ mode: 'cloud', user }));
}
