import { mailSettings } from './alerts.ts';
import { gmailStatus, authorize, disconnect } from './gmail.ts';
import { boards } from './boards.ts';
import { Cloud, type Job, type Result } from './cloud.ts';
import { connect, effectiveProfile } from './sync.ts';
import { model, deepAnalysis } from './codex.ts';
import { checkLogin } from './collector.ts';
import { initial, type Progress, type Status } from './protocol.ts';
import { createInterface } from 'node:readline';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { chromium, type BrowserContext } from 'playwright-core';
import { z } from 'zod';
import { Control, scan, settings } from './agent.ts';

const command = z.strictObject({
  version: z.literal(1),
  requestId: z.number().int().nonnegative(),
  action: z.enum([
    'gmail-connect',
    'gmail-disconnect',
    'pair',
    'confirm',
    'disconnect',
    'sync',
    'status',
    'start',
    'deep',
    'login',
    'pause',
    'resume',
    'stop',
    'quit',
    'check',
  ]),
});
let control: Control | undefined;
let login: BrowserContext | undefined;
let quitting = false;
let current = initial();
let requestId = 0;
let connecting = false,
  gmailError = '';
function checks() {
  const providers = mailSettings()?.providers ?? [];
  const gmail = {
    ...gmailStatus(),
    providers,
    count: providers.length,
    connecting,
    error: gmailError,
  };
  let boardCount = 0,
    total = 0,
    codex = false;
  try {
    const active = boards();
    boardCount = active.length;
    total =
      settings().config.groups.length +
      boardCount +
      gmail.count -
      Number(providers.includes('topcv') && active.some((b) => b.provider === 'topcv'));
  } catch {
    total = 0;
  }
  try {
    execFileSync('codex', ['login', 'status'], { stdio: 'ignore', windowsHide: true, timeout: 10000 });
    codex = true;
  } catch {
    codex = false;
  }
  const edge = [
    process.env['ProgramFiles(x86)'],
    process.env.ProgramFiles,
    process.env.LOCALAPPDATA,
  ].some((p) => p && existsSync(p + '/Microsoft/Edge/Application/msedge.exe'));
  const profile = existsSync('data/edge/Default');
  return { gmail, boardCount, total, codex, edge, profile };
}
function history() {
  if (!existsSync('data/agent.sqlite')) return [];
  const db = new DatabaseSync('data/agent.sqlite', { readOnly: true });
  try {
    return db
      .prepare('SELECT id,started,status,summary FROM runs ORDER BY started DESC LIMIT 5')
      .all()
      .map((r) => ({
        started: Number(r.started),
        sources: db
          .prepare('SELECT source,record FROM run_sources WHERE run_id=? ORDER BY rowid')
          .all(r.id!)
          .map((x) => ({ ...JSON.parse(String(x.record)), source: String(x.source) })),
        status: String(r.status),
        fresh: JSON.parse(String(r.summary))?.fresh ?? 0,
      }));
  } catch {
    return [];
  } finally {
    db.close();
  }
}
let ready = checks();
let recent = history();
function emit(finished = false) {
  process.stdout.write(
    JSON.stringify({
      version: 1,
      cloud: cloud.view(),
      requestId,
      ...current,
      phase: control?.paused ? 'Paused' : current.phase,
      ready,
      recent,
      busy: !!control,
      finished,
    } satisfies Status) + '\n',
  );
}
function progress(s: Progress) {
  current = { ...s };
  emit();
}
async function run(action: string, job?: Job) {
  const c = new Control();
  control = c;
  try {
    if (action === 'login') {
      progress({ ...initial(), phase: 'Waiting for login' });
      login = await chromium.launchPersistentContext('data/edge', {
        channel: 'msedge',
        headless: false,
      });
      if (c.abort.signal.aborted) {
        await login.close();
        return;
      }
      const closed = login.waitForEvent('close', { timeout: 0 });
      await (login.pages()[0] ?? (await login.newPage())).goto('https://www.facebook.com/', {
        waitUntil: 'domcontentloaded',
      });
      await closed;
      current = initial();
      ready = checks();
    } else {
      const options = cloud.options();
      if (job?.kind === 'SCAN_SOURCE') {
        const source = cloud.config?.sources.find((x) => x.id === job.target);
        if (!source) throw Error('Source disabled');
        options.sources = [source.url];
      }
      const pendingOnly = job?.kind === 'ANALYZE_PENDING';
      if (options.sources?.length === 0 && !pendingOnly && !boards().length && !mailSettings())
        throw Error('No sources');
      await scan(c, action === 'deep', progress, {
        ...options,
        facebookOnly: job?.kind === 'SCAN_SOURCE',
        pendingOnly,
        remote: !!job,
      });
      cloud.recheck = true;
      if (cloud.auth) cloud.schedule(500);
    }
  } catch {
    current = {
      ...current,
      phase: 'Partial failure',
      issue: cloud.auth
        ? 'Check primary permission, sources and Edge'
        : 'Check configuration, Edge and database lock',
    };
  } finally {
    await login?.close().catch(() => {});
    login = undefined;
    if (c.abort.signal.aborted) current.phase = 'Cancelled';
    control = undefined;
    recent = history();
    emit(true);
    if (current.phase === 'Completed') {
      current.phase = 'Idle';
      emit();
    }
    if (quitting) process.exit(0);
  }
}
function stop() {
  control?.stop();
  void login?.close().catch(() => {});
}
function quit() {
  quitting = true;
  stop();
  if (!control) process.exit(0);
}

async function remote(job: Job): Promise<Result> {
  const kind = job.kind;
  if (kind === 'PAUSE_WORKER' || kind === 'RESUME_WORKER') {
    if (!control || login) return { status: 'failed', message: 'No active scan' };
    control.set(kind === 'PAUSE_WORKER');
    emit();
    return { status: 'succeeded' };
  }
  if (control || quitting) return { status: 'failed', message: 'Busy' };
  if (kind === 'CHECK_SESSION' || job.detail) {
    const c = new Control();
    control = c;
    progress({ ...initial(), phase: job.detail ? 'Analyzing' : 'Checking session' });
    try {
      if (job.detail) {
        if (!cloud.config || cloud.hold) return { status: 'failed', message: 'Check quota' };
        const analysis = await deepAnalysis(
          job.detail,
          effectiveProfile(cloud.config),
          (usage) => {
            const db = connect();
            try {
              db.prepare('INSERT INTO ai_usage VALUES (NULL,?,?,?,?)').run(
                Date.now(),
                model,
                1,
                usage ? JSON.stringify(usage) : null,
              );
            } finally {
              db.close();
            }
          },
          c.abort.signal,
        );
        cloud.recheck = true;
        return { status: 'succeeded', analysis };
      }
      ready = checks();
      if (!ready.profile || !ready.edge) throw Error('Profile');
      login = await chromium.launchPersistentContext('data/edge', { channel: 'msedge', headless: true });
      const page = login.pages()[0] ?? (await login.newPage());
      await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded' });
      await checkLogin(page);
      return {
        status: 'succeeded',
        message: ready.codex ? 'Facebook and Codex ready' : 'Check Codex login',
      };
    } catch {
      return {
        status: c.abort.signal.aborted ? 'cancelled' : 'failed',
        message: job.detail ? 'Check Codex' : 'Check Facebook login',
      };
    } finally {
      await login?.close().catch(() => {});
      login = undefined;
      control = undefined;
      current = initial();
      emit();
      if (quitting) process.exit(0);
    }
  }
  await run('start', job);
  return {
    status:
      current.phase === 'Idle' ? 'succeeded' : current.phase === 'Cancelled' ? 'cancelled' : 'failed',
    message: current.issue || current.phase,
  };
}
const cloud = new Cloud(() => ({ state: current, busy: !!control }), remote, emit, stop);
const input = createInterface({ input: process.stdin });
input.on('close', quit);
input.on('line', (line) => {
  if (quitting) return;
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    return;
  }
  const result = command.safeParse(data);
  if (!result.success) return;
  const { action } = result.data;
  requestId = result.data.requestId;
  if (action === 'quit') return quit();
  if (!control && !connecting && action === 'gmail-connect') {
    connecting = true;
    gmailError = '';
    ready = checks();
    emit();
    void authorize()
      .catch(() => {
        gmailError = 'Could not connect. Check client and Google consent.';
      })
      .finally(() => {
        connecting = false;
        ready = checks();
        emit();
      });
    return;
  }
  if (!control && !connecting && action === 'gmail-disconnect') {
    disconnect();
    gmailError = '';
    ready = checks();
    emit();
    return;
  }
  if (!control) {
    if (['pair', 'confirm', 'sync', 'disconnect'].includes(action)) {
      void cloud.action(action).catch(() => {
        cloud.status = 'Connection failed';
        emit();
      });
      return;
    }
    if (action === 'check') {
      ready = checks();
      recent = history();
    }
    if (action === 'start' || action === 'deep' || action === 'login') {
      void run(action);
      return;
    }
  } else if (action === 'stop') {
    stop();
    current.phase = 'Stopping';
  } else if (!login && action === 'pause' && ['Collecting', 'Draining'].includes(current.phase)) {
    control.set(true);
  } else if (action === 'resume') {
    control.set(false);
  }
  emit();
});
emit();
