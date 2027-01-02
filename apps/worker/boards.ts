import { existsSync, readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import {
  boardMetadata,
  boardOrigins,
  listingId,
  boardProvider as provider,
} from '../../packages/contracts/src/cloud.ts';
import type { Store } from './store.ts';
import type { Control } from './agent.ts';
import type { Progress } from './protocol.ts';

export const config = z
  .strictObject({
    provider,
    enabled: z.boolean(),
    details: z.boolean().default(false),
    store: z.boolean().default(false),
    match: z.boolean().default(false),
    sync: z.boolean().default(false),
    limit: z.int().min(1).max(10).default(10),
    searches: z
      .array(
        z
          .string()
          .regex(/^tim-viec-lam-[a-z0-9-]+(?:\?page=[1-9]\d?)?$/)
          .max(180),
      )
      .min(1)
      .max(10)
      .default(['tim-viec-lam-backend-developer-tai-ho-chi-minh-kl2']),
    locations: z.array(z.string().min(2).max(60)).max(12).default([]),
    keywords: z
      .array(z.string().min(2).max(70))
      .min(1)
      .max(40)
      .default([
        'backend',
        'back-end',
        'software-developer',
        'software-engineer',
        'net-developer',
        'developer-net',
        'c-sharp',
        'java-developer',
        'nodejs',
        'elixir',
        'phoenix',
        'flutter',
        'android-developer',
        'mobile-developer',
      ]),
  })
  .refine((c) => (!c.sync || c.match) && (!c.match || c.store) && (!c.store || c.details));
export type Board = z.infer<typeof config>;
export function boards(path = 'boards.json') {
  if (!existsSync(path)) return [];
  return z
    .array(config)
    .max(3)
    .refine((xs) => new Set(xs.map((x) => x.provider)).size === xs.length)
    .parse(JSON.parse(readFileSync(path, 'utf8')))
    .filter((x) => x.enabled);
}
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
export function plain(s: string) {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[\da-f]+|#\d+|amp|nbsp|lt|gt|quot|apos);/gi, (_, k: string) => {
      const entities: Record<string, string> = {
        amp: '&',
        nbsp: ' ',
        lt: '<',
        gt: '>',
        quot: '"',
        apos: "'",
      };
      return entities[k] ?? String.fromCodePoint(Number(k.slice(1).replace(/^x/i, '0x')));
    })
    .replace(/\s+/g, ' ')
    .trim();
}
function date(v: unknown, end = false) {
  const s = str(v);
  if (!s) return null;
  const ms = Date.parse(
    /^\d{4}-\d\d-\d\d$/.test(s) ? s + (end ? 'T23:59:59+07:00' : 'T00:00:00+07:00') : s,
  );
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
const obj = z.record(z.string(), z.unknown()).catch({});
function* nodes(value: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(value)) {
    for (const item of value) yield* nodes(item);
    return;
  }
  const x = obj.parse(value);
  if (x['@graph']) yield* nodes(x['@graph']);
  if ([x['@type']].flat().includes('JobPosting')) yield x;
}
export function parseJD(html: string) {
  const found = [];
  for (const m of html.matchAll(
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      found.push(...nodes(JSON.parse(m[1]!)));
    } catch {
      continue;
    }
  }
  if (!found.length) {
    // Accept only scoped microdata, never unrelated recommendations on the same page.
    const regions = html.split(/itemtype=["']https?:\/\/schema\.org\/JobPosting["']/i);
    if (regions.length === 2) {
      const fields: Record<string, string> = {};
      for (const m of regions[1]!.matchAll(
        /<(\w+)\b[^>]*itemprop=["'](title|description|datePosted|validThrough)["'][^>]*>/gi,
      )) {
        const name = m[2]!;
        if (fields[name]) throw Error('Ambiguous microdata');
        const start = m.index! + m[0].length;
        const end = regions[1]!.indexOf('</' + m[1] + '>', start);
        fields[name] =
          m[0].match(/content=["']([^"']+)["']/i)?.[1] ??
          (end > start ? plain(regions[1]!.slice(start, end)) : '');
      }
      if (fields.title && fields.description) found.push(fields);
    }
  }
  const x = found[0];
  if (found.length !== 1 || !x || !str(x.title)) throw Error('Missing or ambiguous JobPosting');
  const description = plain(plain(str(x.description) ?? ''));
  const location = [x.jobLocation]
    .flat()
    .map((v) => {
      const a = obj.parse(obj.parse(v).address);
      return [
        ...new Set([a.streetAddress, a.addressLocality, a.addressRegion].map(str).filter(Boolean)),
      ].join(', ');
    })
    .filter(Boolean)
    .join(' / ');
  const pay = obj.parse(x.baseSalary),
    amount = obj.parse(pay.value);
  const salary = [amount.minValue, amount.maxValue, amount.value]
    .filter((v) => typeof v === 'number' || str(v))
    .join(' – ');
  const identifier = obj.parse(x.identifier);
  const employer = str(obj.parse(x.hiringOrganization).name);
  const code = str(identifier.value);
  const owner = str(identifier.propertyID) ?? str(identifier.name);
  const metadata = boardMetadata.parse({
    ...(code &&
    /^[a-zA-Z0-9_-]{4,80}$/.test(code) &&
    owner &&
    owner.toLowerCase() === employer?.toLowerCase() &&
    !/^(topcv|vietnamworks|saramin|linkedin|itviec|careerviet|jobsgo)$/i.test(owner)
      ? { requisition: code }
      : {}),
    title: plain(String(x.title)),
    employer: str(obj.parse(x.hiringOrganization).name),
    location: location || null,
    postedAt: date(x.datePosted),
    expiresAt: date(x.validThrough, true),
    salary: salary
      ? [salary, str(pay.currency), str(amount.unitText)].filter(Boolean).join(' ')
      : str(x.baseSalary),
    workMode: str(x.jobLocationType),
    seniority:
      str(x.experienceRequirements) ??
      (typeof obj.parse(x.experienceRequirements).monthsOfExperience === 'number'
        ? String(obj.parse(x.experienceRequirements).monthsOfExperience) + ' months'
        : null),
  });
  const text = [
    metadata.title,
    metadata.employer,
    location,
    metadata.workMode,
    metadata.seniority,
    metadata.salary,
    description,
  ]
    .filter(Boolean)
    .join('\n');
  if (description.length < 80 || text.length > 50000) throw Error('Incomplete JD');
  return { metadata, text };
}
type Get = (url: string) => Promise<string>;
export async function discover(c: Board, get: Get) {
  const p = c.provider,
    origin = boardOrigins[p];
  const urls = new Map<string, { id: string; url: string; stamp: string }>();
  function add(url: string, stamp = '') {
    const id = listingId(p, url);
    if (id) urls.set(id, { id, url, stamp });
  }
  if (p === 'topcv') {
    for (const search of c.searches) {
      const html = await get(origin + search);
      for (const part of html.split(/data-box=["']BoxSearchResult["']/).slice(1)) {
        const link = part.slice(0, 3000).match(/href=["']([^"'?#]+)/)?.[1];
        if (link) add(link.startsWith('/') ? origin + link.slice(1) : link);
      }
    }
  } else {
    const paths =
      p === 'vietnamworks'
        ? ['sitemap/jobs.xml']
        : Array.from(
            (await get(origin + 'sitemap.xml')).matchAll(
              /<loc>https:\/\/saramin\.vn\/(sitemaps\/jobs-vi-\d+\.xml)<\/loc>/g,
            ),
            (m) => m[1]!,
          );
    if (!paths.length || paths.length > 20) throw Error('Invalid sitemap index');
    for (const path of paths) {
      const xml = await get(origin + path);
      for (const row of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
        const url = row[1]!.match(/<loc>([^<]+)<\/loc>/)?.[1];
        if (url) add(url, row[1]!.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]);
      }
    }
  }
  if (!urls.size) throw Error('Unrecognized results');
  const rank = (s: string) =>
    Number(/fresher|junior/.test(s)) * 4 +
    Number(/backend|net-developer|developer-net/.test(s)) -
    Number(/senior|leader|manager/.test(s)) * 8;
  return [...urls.values()]
    .filter((x) => p === 'topcv' || c.keywords.some((k) => x.url.includes(k)))
    .sort((a, b) => rank(b.url) - rank(a.url) || b.stamp.localeCompare(a.stamp));
}
export function reader(signal: AbortSignal, backoff: (until: number) => void): Get {
  let next = 0;
  return async (url) => {
    for (let attempt = 0; ; attempt++) {
      await delay(Math.max(0, next - Date.now()), undefined, { signal });
      next = Date.now() + 2000;
      const res = await fetch(url, {
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(25000)]),
      });
      if (res.status === 403) {
        let challenge = res.headers.get('cf-mitigated') === 'challenge';
        try {
          const stream = res.body?.getReader();
          if (stream) {
            const first = await stream.read();
            await stream.cancel();
            challenge ||=
              /attention required!\s*\|\s*cloudflare|\/cdn-cgi\/challenge-platform|just a moment/i.test(
                new TextDecoder().decode(first.value),
              );
          }
        } catch {
          /* Preserve status if the block page was interrupted. */
        }
        throw Error(challenge ? 'HTTP 403 Cloudflare' : 'HTTP 403');
      }
      if (!res.ok) {
        await res.body?.cancel();
        if (res.status === 429) {
          const value = res.headers.get('retry-after');
          backoff(
            Math.max(
              Date.now() + 60000,
              value && /^\d+$/.test(value)
                ? Date.now() + Number(value) * 1000
                : Date.parse(value ?? '') || 0,
            ),
          );
        }
        if (res.status >= 500 && !attempt) continue;
        throw Error('HTTP ' + res.status);
      }
      const chunks: Buffer[] = [];
      let size = 0;
      if (!res.body) throw Error('Empty response');
      for await (const chunk of res.body) {
        size += chunk.length;
        if (size > 12000000) throw Error('Oversized response');
        chunks.push(Buffer.from(chunk));
      }
      const body = Buffer.concat(chunks).toString();
      if (
        /<title[^>]*>[^<]*(just a moment|captcha|access denied|attention required!\s*\|\s*cloudflare)/i.test(
          body,
        )
      )
        throw Error('HTTP challenge');
      return body;
    }
  };
}
export function configure(db: Store, list: Board[]) {
  db.transaction(() => {
    db.db.exec('UPDATE board_queue SET ai=0,sync=0');
    for (const c of list) {
      const previous = db.db
        .prepare('SELECT config FROM board_state WHERE provider=?')
        .get(c.provider)?.config;
      const prior = previous ? config.parse(JSON.parse(String(previous))) : null;
      if (
        c.store &&
        prior &&
        (!prior.store || JSON.stringify(prior.locations) !== JSON.stringify(c.locations))
      )
        db.db
          .prepare('UPDATE board_queue SET checked=NULL WHERE provider=? AND via_mail=0')
          .run(c.provider);
      db.db
        .prepare(
          'INSERT INTO board_state(provider,config) VALUES(?,?) ON CONFLICT(provider) DO UPDATE SET config=excluded.config',
        )
        .run(c.provider, JSON.stringify(c));
      db.db
        .prepare('UPDATE board_queue SET ai=?,sync=? WHERE provider=? AND accepted=1 AND via_mail=0')
        .run(+c.match, +c.sync, c.provider);
    }
  });
}
export async function collectBoard(
  c: Board,
  db: Store,
  state: Progress,
  control: Control,
  notify: () => void,
  deep = false,
  get = reader(control.abort.signal, (until) =>
    db.db
      .prepare("UPDATE board_state SET retry_after=?,retry_reason='HTTP 429' WHERE provider=?")
      .run(until, c.provider),
  ),
) {
  const p = c.provider,
    now = Date.now();
  const retry = db.db
    .prepare('SELECT retry_after,retry_reason FROM board_state WHERE provider=?')
    .get(p);
  if (Number(retry?.retry_after) > now)
    return retry?.retry_reason + ' cooldown until ' + new Date(Number(retry?.retry_after)).toISOString();
  async function read(url: string, stage: string) {
    try {
      return await get(url);
    } catch (e) {
      if (p !== 'topcv' || !(e instanceof Error) || !/^HTTP (403|challenge)/.test(e.message)) throw e;
      const reason = e.message + ' (' + stage + ')';
      const until = Date.now() + 6 * 3600000;
      db.db
        .prepare(
          'INSERT INTO board_state(provider,retry_after,retry_reason) VALUES(?,?,?) ON CONFLICT(provider) DO UPDATE SET retry_after=excluded.retry_after,retry_reason=excluded.retry_reason',
        )
        .run(p, until, reason);
      throw Error(reason + ' paused until ' + new Date(until).toISOString());
    }
  }
  const refs = await discover(c, async (u) => {
    await control.gate();
    return read(u, 'search');
  });
  const sql = db.db.prepare(
    'INSERT INTO board_queue(provider,external_id,url,stamp,observed,ai,sync) VALUES(?,?,?,?,?,?,?) ON CONFLICT(provider,external_id) DO UPDATE SET checked=CASE WHEN via_mail=1 THEN checked WHEN stamp<>excluded.stamp OR url<>excluded.url THEN NULL ELSE checked END,stamp=CASE WHEN via_mail=1 THEN stamp ELSE excluded.stamp END,url=excluded.url',
  );
  db.transaction(() => {
    for (const ref of refs) sql.run(p, ref.id, ref.url, ref.stamp, now, +c.match, +c.sync);
  });
  const eligible = new Set(refs.map((x) => x.id));
  const all = db.db
    .prepare(
      'SELECT external_id,url,checked,metadata,via_mail FROM board_queue WHERE provider=? ORDER BY checked IS NOT NULL,observed,rowid',
    )
    .all(p)
    .filter((x) => eligible.has(String(x.external_id)));
  const pending = all.filter(
    (x) =>
      x.via_mail === 1 ||
      x.checked === null ||
      deep ||
      (Number(x.checked) < now - 86400000 &&
        (!x.metadata || !(Date.parse(JSON.parse(String(x.metadata)).expiresAt) <= now))),
  );
  state.known += all.length - pending.length;
  state.seen += all.length - pending.length;
  notify();
  if (!c.details) {
    state.seen += pending.length;
    return 'Links only';
  }
  let errors = 0;
  for (const row of pending.slice(0, c.limit)) {
    await control.gate();
    // Never reclassify a stored mail JD as web content without permission to store the replacement.
    if (row.via_mail && row.checked && !c.store) {
      state.known++;
      state.seen++;
      continue;
    }
    const url = String(row.url),
      id = p + ':' + row.external_id;
    if (listingId(p, url) !== row.external_id) throw Error('Invalid listing URL');
    let html;
    try {
      html = await read(url, 'JD');
    } catch (error) {
      if (!(error instanceof Error) || !/^HTTP (404|410)$/.test(error.message)) throw error;
      db.db
        .prepare(
          "UPDATE board_queue SET via_mail=0,stamp=CASE WHEN via_mail=1 THEN '' ELSE stamp END,checked=?,accepted=0,ai=0,sync=0 WHERE provider=? AND external_id=?",
        )
        .run(Date.now(), p, row.external_id!);
      db.db
        .prepare('DELETE FROM enrichment_queue WHERE provider=? AND external_id=?')
        .run(p, row.external_id!);
      db.refresh();
      state.seen++;
      continue;
    }
    state.seen++;
    let jd;
    try {
      jd = parseJD(html);
    } catch {
      errors++;
      db.db
        .prepare('UPDATE board_queue SET observed=? WHERE provider=? AND external_id=?')
        .run(Date.now(), p, row.external_id!);
      continue;
    }
    db.transaction(() => {
      const current = !jd.metadata.expiresAt || Date.parse(jd.metadata.expiresAt) > Date.now();
      const region = [jd.metadata.location, jd.metadata.workMode]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const active =
        current &&
        (!region ||
          !c.locations.length ||
          c.locations.some((x) => region.includes(x.toLowerCase())) ||
          /remote|telecommute|từ xa/i.test(jd.text));
      let changed = false;
      if (c.store && active) {
        const result = db.put({ id, url, group: boardOrigins[p], text: jd.text });
        changed = result !== 'known';
        state[result]++;
        if (result !== 'known')
          db.db.prepare('INSERT OR IGNORE INTO run_posts VALUES(?,?)').run(state.runId, id);
      }
      db.db
        .prepare(
          "UPDATE board_queue SET via_mail=0,stamp=CASE WHEN via_mail=1 THEN '' ELSE stamp END,metadata=?,checked=?,ai=?,sync=?,accepted=?,observed=CASE WHEN checked IS NULL OR metadata<>? OR ? THEN ? ELSE observed END WHERE provider=? AND external_id=?",
        )
        .run(
          JSON.stringify(jd.metadata),
          Date.now(),
          +(active && c.match),
          +(active && c.sync),
          +active,
          JSON.stringify(jd.metadata),
          +changed,
          Date.now(),
          p,
          row.external_id!,
        );
      db.db
        .prepare('DELETE FROM enrichment_queue WHERE provider=? AND external_id=?')
        .run(p, row.external_id!);
      db.refresh();
    });
    notify();
  }
  return errors ? 'Read error JD ' + errors : 'Completed';
}
