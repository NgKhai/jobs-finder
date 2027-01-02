import { DuplicateReview } from './DuplicateReview';
import { Apply } from './Career';
import { useNavigate } from 'react-router-dom';
import { Analysis } from './Cloud';
import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Columns2,
  LayoutGrid,
  Table2,
  Bookmark,
  Search,
  Link2,
  X,
  MapPin,
} from 'lucide-react';
import { JobTools, FiltersPanel, type Filters } from './JobTools';
import type { Settings } from '@jobs/contracts';
import { jobsPath } from '@jobs/shared';
import { boardOrigins, mailProvider, listResult, detailResult, type Listing } from '@jobs/contracts';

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
  onRemove,
}: {
  id: string;
  snapshot: string;
  select: (id: string) => void;
  onRemove: (action: 'hidden' | 'saved' | 'read') => void;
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
      <p className="my-2 text-sm">
        {[job.employer, job.seniority, job.workMode, job.salary].filter(Boolean).join(' · ')}
      </p>
      {job.postedAt && (
        <p>
          {t('posted')} · {job.postedAt.slice(0, 10)}
        </p>
      )}
      {job.expiresAt && (
        <p>
          {t('deadline')} · {new Date(job.expiresAt).toLocaleString()}
        </p>
      )}
      {job.members?.map((m) => (
        <button key={m.id} className="control" onClick={() => select(m.id)}>
          {t('merged')} · {m.title}
        </button>
      ))}
      <Apply id={job.id} />
      <JobTools job={job} onRemove={onRemove} />
      <Analysis id={job.id} />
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
            {mailProvider.options.some((p) => boardOrigins[p] === s.group) ? 'Job Alert · ' : ''}
            {s.group.includes('facebook.com/')
              ? 'Facebook · ' + s.group.split('/').filter(Boolean).at(-1)
              : s.group.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '')}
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
export function DiscoverJobs({
  saved,
  account,
  layout,
  setLayout,
  initial,
}: {
  saved: boolean;
  account: string;
  layout: Settings['layout'];
  setLayout: (v: Settings['layout']) => void;
  initial: string;
}) {
  const { t } = useTranslation();
  if (!/^[0-9a-f]{64}$/.test(initial)) initial = '';
  const runId = new URLSearchParams(window.location.search).get('runId');
  const defaults = { q: '', view: saved ? 'saved' : 'recommended', sort: 'priority' };
  const [filters, setFilters] = useState<Filters>(
    initial || runId ? { ...defaults, view: 'all' } : defaults,
  );
  const [pages, setPages] = useState<string[]>([]);
  const navigate = useNavigate();
  const [selected, select] = useState(initial);
  const scroll = useRef(0);
  const search = useRef<HTMLInputElement>(null);
  const split = layout === 'split';
  const focus = (id: string) => {
    if (!selected) scroll.current = window.scrollY;
    select(id);
    if (!id) requestAnimationFrame(() => window.scrollTo(0, scroll.current));
    else if (!split || window.innerWidth < 768) window.scrollTo(0, 0);
  };
  function change(next: Partial<Filters>) {
    const updated = { ...filters };
    for (const [k, v] of Object.entries(next)) {
      if (v || k === 'q') updated[k] = v ?? '';
      else delete updated[k];
    }
    if (updated.view === 'recommended' && next.deadline === 'expired') updated.view = 'all';
    if (next.view === 'recommended') delete updated.deadline;
    setFilters(updated);
    setPages([]);
    select('');
  }
  const cursor = pages.at(-1);
  const query = new URLSearchParams(filters);
  if (runId) query.set('runId', runId);
  if (cursor) query.set('cursor', cursor);
  const path = '?' + query.toString();
  const list = useQuery({
    queryKey: ['jobs', account, path],
    queryFn: async ({ signal }) => listResult.parse(await read(path, signal)),
  });
  const data = list.data;
  const id = selected || data?.items[0]?.id;
  const next = data?.nextCursor;
  const reset = () => {
    setFilters(defaults);
    setPages([]);
    select('');
  };
  function onRemove(action: 'hidden' | 'read' | 'saved') {
    if (
      (action === 'hidden' && filters.view !== 'saved') ||
      (action === 'read' && filters.read) ||
      (action === 'saved' && (filters.saved || filters.view === 'saved'))
    ) {
      select('');
      setPages([]);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return;
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        (e.target as Element).closest('input,textarea,select,[contenteditable]')
      )
        return;
      if (e.key.toLowerCase() === 'a' && id && !e.repeat) {
        e.preventDefault();
        navigate('/app/applications?jobId=' + id + '&new=1');
        return;
      }
      if (e.key === '/') {
        e.preventDefault();
        focus('');
        requestAnimationFrame(() => search.current?.focus());
      }
      if (e.key === 'Escape') focus('');
      if (!data || !['j', 'k'].includes(e.key)) return;
      const index = data.items.findIndex((x) => x.id === id);
      const target = data.items[Math.max(0, index + (e.key === 'j' ? 1 : -1))];
      if (target) {
        focus(target.id);
        document.getElementById('role-' + target.id)?.scrollIntoView({ block: 'nearest' });
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <>
      <div className={selected ? (split ? 'hidden md:block' : 'hidden') : ''}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {t(saved ? 'saved' : 'discover')}
          </h1>
          {data && (
            <span className="flex items-center gap-2 text-xs text-subtle">
              <span
                className={
                  'size-2 rounded-full ' + (data.dataset === 'local' ? 'bg-emerald-500' : 'bg-amber-500')
                }
              />
              {t(data.dataset)}
            </span>
          )}
        </div>
        <div className="my-5 flex flex-wrap items-center justify-between gap-3 text-sm">
          <nav className="flex flex-wrap gap-1">
            {(saved ? ['saved'] : ['recommended', 'all', 'needs-info', 'hidden']).map((v) => (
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
          {!saved && <DuplicateReview account={account} reset={() => change({})} />}
          <div className="flex flex-1 flex-wrap gap-2 sm:flex-none">
            <label className="flex h-10 min-w-52 flex-1 items-center gap-2 rounded-lg border border-line px-3 text-subtle sm:w-72">
              <Search size={16} />
              <input
                ref={search}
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
        <div className="relative">
          <div className="min-w-0">
            <FiltersPanel filters={filters} change={change} reset={reset} />
          </div>
          <div className="absolute top-0 right-0 flex gap-1">
            {(
              [
                ['split', Columns2],
                ['table', Table2],
                ['cards', LayoutGrid],
              ] as const
            ).map(([k, Icon]) => (
              <button
                className="control"
                key={k}
                title={t(k)}
                aria-label={t(k)}
                aria-pressed={layout === k}
                onClick={() => {
                  setLayout(k);
                  select('');
                }}
              >
                <Icon size={16} />
              </button>
            ))}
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
        <div className="panel animate-pulse bg-muted h-40">{t('loading')}…</div>
      ) : !id ? (
        <div className="rounded-xl border border-line p-12 text-center">
          {t('empty')}{' '}
          <button onClick={reset} className="underline">
            {t('clear')}
          </button>
        </div>
      ) : (
        <div
          className={
            'overflow-hidden rounded-xl border border-line text-sm [overflow-wrap:anywhere] ' +
            (split
              ? 'md:grid md:h-[max(460px,calc(100dvh-310px))] md:grid-cols-[38%_minmax(0,1fr)]'
              : '')
          }
        >
          <section
            className={
              'min-h-0 min-w-0 flex-col border-line ' +
              (split ? 'md:flex md:border-r ' : '') +
              (selected ? 'hidden' : 'flex')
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
            {layout === 'table' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[700px]">
                  <thead className="bg-muted text-xs text-subtle">
                    <tr>
                      {['title', 'location', 'experience', 'skills', 'match', 'seen'].map((k) => (
                        <th className="p-3" key={k}>
                          {t(k)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((j) => (
                      <tr key={j.id} className="border-t border-line hover:bg-muted">
                        <td className="p-3">
                          <button
                            id={'role-' + j.id}
                            className="font-semibold text-left hover:underline"
                            onClick={() => focus(j.id)}
                          >
                            {j.saved ? '★ ' : ''}
                            {j.title}
                            <span className="block text-xs font-normal text-subtle">
                              {[
                                j.employer,
                                j.inactive && t('expired'),
                                j.merged && t('merged'),
                                j.suspected && t('suspected'),
                                j.sourceCount > 1 && t('sources') + ' × ' + j.sourceCount,
                                j.expiresAt &&
                                  t('deadline') + ' ' + new Date(j.expiresAt).toLocaleDateString(),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          </button>
                        </td>
                        {[j.location, j.experience, j.skills].map((v, i) => (
                          <td key={i} className="p-3 max-w-52">
                            {v || t('unknown')}
                          </td>
                        ))}
                        <td className="p-3">
                          <Fit job={j} />
                        </td>
                        <td className="p-3 whitespace-nowrap">{j.firstSeenAt.slice(0, 10)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div
                key={path}
                className={layout === 'cards' ? 'cards' : 'divide-y divide-line md:overflow-y-auto'}
              >
                {data.items.map((j) => (
                  <button
                    key={j.id}
                    className="block w-full border-l-2 border-transparent p-4 text-left hover:bg-muted md:aria-pressed:border-l-ink md:aria-pressed:bg-muted"
                    aria-pressed={j.id === id}
                    id={'role-' + j.id}
                    onClick={() => focus(j.id)}
                  >
                    <strong
                      className={'block ' + (j.read ? 'font-normal text-subtle' : 'font-semibold')}
                    >
                      {j.saved && <Bookmark className="inline mr-2" size={13} fill="currentColor" />}
                      {j.title}
                      <span className="block text-xs font-normal text-subtle">
                        {[
                          j.employer,
                          j.inactive && t('expired'),
                          j.merged && t('merged'),
                          j.suspected && t('suspected'),
                          j.sourceCount > 1 && t('sources') + ' × ' + j.sourceCount,
                          j.expiresAt &&
                            t('deadline') + ' ' + new Date(j.expiresAt).toLocaleDateString(),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </strong>
                    {layout === 'cards' && (
                      <span className="block text-xs text-subtle line-clamp-2 my-2">
                        {j.skills || t('unknown')}
                      </span>
                    )}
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
            )}
          </section>
          {(split || selected) && (
            <article
              key={id}
              className={
                'min-w-0 p-5 leading-relaxed md:p-7 ' +
                (split ? 'md:block md:overflow-y-auto ' : '') +
                (selected ? '' : 'hidden')
              }
            >
              <button
                className={'mb-5 flex items-center gap-2 ' + (split ? 'md:hidden' : '')}
                onClick={() => focus('')}
              >
                <ArrowLeft size={16} />
                {t('back')}
              </button>
              <Details
                id={id}
                snapshot={account + ':' + data.snapshot}
                select={focus}
                onRemove={onRemove}
              />
            </article>
          )}
        </div>
      )}
    </>
  );
}
