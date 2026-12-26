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
  action: z.enum(['status', 'start', 'deep', 'login', 'pause', 'resume', 'stop', 'quit', 'check']),
});
let control: Control | undefined;
let login: BrowserContext | undefined;
let quitting = false;
let current = initial();
let requestId = 0;
function checks() {
  let total = 0,
    codex = false;
  try {
    total = settings().config.groups.length;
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
  return { total, codex, edge, profile };
}
function history() {
  if (!existsSync('data/agent.sqlite')) return [];
  const db = new DatabaseSync('data/agent.sqlite', { readOnly: true });
  try {
    return db
      .prepare('SELECT started,status,summary FROM runs ORDER BY started DESC LIMIT 5')
      .all()
      .map((r) => ({
        started: Number(r.started),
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
async function run(action: string) {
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
      await scan(c, action === 'deep', progress);
    }
  } catch {
    current = {
      ...current,
      phase: 'Partial failure',
      issue: 'Check configuration, Edge and database lock',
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
  if (!control) {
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
