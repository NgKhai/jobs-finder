import { randomBytes, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { readFileSync, existsSync, mkdirSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
import { z } from 'zod';
import { protect } from './vault.ts';

const clientFile = 'data/gmail-client.dpapi',
  credentialFile = 'data/gmail.dpapi';
const client = z.object({
  client_id: z.string().regex(/^[\w-]+\.apps\.googleusercontent\.com$/),
  client_secret: z.string().min(10),
});
const scope = 'https://www.googleapis.com/auth/gmail.readonly';
const digest = (s: string) => createHash('sha256').update(s).digest('base64url');
const rand = () => randomBytes(32).toString('base64url');
function save(path: string, value: unknown) {
  mkdirSync('data', { recursive: true });
  const tmp = path + '.tmp';
  writeFileSync(tmp, protect(JSON.stringify(value)));
  renameSync(tmp, path);
}
function load(path: string) {
  return JSON.parse(protect(readFileSync(path, 'utf8'), true));
}
export function gmailStatus() {
  return { configured: existsSync(clientFile), connected: existsSync(credentialFile) };
}
export function disconnect() {
  if (existsSync(credentialFile)) unlinkSync(credentialFile);
}
async function token(grant: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ ...client.parse(load(clientFile)), ...grant }),
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (!res.ok) throw Error('Reconnect Gmail');
  const data = z
    .object({ access_token: z.string().min(1), refresh_token: z.string().optional(), scope: z.string() })
    .parse(await res.json());
  if (data.scope !== scope) throw Error('Unexpected Gmail scope');
  return data;
}
export async function api(
  access: string,
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(25000);
  const r = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/' + path + '?' + new URLSearchParams(params),
    {
      headers: { Authorization: 'Bearer ' + access },
      redirect: 'error',
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    },
  );
  if (!r.ok) throw Error('Gmail HTTP ' + r.status);
  return r.json() as Promise<unknown>;
}
export async function session() {
  const saved = z.object({ account: z.string(), refresh: z.string() }).parse(load(credentialFile));
  const t = await token({ grant_type: 'refresh_token', refresh_token: saved.refresh });
  return {
    account: saved.account,
    request: (path: string, q: Record<string, string>, signal: AbortSignal) =>
      api(t.access_token, path, q, signal),
  };
}
export async function authorize(open: (url: string) => void = launch) {
  const { client_id } = client.parse(load(clientFile));
  const state = rand(),
    verifier = rand();
  await new Promise<void>((resolve, reject) => {
    let pending = false;
    const server = createServer(async (req, res) => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      if (
        req.method !== 'GET' ||
        u.pathname !== '/callback' ||
        req.headers.host !== new URL(redirect).host ||
        u.searchParams.get('state') !== state ||
        pending
      ) {
        res.writeHead(400).end('Invalid request');
        return;
      }
      pending = true;
      try {
        const code = u.searchParams.get('code');
        if (!code) throw Error('Cancelled');
        const t = await token({
          grant_type: 'authorization_code',
          redirect_uri: redirect,
          code,
          code_verifier: verifier,
        });
        if (!t.refresh_token) throw Error('No refresh token');
        const p = z
          .object({ emailAddress: z.string() })
          .parse(await api(t.access_token, 'profile', { fields: 'emailAddress' }));
        save(credentialFile, {
          account: digest(p.emailAddress.toLowerCase()),
          refresh: t.refresh_token,
        });
        res.end('Jobs Finder • Đã kết nối Gmail chỉ đọc. Bạn có thể đóng tab này.');
        resolve();
      } catch {
        res.writeHead(400).end('Gmail connection failed. Retry in Jobs Finder.');
        reject(Error('Gmail connection failed'));
      } finally {
        close();
      }
    });
    let redirect = '';
    function close() {
      clearTimeout(timer);
      server.close();
    }
    const timer = setTimeout(() => {
      close();
      reject(Error('Gmail connection timed out'));
    }, 600000);
    server.on('error', () => {
      close();
      reject(Error('Loopback unavailable'));
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') return;
      redirect = 'http://127.0.0.1:' + address.port + '/callback';
      const params = new URLSearchParams({
        client_id,
        redirect_uri: redirect,
        response_type: 'code',
        scope,
        access_type: 'offline',
        prompt: 'consent select_account',
        state,
        code_challenge: digest(verifier),
        code_challenge_method: 'S256',
      });
      open('https://accounts.google.com/o/oauth2/v2/auth?' + params);
    });
  });
}
function launch(url: string) {
  execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true }, () => {});
}
if (import.meta.main) {
  try {
    const action = process.argv[2];
    if (action === 'import' && process.argv[3]) {
      const c = client.parse(JSON.parse(readFileSync(process.argv[3], 'utf8')).installed);
      if (gmailStatus().connected) throw Error('Disconnect first');
      save(clientFile, c);
    } else if (action === 'connect') await authorize();
    else if (action === 'disconnect') disconnect();
    else if (action !== 'status') throw Error('Unknown action');
    console.log(gmailStatus());
  } catch {
    console.error('Gmail failed. Check Desktop client, Windows account and consent.');
    process.exitCode = 1;
  }
}
