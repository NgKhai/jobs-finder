import { mailSettings, enableMail, scanMail } from './alerts.ts';
import { boards, configure, collectBoard } from './boards.ts';
import { boardOrigins } from '../../packages/contracts/src/cloud.ts';
import { chromium, type Page, type BrowserContext } from 'playwright-core';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { z } from 'zod';
import { Store } from './store.ts';
import { classify } from './codex.ts';
import { initial, type Progress } from './protocol.ts';
import {
  checkLogin,
  LoginRequired,
  parseConfig,
  message,
  readVisiblePosts,
  identifyPost,
} from './collector.ts';

function readFileSyncSafe() {
  try {
    return readFileSync('groups.json', 'utf8');
  } catch {
    return '{"groups":[],"intervalMinutes":30,"scrolls":300,"postsPerGroup":100}';
  }
}
export function settings() {
  const config = parseConfig(JSON.parse(readFileSyncSafe()));
  if (!config.groups.length && !boards().length && !mailSettings()) throw Error('Missing groups');
  const profile = z
    .object({
      years: z.number(),
      summary: z.string(),
      skills: z.array(z.string()),
      targets: z.array(z.string()),
      avoid: z.array(z.string()),
    })
    .parse(JSON.parse(readFileSync('data/profile.json', 'utf8')));
  return { config, profile };
}
export function policy(last: number, deep: boolean, now = Date.now()) {
  const hours = (now - last) / 3600000;
  const wide = deep || !last || hours >= 72;
  return { wide, limit: wide || hours >= 24 ? 100 : 50, minutes: wide ? 10 : 5 };
}
export class Control {
  abort = new AbortController();
  paused = false;
  resume?: () => void;
  set(value: boolean) {
    this.paused = value;
    if (!value) this.resume?.();
  }
  stop() {
    this.abort.abort();
    this.set(false);
  }
  async gate() {
    while (this.paused)
      await new Promise<void>((resolve) => {
        this.resume = resolve;
      });
    this.abort.signal.throwIfAborted();
  }
}

export class Queue {
  active = new Set<string>();
  jobs = new Set<Promise<void>>();
  blocked = false;
  db: Store;
  state: Progress;
  control: Control;
  notify: () => void;
  infer: typeof classify;
  constructor(db: Store, state: Progress, control: Control, notify: () => void, infer = classify) {
    this.db = db;
    this.state = state;
    this.control = control;
    this.notify = notify;
    this.infer = infer;
  }
  pump(drain = false) {
    const { db, state, control } = this;
    if (this.blocked || control.paused || control.abort.signal.aborted) return;
    const tasks = db.tasks().filter((t) => !this.active.has(t.key));
    while (this.jobs.size < 3 && tasks.length >= (drain ? 1 : 20)) {
      const batch = tasks.splice(0, 20);
      batch.forEach((t) => this.active.add(t.key));
      state.active = this.active.size;
      const job = this.infer(
        batch.map((t) => t.text),
        db.profile,
        (u) => {
          db.recordBatch(batch);
          db.usage(state.runId, batch.length, u);
          state.calls++;
          state.tokens += (u?.input_tokens ?? 0) + (u?.output_tokens ?? 0);
        },
        control.abort.signal,
      )
        .then((results) => {
          db.transaction(() =>
            batch.forEach(({ key }, i) => {
              const result = results[i];
              if (!result) {
                db.db
                  .prepare('UPDATE pending_analysis SET attempts=attempts+1 WHERE cache_key=?')
                  .run(key);
                return;
              }
              db.complete(key, result);
              state.analyzed++;
              state.roles += result.roles.length;
              state.matches += result.roles.filter((r) => r.fit !== 'low').length;
            }),
          );
        })
        .catch(() => {
          this.blocked = true;
          if (!control.abort.signal.aborted) state.issue = 'Codex unavailable · check login or quota';
        })
        .finally(() => {
          batch.forEach((t) => this.active.delete(t.key));
          this.jobs.delete(job);
          state.active = this.active.size;
          this.notify();
        });
      this.jobs.add(job);
    }
  }
  async drain() {
    do {
      await this.control.gate();
      this.pump(true);
      if (!this.jobs.size) break;
      await Promise.race(this.jobs);
    } while (!this.blocked);
    await Promise.all(this.jobs);
  }
}
export async function collect(
  page: Page,
  source: string,
  scrolls: number,
  cap: number,
  deep: boolean,
  q: Queue,
) {
  const { db, state, control } = q;
  const last = Number(
    db.db.prepare('SELECT last_success FROM source_checkpoints WHERE source=?').get(source)
      ?.last_success ?? 0,
  );
  const { wide, limit, minutes } = policy(last, deep);
  const end = Date.now() + minutes * 60000;
  // A cold Facebook navigation can render a feed while deferred resources still load.
  const response = await page.goto(source + '?sorting_setting=CHRONOLOGICAL', {
    waitUntil: 'commit',
    timeout: 45000,
  });
  if (response && !response.ok()) {
    await checkLogin(page);
    return 'HTTP ' + response.status();
  }
  await page
    .locator(message + ', input[type=password]')
    .first()
    .waitFor({ state: 'attached', timeout: 25000 })
    .catch(() => {});
  await checkLogin(page);
  if (!(await page.locator(message).count())) return 'No feed';
  let consecutive = 0,
    stalled = 0,
    added = 0;
  const seen = new Set<string>();
  for (let i = 0; i <= scrolls; i++) {
    await control.gate();
    await checkLogin(page);
    if (Date.now() >= end) return seen.size ? 'Time budget' : 'Timeout';
    const before = await page.evaluate(() => window.scrollY);
    const start = seen.size;
    const rows = await readVisiblePosts(page, seen, (id, text) => db.known(id, text));
    for (const row of rows) {
      await control.gate();
      const ref = row.hrefs.map(identifyPost).find(Boolean);
      if (!ref || seen.has(ref.id) || (!row.text && !row.known)) continue;
      seen.add(ref.id);
      const kind = db.transaction(() => {
        const k = row.known ? 'known' : db.put({ ...ref, group: source, text: row.text! });
        db.db
          .prepare(
            `INSERT INTO source_checkpoints(source,run_id,last_post) VALUES (?,?,?) ON CONFLICT(source) DO UPDATE SET run_id=excluded.run_id,last_post=excluded.last_post`,
          )
          .run(source, state.runId, ref.id);
        if (k !== 'known')
          db.db.prepare('INSERT OR IGNORE INTO run_posts VALUES(?,?)').run(state.runId, ref.id);
        return k;
      });
      state.seen++;
      state[kind]++;
      if (kind === 'known') consecutive++;
      else {
        added++;
        consecutive = 0;
      }
      q.pump();
      q.notify();
      if (!wide && consecutive >= 20) return '20 known';
      if ((cap && seen.size >= cap) || (wide ? seen.size : added) >= limit) return 'Limit';
    }
    stalled = seen.size === start ? stalled + 1 : 0;
    if (stalled >= 5) return seen.size ? 'Feed stalled' : 'No permalink';
    if (i < scrolls) {
      await page.evaluate(
        (y) => window.scrollTo(0, Math.max(y, window.scrollY) + window.innerHeight * 0.85),
        before,
      );
      await page.waitForTimeout(650);
    }
  }
  return seen.size ? 'Scroll limit' : 'No permalink';
}
export const needsFallback = (reason: string) => /^HTTP (403|challenge|429)\b/.test(reason);
const failed = (reason: string) => /^(No |HTTP |Timeout|Read error)/.test(reason);
export async function readSource(
  page: Page,
  group: string,
  scrolls: number,
  cap: number,
  deep: boolean,
  q: Queue,
) {
  const before = q.state.seen;
  let reason = 'Read error';
  for (let attempt = 0; attempt < 2; attempt++) {
    await q.control.gate();
    try {
      reason = await collect(page, group, scrolls, cap, deep, q);
    } catch (error) {
      if (error instanceof LoginRequired || q.control.abort.signal.aborted) throw error;
      if (error instanceof Error && error.message.includes('ERR_HTTP_RESPONSE_CODE_FAILURE'))
        return 'HTTP refusal';
      reason =
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.message.includes('ERR_TIMED_OUT'))
          ? 'Timeout'
          : 'Read error';
    }
    if (!failed(reason) || reason.startsWith('HTTP 4') || q.state.seen !== before || page.isClosed())
      break;
    if (attempt === 0) await page.waitForTimeout(1500);
  }
  return reason;
}
export async function scan(
  control: Control,
  deep: boolean,
  send: (s: Progress) => void,
  options: {
    group?: number;
    emailOnly?: boolean;
    boardsOnly?: boolean;
    facebookOnly?: boolean;
    limit?: number;
    sources?: string[];
    profile?: import('./codex.ts').Profile;
    pendingOnly?: boolean;
    holdAI?: boolean;
    remote?: boolean;
    sync?: { id: string; config: import('./sync.ts').Config };
  } = {},
) {
  const state = { ...initial(), runId: randomUUID(), phase: 'Preparing' };
  send(state);
  const configured =
    options.sources && options.profile
      ? {
          config: parseConfig({ ...JSON.parse(readFileSyncSafe()), groups: options.sources }),
          profile: options.profile,
        }
      : settings();
  const config = configured.config;
  const profile = options.profile ?? configured.profile;
  if (options.group !== undefined) {
    const source = config.groups[options.group - 1];
    if (!source) throw Error('Group index out of range');
    config.groups = [source];
  }
  if (options.limit) config.postsPerGroup = Math.min(options.limit, config.postsPerGroup || 100);
  const active = boards();
  const mail = mailSettings();
  const useMail =
    mail && !options.group && !options.facebookOnly && !options.boardsOnly ? mail : undefined;
  const selected = options.group || options.facebookOnly || options.emailOnly ? [] : active;
  if (options.emailOnly) {
    if (!useMail) throw Error('Connect Gmail and enable email.json');
    config.groups = [];
  }
  if (options.boardsOnly) {
    if (!selected.length) throw Error('No enabled boards in boards.json');
    config.groups = [];
  }
  const standby = useMail?.providers.includes('topcv') && selected.some((s) => s.provider === 'topcv');
  const regular = useMail?.providers.filter((p) => !standby || p !== 'topcv') ?? [];
  state.total = config.groups.length + selected.length + regular.length;
  mkdirSync('data', { recursive: true });
  const db = new Store('data/agent.sqlite', profile);
  const notify = () => {
    state.pending = db.pending();
    send({ ...state });
  };
  const q = new Queue(db, state, control, notify);
  if (options.holdAI) {
    q.blocked = true;
    state.issue = 'Quota threshold reached';
  }
  let context: BrowserContext | undefined;
  try {
    configure(db, active);
    enableMail(db, mail);
    db.seed('data');
    db.db
      .prepare("INSERT INTO runs(id,started,status) VALUES (?,?,'Running')")
      .run(state.runId, Date.now());
    notify();
    await control.gate();
    if (!options.pendingOnly) {
      state.phase = 'Collecting';
      if (useMail && regular.length)
        await scanMail({ ...useMail, providers: regular }, db, state, control, notify);
      for (const source of selected) {
        await control.gate();
        state.group++;
        notify();
        const before = { ...state },
          url = boardOrigins[source.provider];
        let reason;
        try {
          reason = await collectBoard(
            { ...source, limit: Math.min(options.limit ?? 10, source.limit) },
            db,
            state,
            control,
            notify,
            deep,
          );
        } catch (e) {
          await control.gate();
          reason = e instanceof Error && e.message.startsWith('HTTP ') ? e.message : 'Read error';
        }
        const fallback = standby && source.provider === 'topcv' && needsFallback(reason);
        if (fallback) reason += ' → Gmail';
        state.reasons.push(source.provider + ' · ' + reason);
        db.db.prepare('INSERT OR REPLACE INTO run_sources VALUES(?,?,?)').run(
          state.runId,
          url,
          JSON.stringify({
            url,
            reason,
            seen: state.seen - before.seen,
            known: state.known - before.known,
            duplicate: state.duplicate - before.duplicate,
            fresh: state.fresh - before.fresh,
          }),
        );
        if (fallback && useMail) {
          state.total++;
          await scanMail({ ...useMail, providers: ['topcv'] }, db, state, control, notify);
        }
        notify();
        q.pump();
      }

      if (config.groups.length) {
        context = await chromium.launchPersistentContext('data/edge', {
          channel: 'msedge',
          headless: true,
          viewport: { width: 1366, height: 900 },
        });
        const close = () => void context?.close().catch(() => {});
        control.abort.signal.addEventListener('abort', close, { once: true });
        await control.gate();
        const page = context.pages()[0] ?? (await context.newPage());
        state.phase = 'Collecting';
        q.pump();
        for (const group of config.groups) {
          await control.gate();
          state.group++;
          notify();
          const previous = { ...state };
          const reason = await readSource(page, group, config.scrolls, config.postsPerGroup, deep, q);
          state.reasons.push(reason);
          db.db.prepare('INSERT OR REPLACE INTO run_sources VALUES(?,?,?)').run(
            state.runId,
            group,
            JSON.stringify({
              url: group,
              reason,
              seen: state.seen - previous.seen,
              known: state.known - previous.known,
              duplicate: state.duplicate - previous.duplicate,
              fresh: state.fresh - previous.fresh,
            }),
          );
          db.db
            .prepare(
              `INSERT INTO source_checkpoints(source,run_id,reason,last_success) VALUES (?,?,?,?) ON CONFLICT(source) DO UPDATE SET run_id=excluded.run_id,reason=excluded.reason,last_success=coalesce(excluded.last_success,last_success)`,
            )
            .run(group, state.runId, reason, failed(reason) ? null : Date.now());
          notify();
        }
        await context.close();
      }
    }
    state.phase = 'Draining';
    notify();
    await q.drain();
    state.phase =
      state.reasons.some((x) => failed(x.split(' · ').at(-1)!)) || db.pending()
        ? 'Partial failure'
        : 'Completed';
  } catch (error) {
    state.phase = error instanceof LoginRequired ? 'Needs login' : 'Partial failure';
    if ((useMail || selected.length) && !control.abort.signal.aborted) await q.drain().catch(() => {});
    if (state.phase === 'Partial failure') state.issue = 'Check Edge, database and connection';
  } finally {
    await context?.close().catch(() => {});
    await Promise.all(q.jobs);
    try {
      if (control.abort.signal.aborted) {
        state.phase = 'Cancelled';
        state.issue = '';
      }
      state.pending = db.pending();
      for (const row of db.db
        .prepare('SELECT source,record FROM run_sources WHERE run_id=?')
        .all(state.runId)) {
        const source = String(row.source),
          record = JSON.parse(String(row.record));
        const { calls, updated, cacheHits, changedFresh } = db.metrics(source);
        const provider =
          source === 'gmail:topcv'
            ? 'topcv'
            : Object.entries(boardOrigins).find(([, url]) => url === source)?.[0];
        const missing = provider
          ? Number(
              db.db
                .prepare(
                  "SELECT count(*) n FROM board_queue WHERE provider=? AND checked IS NULL AND (provider<>'topcv' OR via_mail=?)",
                )
                .get(provider, Number(source === 'gmail:topcv'))?.n,
            )
          : 0;
        db.db.prepare('UPDATE run_sources SET record=? WHERE run_id=? AND source=?').run(
          JSON.stringify({
            ...record,
            calls,
            updated,
            cacheHits,
            missing,
            newCount: Math.max(0, record.fresh - changedFresh),
          }),
          state.runId,
          source,
        );
      }
      const path = 'data/agent-report.json';
      writeFileSync(path + '.tmp', JSON.stringify(db.report(), null, 2));
      renameSync(path + '.tmp', path);
      const { materialize } = await import('./sync.ts');
      db.transaction(() => {
        db.db.prepare('UPDATE runs SET finished=?,status=?,summary=? WHERE id=?').run(
          Date.now(),
          state.phase,
          JSON.stringify({
            ...state,
            trigger: options.remote ? 'web' : 'desktop',
            totalPosts: db.db.prepare('SELECT count(*) n FROM agent_posts').get()?.n,
          }),
          state.runId,
        );
        if (options.sync) materialize(db.db, options.sync.id, options.sync.config);
      });
      send(state);
    } finally {
      db.close();
    }
  }
  return state;
}
if (import.meta.main) {
  const options: { group?: number; limit?: number; emailOnly?: boolean; boardsOnly?: boolean } = {};
  for (const arg of process.argv.slice(2)) {
    if (arg === '--email-only') {
      options.emailOnly = true;
      continue;
    }
    if (arg === '--boards-only') {
      options.boardsOnly = true;
      continue;
    }
    if (arg === '--deep') continue;
    const match = /^--(group|limit)=([1-9]\d*)$/.exec(arg);
    if (!match) throw Error('Expected --deep, --group=N or --limit=N');
    options[match[1] as 'group' | 'limit'] = Number(match[2]);
  }
  const control = new Control();
  process.once('SIGINT', () => control.stop());
  let last = '';
  const result = await scan(
    control,
    process.argv.includes('--deep'),
    (s) => {
      const key = [s.phase, s.group, Math.floor(s.seen / 10), s.analyzed, s.reasons.length].join(':');
      if (key !== last) console.log(JSON.stringify(s));
      last = key;
    },
    options,
  );
  if (result.phase !== 'Completed') process.exitCode = 1;
}
