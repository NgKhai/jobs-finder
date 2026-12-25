import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  Link2,
  X,
  MapPin,
} from 'lucide-react';
import { jobsPath } from '@jobs/shared';
import { listResult, detailResult, type Listing } from '@jobs/contracts';

async function read(path: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(jobsPath + path, { signal });
  if (res.status === 401) window.location.replace('/login');
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}
function Fit({ job }: { job: Listing }) {
  const { t } = useTranslation();
  const tone =
    job.needsInfo || job.fit === 'review'
      ? 'bg-amber-500/15'
      : job.fit === 'strong'
        ? 'bg-emerald-500/15'
        : 'bg-muted border border-line';
  return (
    <span
      className={'inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ' + tone}
    >
      <span className="font-mono">{job.score}</span>
      {t(job.needsInfo ? 'needs-info' : job.fit)}
    </span>
  );
}
function Details({
  id,
  snapshot,
  select,
}: {
  id: string;
  snapshot: string;
  select: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const detail = useQuery({
    queryKey: ['role', snapshot, id],
    queryFn: async ({ signal }) => detailResult.parse(await read('/' + id, signal)),
  });
  const job = detail.data;
  if (detail.isError)
    return (
      <div role="alert">
        {t('error')}{' '}
        <button className="underline" onClick={() => void detail.refetch()}>
          {t('retry')}
        </button>
      </div>
    );
  if (!job) return <p>{t('loading')}…</p>;
  return (
    <>
      <Fit job={job} />
      <h2 className="mt-3 text-2xl font-semibold tracking-tight">{job.title}</h2>
      <p className="mt-2 flex items-center gap-1.5 text-subtle">
        <MapPin size={15} />
        {job.location || t('unknown')}
      </p>
      <dl className="my-5 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
        <dt className="text-subtle">{t('experience')}</dt>
        <dd>{job.experience || t('unknown')}</dd>
        <dt className="text-subtle">{t('skills')}</dt>
        <dd>{job.skills || t('unknown')}</dd>
      </dl>
      <section className="rounded-xl border border-line bg-muted p-4">
        <h3 className="flex justify-between font-semibold">
          {t('match')} · {t(job.fit)}
          <span className="font-mono">{job.score}/100</span>
        </h3>
        <div className="my-3 h-1 rounded-full bg-line">
          <div className="h-full rounded-full bg-ink" style={{ width: job.score + '%' }} />
        </div>
        <p>{job.reason}</p>
      </section>
      <h3 className="mt-6 mb-2 font-semibold">
        {t('sources')} ({job.sources.length})
      </h3>
      {job.sources.map((s) => (
        <a
          key={s.url}
          href={s.url}
          title={s.url}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-between gap-3 border-b border-line py-2 hover:underline"
        >
          <span>
            Facebook · {s.group.split('/').filter(Boolean).at(-1)}
            <small className="block text-subtle">
              {t('seen')} · {new Date(s.firstSeenAt).toLocaleString(i18n.language)}
            </small>
          </span>
          <ArrowUpRight size={16} />
        </a>
      ))}
      {job.related.length > 0 && (
        <>
          <h3 className="mt-6 font-semibold">{t('related')}</h3>
          {job.related.map((r) => (
            <button
              key={r.id}
              className="flex w-full justify-between gap-3 py-2 text-left hover:underline"
              onClick={() => select(r.id)}
            >
              {r.title}
              <span className="font-mono">{r.score}</span>
            </button>
          ))}
        </>
      )}
      <h3 className="mt-6 mb-2 font-semibold">{t('body')}</h3>
      <p className="whitespace-pre-wrap">{job.body}</p>
    </>
  );
}
export function DiscoverJobs({ preferences, account }: { preferences: ReactNode; account: string }) {
  const { t } = useTranslation();
  const [filters, setFilters] = useState({ q: '', view: 'recommended', sort: 'priority' });
  const [pages, setPages] = useState<string[]>([]);
  const [selected, select] = useState('');
  function change(next: Partial<typeof filters>) {
    setFilters({ ...filters, ...next });
    setPages([]);
    select('');
  }
  const cursor = pages.at(-1);
  const query = new URLSearchParams(filters);
  if (cursor) query.set('cursor', cursor);
  const path = '?' + query.toString();
  const list = useQuery({
    queryKey: ['jobs', account, path],
    queryFn: async ({ signal }) => listResult.parse(await read(path, signal)),
  });
  const data = list.data;
  const id = selected || data?.items[0]?.id;
  const next = data?.nextCursor;
  const reset = () => change({ q: '', view: 'recommended', sort: 'priority' });
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-2 font-semibold tracking-tight sm:text-lg">
            <Layers size={22} />
            Jobs Finder
          </div>
          {preferences}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
        <div className={selected ? 'hidden md:block' : ''}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t('discover')}</h1>
            {data && (
              <span className="flex items-center gap-2 text-xs text-subtle">
                <span
                  className={
                    'size-2 rounded-full ' +
                    (data.dataset === 'local' ? 'bg-emerald-500' : 'bg-amber-500')
                  }
                />
                {t(data.dataset)}
              </span>
            )}
          </div>
          <div className="my-5 flex flex-wrap items-center justify-between gap-3 text-sm">
            <nav className="flex flex-wrap gap-1">
              {['recommended', 'all', 'needs-info'].map((v) => (
                <button
                  key={v}
                  className="rounded-lg px-2 py-2 font-medium text-subtle aria-pressed:bg-ink aria-pressed:text-surface sm:px-3"
                  aria-pressed={v === filters.view}
                  onClick={() => change({ view: v })}
                >
                  {t(v)}
                </button>
              ))}
            </nav>
            <div className="flex flex-1 flex-wrap gap-2 sm:flex-none">
              <label className="flex h-10 min-w-44 flex-1 items-center gap-2 rounded-lg border border-line px-3 text-subtle sm:w-72">
                <Search size={16} />
                <input
                  type="search"
                  className="min-w-0 flex-1 text-ink"
                  aria-label={t('search')}
                  placeholder={t('search')}
                  maxLength={120}
                  value={filters.q}
                  onChange={(e) => change({ q: e.target.value })}
                />
                {filters.q && (
                  <button aria-label={t('reset')} onClick={() => change({ q: '' })}>
                    <X size={15} />
                  </button>
                )}
              </label>
              <select
                aria-label={t('sort')}
                className="h-10 rounded-lg border border-line px-2"
                value={filters.sort}
                onChange={(e) => change({ sort: e.target.value })}
              >
                {['priority', 'score', 'newest'].map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
        {list.isError ? (
          <div role="alert">
            {t('error')}{' '}
            <button
              className="underline"
              onClick={() => {
                change({});
                void list.refetch();
              }}
            >
              {t('retry')}
            </button>
          </div>
        ) : !data ? (
          <p>{t('loading')}…</p>
        ) : !id ? (
          <div className="rounded-xl border border-line p-12 text-center">
            {t('empty')}{' '}
            <button onClick={reset} className="underline">
              {t('clear')}
            </button>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-line text-sm [overflow-wrap:anywhere] md:grid md:h-[max(460px,calc(100dvh-240px))] md:grid-cols-[38%_1fr]">
            <section
              className={
                'min-h-0 flex-col border-line md:flex md:border-r ' + (selected ? 'hidden' : 'flex')
              }
            >
              <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs text-subtle">
                <span aria-live="polite">
                  {t('roles')} · {pages.length * 20 + 1}–{pages.length * 20 + data.items.length} /{' '}
                  {data.total}
                </span>
                <div className="flex gap-2">
                  <button
                    className="rounded-md border border-line p-1 disabled:opacity-30"
                    aria-label={t('prev')}
                    disabled={!cursor}
                    onClick={() => {
                      select('');
                      setPages(pages.slice(0, -1));
                    }}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    className="rounded-md border border-line p-1 disabled:opacity-30"
                    aria-label={t('next')}
                    disabled={!next}
                    onClick={() => {
                      if (next) {
                        select('');
                        setPages([...pages, next]);
                      }
                    }}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
              <div key={path} className="divide-y divide-line md:overflow-y-auto">
                {data.items.map((j) => (
                  <button
                    key={j.id}
                    className="block w-full border-l-2 border-transparent p-4 text-left hover:bg-muted md:aria-pressed:border-ink md:aria-pressed:bg-muted"
                    aria-pressed={j.id === id}
                    onClick={() => select(j.id)}
                  >
                    <strong className="block font-semibold">{j.title}</strong>
                    <span className="mt-1 mb-3 block text-xs text-subtle">
                      {j.location || t('unknown')}
                    </span>
                    <span className="flex items-center justify-between">
                      <Fit job={j} />
                      <span className="flex items-center gap-1 text-xs text-subtle">
                        <Link2 size={14} />
                        {j.sourceCount}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
            <article
              key={id}
              className={
                'min-w-0 p-5 leading-relaxed md:block md:overflow-y-auto md:p-7 ' +
                (selected ? '' : 'hidden')
              }
            >
              <button className="mb-5 flex items-center gap-2 md:hidden" onClick={() => select('')}>
                <ArrowLeft size={16} />
                {t('back')}
              </button>
              <Details id={id} snapshot={account + ':' + data.snapshot} select={select} />
            </article>
          </div>
        )}
      </main>
    </>
  );
}
