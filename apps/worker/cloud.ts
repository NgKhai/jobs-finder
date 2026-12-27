import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { kinds, finish, quota } from '../../packages/contracts/src/cloud.ts';
import {
  connect,
  flush,
  materialize,
  configuration,
  writeCursor,
  effectiveProfile,
  recordQuota,
  type Config,
} from './sync.ts';
import { settings } from './agent.ts';
import { readQuota } from './usage.ts';
import type { Progress } from './protocol.ts';

const origin = 'https://jobs-finder-production.nguyenkhai147000.workers.dev';
const file = 'data/device.dpapi';
const login = z.object({ id: z.uuid(), token: z.string(), account: z.string() });
type Login = z.infer<typeof login>;
const job = z.object({
  id: z.string().regex(/^[a-f0-9-]{32,36}$/),
  lease: z.uuid(),
  kind: kinds,
  target: z.string(),
  detail: z.object({ title: z.string(), body: z.string(), supplement: z.string() }).nullable(),
});
export type Job = z.infer<typeof job>;
export type Result = Omit<z.infer<typeof finish>, 'lease' | 'generation'>;
const response = z.object({
  primary: z.boolean(),
  generation: z.int(),
  until: z.int().optional(),
  version: z.int().optional(),
  bootstrap: z.boolean().optional(),
  command: job.optional(),
});
// Windows DPAPI CurrentUser. Never pass the secret as a command argument.
export function protect(value: string, decrypt = false) {
  const script =
    'Add-Type -AssemblyName System.Security; $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::' +
    (decrypt ? 'Unprotect' : 'Protect') +
    '($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))';
  const data = execFileSync(
    join(process.env.SystemRoot!, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      input: decrypt ? value : Buffer.from(value).toString('base64'),
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  ).trim();
  if (!data) throw Error('Credential unavailable');
  return decrypt ? Buffer.from(data, 'base64').toString() : data;
}
function withStore<T>(fn: (db: ReturnType<typeof connect>) => T) {
  const db = connect();
  try {
    return fn(db);
  } finally {
    db.close();
  }
}
export class Cloud {
  auth: Login | undefined;
  pairing: { code: string; secret: string; expires: number } | undefined;
  candidate: Login | undefined;
  config: Config | undefined;
  until = 0;
  leaseTimer: NodeJS.Timeout | undefined;
  status = 'Local only';
  timer: NodeJS.Timeout | undefined;
  active = false;
  syncing = false;
  backoff = 0;
  quotaAt = 0;
  used = 0;
  lease = '';
  queued = 0;
  recheck = true;
  current: () => { state: Progress; busy: boolean };
  start: (cmd: Job) => Promise<Result>;
  notify: () => void;
  stop: () => void;
  constructor(current: Cloud['current'], start: Cloud['start'], notify: () => void, stop: () => void) {
    this.current = current;
    this.start = start;
    this.notify = notify;
    this.stop = stop;
    if (existsSync(file)) {
      try {
        this.auth = login.parse(JSON.parse(protect(readFileSync(file, 'utf8'), true)));
        this.status = 'Connecting';
        this.schedule(10);
      } catch {
        this.status = 'Credential unavailable';
      }
    }
  }
  view() {
    return {
      status: this.status,
      account: this.auth?.account ?? this.candidate?.account ?? '',
      code: this.pairing?.code ?? '',
      confirm: !!this.candidate,
      linked: !!this.auth,
      queued: this.queued,
      syncing: this.syncing,
    };
  }
  schedule(ms = 30000) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.tick(), ms);
  }
  request = async (path: string, data?: unknown): Promise<unknown> => {
    const result = await fetch(origin + '/api/v1/agent/' + path, {
      method: data === undefined ? 'GET' : 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {
        'Content-Type': 'application/json',
        ...(this.auth ? { Authorization: 'Bearer ' + this.auth.token } : {}),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    if (!result.ok) {
      if (result.status === 401 || result.status === 403) {
        this.until = 0;
        this.config = undefined;
        this.stop();
        this.status = result.status === 401 ? 'Revoked' : 'Standby';
      }
      throw Error('Cloud ' + result.status);
    }
    return result.json();
  };
  async action(name: string) {
    if (name === 'disconnect') {
      if (this.current().busy || this.syncing || this.active || this.lease) return;
      clearTimeout(this.timer);
      clearTimeout(this.leaseTimer);
      this.recheck = true;
      this.queued = 0;
      this.used = 0;
      this.quotaAt = 0;
      this.auth = undefined;
      this.pairing = undefined;
      this.candidate = undefined;
      this.config = undefined;
      this.until = 0;
      this.status = 'Local only';
      if (existsSync(file)) unlinkSync(file);
    } else if (name === 'pair' && !this.auth) {
      this.pairing = z
        .object({ code: z.string(), secret: z.string(), expires: z.number() })
        .parse(await this.request('pairings', { name: hostname() }));
      this.status = 'Approve on Devices';
      this.schedule(2500);
    } else if (name === 'confirm' && this.candidate) {
      mkdirSync('data', { recursive: true });
      writeFileSync(file, protect(JSON.stringify(this.candidate)));
      this.auth = this.candidate;
      this.candidate = undefined;
      this.status = 'Connecting';
      this.schedule(10);
    } else if (name === 'sync' && this.auth) {
      this.recheck = true;
      this.schedule(10);
    }
    this.notify();
  }
  get hold() {
    return this.used >= (this.config?.threshold ?? 101);
  }
  options() {
    if (!this.auth) {
      if (existsSync(file)) throw Error('Locked');
      return {};
    }
    if (!this.config || Date.now() >= this.until) throw Error('Primary permission required');
    return {
      sources: this.config.sources.map((s) => s.url),
      profile: effectiveProfile(this.config),
      holdAI: this.hold,
      sync: { id: this.auth.id, config: this.config },
    };
  }
  async execute(cmd: Job, id: string, generation: number) {
    const auxiliary = cmd.kind === 'PAUSE_WORKER' || cmd.kind === 'RESUME_WORKER';
    if (!auxiliary) this.lease = cmd.lease;
    try {
      const old = withStore((db) =>
        db.prepare('SELECT result FROM processed_commands WHERE device=? AND id=?').get(id, cmd.id),
      );
      let result: Result;
      if (old) result = JSON.parse(String(old.result));
      else {
        // A crash after starting work must not launch a second scan on lease redelivery.
        const save = (r: Result) =>
          withStore((db) =>
            db
              .prepare('INSERT OR REPLACE INTO processed_commands VALUES (?,?,?)')
              .run(id, cmd.id, JSON.stringify(r)),
          );
        save({ status: 'failed', message: 'Interrupted' });
        result = await this.start(cmd).catch(() => ({
          status: 'failed' as const,
          message: 'Agent unavailable',
        }));
        save(result);
      }
      await this.request('commands/' + cmd.id + '/result', { ...result, generation, lease: cmd.lease });
    } finally {
      if (!auxiliary) this.lease = '';
      this.schedule(500);
    }
  }
  async sync(id: string, c: Config) {
    if (this.syncing) return;
    this.syncing = true;
    const db = connect();
    try {
      if (this.recheck) {
        materialize(db, id, c);
        this.recheck = false;
      }
      this.queued = Number(
        db
          .prepare(
            'SELECT count(*) n FROM sync_outbox WHERE device=? AND generation=? AND version=? AND acked=0',
          )
          .get(id, c.generation, c.version)?.n,
      );
      this.notify();
      if (this.queued)
        await flush(db, id, c, async (path, data) => {
          if (this.auth?.id !== id || this.config !== c || Date.now() >= this.until)
            throw Error('Stale sync');
          return this.request(path, data);
        });
      this.queued = 0;
    } finally {
      db.close();
      this.syncing = false;
      this.notify();
    }
  }
  async tick() {
    if (this.active) return;
    this.active = true;
    try {
      if (this.pairing) {
        const pair = this.pairing;
        if (pair.expires <= Date.now()) {
          this.pairing = undefined;
          this.status = 'Pairing expired';
          return;
        }
        const reply = await this.request('pairings/exchange', { secret: pair.secret });
        if (this.pairing !== pair || !login.safeParse(reply).success) return;
        this.candidate = login.parse(reply);
        this.pairing = undefined;
        this.status = 'Confirm account';
        return;
      }
      const auth = this.auth;
      if (!auth) return;
      const { busy, state } = this.current();
      const alert = this.hold
        ? 'Codex quota threshold'
        : state.phase === 'Needs login'
          ? 'Facebook session expired'
          : state.issue || undefined;
      const poll = response.parse(
        await this.request('poll', {
          phase: state.phase,
          seen: state.seen,
          pending: state.pending,
          group: state.group,
          busy: busy || !!this.lease,
          version: this.config?.version ?? 0,
          generation: this.config?.generation ?? 0,
          lease: this.lease || undefined,
          alert,
        }),
      );
      if (auth !== this.auth) return;
      this.backoff = 0;
      if (!poll.primary) {
        clearTimeout(this.leaseTimer);
        this.config = undefined;
        this.until = 0;
        this.status = 'Standby';
        this.stop();
        return;
      }
      if (poll.bootstrap) {
        const { config, profile } = settings();
        await this.request('bootstrap', { groups: config.groups, profile, generation: poll.generation });
      }
      if (
        !this.config ||
        this.config.version !== poll.version ||
        this.config.generation !== poll.generation
      ) {
        const config = configuration.parse(await this.request('config'));
        if (auth !== this.auth) return;
        this.config = config;
        withStore((db) => writeCursor(db, auth.id, this.config!));
        this.recheck = true;
      }
      clearTimeout(this.leaseTimer);
      this.leaseTimer = setTimeout(() => {
        if (this.auth === auth) {
          this.until = 0;
          this.stop();
        }
      }, 120000);
      this.until = Math.min(poll.until ?? 0, Date.now() + 120000);
      this.status = 'Primary online';
      if (poll.command)
        void this.execute(poll.command, auth.id, poll.generation).catch(() => {
          this.status = 'Result pending';
        });
      if (Date.now() - this.quotaAt > 300000 && !busy) {
        this.quotaAt = Date.now();
        void readQuota()
          .then((raw) => {
            const value = quota.parse(raw);
            if (this.auth !== auth || !this.config) return;
            this.used = Math.max(value.primary.usedPercent, value.secondary.usedPercent);
            withStore((db) => recordQuota(db, auth.id, this.config!, value));
          })
          .catch(() => {
            this.quotaAt = 0;
          });
      }
      if (!busy && !poll.command && !this.syncing)
        void this.sync(auth.id, this.config).catch(() => {
          this.status = 'Sync pending';
          this.notify();
        });
    } catch {
      if (this.until && Date.now() >= this.until) this.stop();
      if (!['Revoked', 'Standby'].includes(this.status)) this.status = 'Offline · retrying';
      this.backoff = Math.min(5, this.backoff + 1);
    } finally {
      this.active = false;
      if (this.pairing) this.schedule(3000);
      else if (this.auth && this.status !== 'Revoked')
        this.schedule(
          this.backoff ? Math.min(120000, 5000 * 2 ** this.backoff) + Math.random() * 2000 : 30000,
        );
      this.notify();
    }
  }
}
