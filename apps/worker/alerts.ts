import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { mailProvider, boardOrigins, listingId } from '../../packages/contracts/src/cloud.ts';
import { gmailStatus, session } from './gmail.ts';
import { plain, parseJD } from './boards.ts';
import type { Control } from './agent.ts';
import type { Progress } from './protocol.ts';
import type { Store } from './store.ts';

export const alertProvider = z.enum([...mailProvider.options, 'topcv']);
type Source = z.infer<typeof alertProvider>;
const domains = {
  topcv: 'topcv.vn',
  linkedin: 'linkedin.com',
  jobsgo: 'jobsgo.vn',
  itviec: 'itviec.com',
  careerviet: 'careerviet.vn',
};
const feed = z.strictObject({
  provider: alertProvider,
  id: z.string().regex(/^[A-Z0-9]+$/),
  employer: z.string().min(2),
  url: z.string().regex(/^https:\/\/boards-api\.greenhouse\.io\/v1\/boards\/[a-z0-9_-]+\/jobs\/\d+$/),
});
export const mailConfig = z
  .strictObject({
    enabled: z.boolean(),
    providers: z
      .array(alertProvider)
      .min(1)
      .max(alertProvider.options.length)
      .refine((a) => new Set(a).size === a.length),
    days: z.int().min(1).max(365).default(30),
    limit: z.int().min(1).max(50).default(10),
    match: z.boolean().default(false),
    sync: z.boolean().default(false),
    feeds: z.array(feed).max(20).default([]),
  })
  .refine((c) => !c.sync || c.match);
export type MailConfig = z.infer<typeof mailConfig>;
export function mailSettings() {
  if (!existsSync('email.json')) return;
  try {
    const c = mailConfig.parse(JSON.parse(readFileSync('email.json', 'utf8')));
    return c.enabled && gmailStatus().connected ? c : undefined;
  } catch {
    return;
  }
}
export function mailLink(p: Source, raw: string) {
  try {
    const u = new URL(raw.replaceAll('&amp;', '&'));
    const host = u.hostname.replace(/^www\./, '');
    if (
      u.protocol !== 'https:' ||
      u.port ||
      u.username ||
      u.password ||
      !(host === domains[p] || (p === 'linkedin' && host === 'vn.linkedin.com'))
    )
      return;
    let path = u.pathname.replace(/^\//, '').replace(/\/$/, '');
    if (p === 'linkedin') {
      const id = path.match(/^(?:comm\/)?jobs\/view\/(?:[\w-]+-)?(\d{5,16})$/)?.[1];
      if (!id) return;
      path = 'jobs/view/' + id + '/';
    }
    if (p === 'careerviet')
      path = path.replace(/\.([a-z0-9]{8})(?=\.html$|$)/i, (_, id: string) => '.' + id.toUpperCase());
    const url = boardOrigins[p] + path,
      id = listingId(p, url);
    return id ? { url, id } : undefined;
  } catch {
    return;
  }
}
const part = z.object({
  mimeType: z.string(),
  filename: z.string().optional(),
  body: z.object({ data: z.string().optional() }).optional(),
  parts: z.array(z.unknown()).optional(),
  headers: z.array(z.object({ name: z.string(), value: z.string() })).default([]),
});
export type Alert = { url: string; id: string; title: string | null; jd?: ReturnType<typeof parseJD> };
function cleanJD(jd: ReturnType<typeof parseJD>) {
  const strip = (value: string) => value.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.\w+/gi, '[redacted]');
  return {
    ...jd,
    text: strip(jd.text),
    metadata: Object.fromEntries(
      Object.entries(jd.metadata).map(([k, v]) => [k, k === 'verifiedApply' ? v : v ? strip(v) : null]),
    ) as typeof jd.metadata,
  };
}
// Only promote explicitly delimited job blocks. Never treat an entire newsletter as a JD.
function jobBlocks(text: string) {
  const items = [];
  const block =
    /^(?:Job title|Vị trí):[ \t]*(.+)\r?\n(?:Company|Công ty):[ \t]*(.+)\r?\n(?:Location|Địa điểm):[ \t]*(.+)\r?\n(?:Job description|Mô tả công việc):[ \t]*([\s\S]{80,12000}?)\r?\n(?:Requirements|Yêu cầu):[ \t]*([\s\S]{25,6000}?)\r?\n(?:Job URL|Link tuyển dụng):[ \t]*(https:\/\/\S+)/gim;
  for (const m of text.matchAll(block)) {
    const title = safeTitle(m[1]!),
      employer = safeTitle(m[2]!),
      location = safeTitle(m[3]!);
    if (
      !title ||
      !employer ||
      !location ||
      /unsubscribe|hủy đăng ký|^job title:|^vị trí:/im.test(m[4] + '\n' + m[5])
    )
      continue;
    const metadata = {
      title,
      employer,
      location,
      workMode: null,
      seniority: null,
      salary: null,
      postedAt: null,
      expiresAt: null,
    };
    items.push({
      url: m[6]!,
      jd: { metadata, text: [title, employer, location, m[4], m[5]].join('\n') },
    });
  }
  return items;
}
function safeTitle(text: string) {
  const t = plain(text);
  if (
    !t ||
    t.length > 160 ||
    /@|https?:|www\.|\d{8}|[?&]\w+=|^(view|apply|xem|ứng tuyển|click)\b/i.test(t)
  )
    return null;
  return t;
}
export function parseAlert(p: Source, payload: unknown) {
  const root = part.parse(payload);
  const header = (name: string) => root.headers.find((x) => x.name.toLowerCase() === name)?.value ?? '';
  const from = header('from')
    .trim()
    .toLowerCase()
    .match(/(?:^|<)[^<>\s@]+@([a-z0-9.-]+)>?$/)?.[1];
  const domain = domains[p];
  if (!from || !(from === domain || from.endsWith('.' + domain))) return [];
  const auth = header('authentication-results').toLowerCase();
  const signed = auth.match(/\bdmarc=pass\b[^;]*?\bheader\.from=([a-z0-9.-]+)/)?.[1];
  if (
    !/^mx\.google\.com;/.test(auth) ||
    !signed ||
    !(signed === domain || signed.endsWith('.' + domain))
  )
    return [];
  const items = new Map<string, Alert>();
  let bytes = 0;
  function add(raw: string, title = '', jd?: Alert['jd']) {
    const ref = mailLink(p, raw);
    if (!ref || items.size >= 100) return;
    const old = items.get(ref.id);
    if (old?.jd) return;
    items.set(ref.id, {
      ...ref,
      title: jd?.metadata.title ?? old?.title ?? safeTitle(title),
      ...(jd ? { jd: cleanJD(jd) } : {}),
    });
  }
  function visit(v: unknown, depth = 0) {
    if (depth > 8) return;
    const x = part.parse(v);
    if (
      x.filename ||
      x.headers.some(
        (h) => h.name.toLowerCase() === 'content-disposition' && /attachment/i.test(h.value),
      )
    )
      return;
    if (x.mimeType.startsWith('multipart/')) {
      for (const child of x.parts ?? []) visit(child, depth + 1);
      return;
    }
    if (!x.body?.data || !['text/html', 'text/plain'].includes(x.mimeType)) return;
    bytes += x.body.data.length;
    if (bytes > 4000000) throw Error('Oversized message');
    const text = Buffer.from(x.body.data, 'base64url').toString();
    if (x.mimeType === 'text/plain') {
      for (const b of jobBlocks(text)) add(b.url, b.jd.metadata.title, b.jd);
      for (const m of text.matchAll(/https:\/\/[^\s<>"']+/gi)) add(m[0].replace(/[),.;]+$/, ''));
      return;
    }
    for (const m of text.matchAll(
      /<a\b[^>]*?\bhref\s*=\s*["']([^"']{1,4096})["'][^>]*>([\s\S]{0,3000}?)<\/a>/gi,
    ))
      add(m[1]!, m[2]!);
    for (const m of text.matchAll(
      /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    )) {
      try {
        const post = JSON.parse(m[1]!);
        if (post['@type'] !== 'JobPosting' || !post.url || !post.hiringOrganization?.name || !post.title)
          continue;
        const jd = parseJD(m[0]);
        if (!safeTitle(jd.metadata.title) || !safeTitle(jd.metadata.employer ?? '')) continue;
        add(post.url, '', jd);
      } catch {
        continue;
      }
    }
  }
  visit(root);
  return [...items.values()];
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
type Session = Awaited<ReturnType<typeof session>>;
const page = z.object({
  messages: z.array(z.object({ id: z.string().regex(/^[a-z0-9]+$/i) })).default([]),
  nextPageToken: z.string().optional(),
});
function saveItem(db: Store, p: Source, item: Alert, c: MailConfig, state: Progress, received = 0) {
  const now = Date.now(),
    id = p + ':' + item.id;
  const row = db.db
    .prepare(
      'SELECT checked,url,stamp,via_mail,metadata FROM board_queue WHERE provider=? AND external_id=?',
    )
    .get(p, item.id);
  state.seen++;
  // A verified website result (including expiry) takes precedence over a digest.
  if (p === 'topcv' && row?.via_mail === 0 && (row.checked || row.metadata)) {
    state.known++;
    return;
  }
  if (!item.jd) {
    if (row?.checked) {
      state.known++;
      return;
    }
    db.db
      .prepare(
        "INSERT OR IGNORE INTO board_queue(provider,external_id,url,stamp,observed,via_mail) VALUES(?,?,?,'',?,1)",
      )
      .run(p, item.id, item.url, now);
    db.db
      .prepare(
        'INSERT INTO enrichment_queue VALUES(?,?,?,?) ON CONFLICT(provider,external_id) DO UPDATE SET title=excluded.title,level=excluded.level WHERE excluded.title IS NOT NULL',
      )
      .run(p, item.id, item.title, item.title ? 'snippet' : 'link');
    if (row) state.known++;
    return;
  }
  if (Number(row?.stamp ?? 0) > received) {
    state.known++;
    return;
  }
  const { metadata, text } = cleanJD(item.jd);
  const active = !metadata.expiresAt || Date.parse(metadata.expiresAt) > now;
  db.db
    .prepare(
      'INSERT INTO board_queue(provider,external_id,url,stamp,observed,checked,accepted,metadata,ai,sync,via_mail) VALUES(?,?,?,?,?,?,?,?,?,?,1) ON CONFLICT(provider,external_id) DO UPDATE SET via_mail=1,stamp=excluded.stamp,checked=excluded.checked,accepted=excluded.accepted,metadata=excluded.metadata,ai=excluded.ai,sync=excluded.sync,observed=CASE WHEN metadata=excluded.metadata THEN observed ELSE excluded.observed END',
    )
    .run(
      p,
      item.id,
      row?.url ?? item.url,
      String(received),
      now,
      now,
      +active,
      JSON.stringify(metadata),
      +(active && c.match),
      +(active && c.sync),
    );
  db.db.prepare('DELETE FROM enrichment_queue WHERE provider=? AND external_id=?').run(p, item.id);
  if (!active) {
    db.refresh();
    return;
  }
  const result = db.put(
    { id, url: String(row?.url ?? item.url), group: boardOrigins[p], text },
    false,
    p === 'topcv' ? 'gmail:topcv' : boardOrigins[p],
  );
  state[result]++;
  if (result !== 'known') {
    db.db
      .prepare('UPDATE board_queue SET observed=? WHERE provider=? AND external_id=?')
      .run(now, p, item.id);
    db.db.prepare('INSERT OR IGNORE INTO run_posts VALUES(?,?)').run(state.runId, id);
  }
}
export function enableMail(db: Store, c?: MailConfig) {
  if (c)
    for (const p of c.providers)
      db.db
        .prepare('UPDATE board_queue SET ai=?,sync=? WHERE accepted=1 AND via_mail=1 AND provider=?')
        .run(+c.match, +c.sync, p);
}

async function enrich(c: MailConfig, p: Source, db: Store, state: Progress, control: Control) {
  for (const f of c.feeds.filter((x) => x.provider === p)) {
    const row = db.db
      .prepare(
        'SELECT b.url,e.title FROM enrichment_queue e JOIN board_queue b USING(provider,external_id) WHERE provider=? AND external_id=?',
      )
      .get(p, f.id);
    if (!row?.title) continue;
    await control.gate();
    const r = await fetch(f.url, {
      redirect: 'error',
      signal: AbortSignal.any([control.abort.signal, AbortSignal.timeout(12000)]),
    });
    if (!r.ok) throw Error('Feed unavailable');
    const x = z
      .object({
        id: z.number(),
        title: z.string(),
        company_name: z.string(),
        content: z.string().max(80000),
        location: z.object({ name: z.string() }).optional(),
      })
      .parse(await r.json());
    if (
      !f.url.endsWith('/' + x.id) ||
      x.company_name !== f.employer ||
      plain(x.title).toLowerCase() !== String(row.title).toLowerCase()
    )
      continue;
    const data = {
      '@type': 'JobPosting',
      title: x.title,
      description: x.content,
      hiringOrganization: { name: x.company_name },
      jobLocation: { address: { addressLocality: x.location?.name } },
    };
    const jd = parseJD(
      '<script type="application/ld+json">' +
        JSON.stringify(data).replaceAll('<', '\\u003c') +
        '</script>',
    );
    jd.metadata.verifiedApply = f.url;
    db.transaction(() =>
      saveItem(db, p, { url: String(row.url), id: f.id, title: x.title, jd }, c, state),
    );
  }
}
export async function collectAlerts(
  c: MailConfig,
  p: Source,
  db: Store,
  state: Progress,
  control: Control,
  notify: () => void,
  connection: Session,
) {
  const { account, request } = connection;
  const clock = Date.now();
  db.db.prepare('INSERT OR IGNORE INTO email_accounts VALUES(?,?)').run(account, clock);
  const checkpoint = db.db
    .prepare('SELECT * FROM email_checkpoints WHERE account=? AND provider=?')
    .get(account, p);
  const until = Number(checkpoint?.until_time ?? Math.floor(clock / 1000));
  const since = Number(checkpoint?.since ?? until - c.days * 86400);
  const after = Math.max(0, since - 3600);
  let cursor = String(checkpoint?.page ?? '');
  let processed = 0,
    jobs = 0;
  const q =
    'from:' +
    domains[p] +
    ' -subject:password -subject:verification -subject:OTP -subject:"mã xác minh" after:' +
    after +
    ' before:' +
    until +
    ' -in:spam -in:trash';
  const signal = control.abort.signal;
  const advance = db.db.prepare(
    'INSERT INTO email_checkpoints VALUES(?,?,?,?,?) ON CONFLICT(account,provider) DO UPDATE SET since=excluded.since,until_time=excluded.until_time,page=excluded.page',
  );
  for (let n = 0; n < 5 && processed < c.limit; n++) {
    await control.gate();
    const params = {
      q,
      maxResults: String(c.limit - processed),
      ...(cursor ? { pageToken: cursor } : {}),
    };
    let batch;
    try {
      batch = page.parse(await request('messages', params, signal));
    } catch (e) {
      if (cursor && e instanceof Error && e.message === 'Gmail HTTP 400')
        advance.run(account, p, since, null, null);
      throw e;
    }
    for (const m of batch.messages) {
      await control.gate();
      const key = hash(account + ':' + m.id);
      if (
        db.db
          .prepare('SELECT 1 FROM email_messages WHERE account=? AND provider=? AND message=?')
          .get(account, p, key)
      )
        continue;
      let items: Alert[] = [];
      let received = 0;
      try {
        const data = z
          .object({
            payload: z.unknown(),
            internalDate: z.coerce.number().int().nonnegative().default(0),
          })
          .parse(
            await request(
              'messages/' + m.id,
              { format: 'full', fields: 'payload,internalDate' },
              signal,
            ),
          );
        received = data.internalDate;
        items = parseAlert(p, data.payload);
      } catch (e) {
        if (!(e instanceof Error && e.message === 'Gmail HTTP 404')) throw e;
      }
      await control.gate();
      db.transaction(() => {
        db.db
          .prepare('INSERT INTO email_messages VALUES(?,?,?,?,?)')
          .run(account, p, key, Date.now(), items.length);
        for (const item of items) {
          db.db.prepare('INSERT INTO email_listings VALUES(?,?,?,?)').run(account, p, key, item.id);
          saveItem(db, p, item, c, state, received);
        }
      });
      processed++;
      jobs += items.length;
      notify();
    }
    cursor = batch.nextPageToken ?? '';
    advance.run(account, p, cursor ? since : until, cursor ? until : null, cursor || null);
    if (!cursor) break;
  }
  await enrich(c, p, db, state, control);
  const pending = db.db.prepare('SELECT count(*) n FROM enrichment_queue WHERE provider=?').get(p)?.n;
  return (
    processed +
    ' emails · ' +
    jobs +
    ' links · ' +
    pending +
    ' pending JD' +
    (cursor ? ' · more available' : '')
  );
}
export async function scanMail(
  c: MailConfig,
  db: Store,
  state: Progress,
  control: Control,
  notify: () => void,
) {
  let connection: Session | undefined;
  try {
    connection = await session();
  } catch {
    state.issue = 'Reconnect Gmail or check network';
  }
  for (const p of c.providers) {
    await control.gate();
    state.group++;
    notify();
    const before = { ...state };
    let reason = 'Read error Gmail';
    if (connection) {
      try {
        reason = await collectAlerts(c, p, db, state, control, notify, connection);
      } catch (e) {
        await control.gate();
        if (e instanceof Error && /^Gmail HTTP \d+$/.test(e.message))
          reason += ' ' + e.message.slice(-3);
      }
    }
    const url = boardOrigins[p];
    state.reasons.push('Gmail ' + p + ' · ' + reason);
    db.db.prepare('INSERT OR REPLACE INTO run_sources VALUES(?,?,?)').run(
      state.runId,
      p === 'topcv' ? 'gmail:topcv' : url,
      JSON.stringify({
        url,
        reason: p === 'topcv' ? 'Gmail ' + reason : reason,
        seen: state.seen - before.seen,
        known: state.known - before.known,
        duplicate: state.duplicate - before.duplicate,
        fresh: state.fresh - before.fresh,
      }),
    );
    notify();
  }
}
