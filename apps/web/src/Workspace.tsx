import { Resumes, Applications, Apply } from './Career';
import { FileText, BriefcaseBusiness } from 'lucide-react';
import { Analysis, AgentHeader, CloudPage, cloudPages } from './Cloud';
import { useState, useEffect, type ReactNode } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bookmark,
  Compass,
  LayoutDashboard,
  Settings2,
  SlidersHorizontal,
  Layers,
  FilePlus2,
  Plus,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Globe,
  Monitor,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import {
  importList,
  overviewSchema,
  prefsSchema,
  settingsSchema,
  type Prefs,
  type Settings,
} from '@jobs/contracts';
import { api, useWrite } from './work';
import { DiscoverJobs } from './DiscoverJobs';

function Overview({ account }: { account: string }) {
  const { t } = useTranslation();
  const [days, setDays] = useState('all');
  const q = useQuery({
    queryKey: ['overview', account, days],
    queryFn: async () => overviewSchema.parse(await api('overview?days=' + days)),
  });
  const d = q.data;
  if (!d) return <Status error={q.isError} />;
  return (
    <section>
      <div className="row">
        <h1>{t('overview')}</h1>
        <select
          className="control"
          aria-label={t('period')}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        >
          {['all', '7', '30', '90'].map((v) => (
            <option value={v} key={v}>
              {v === 'all' ? t('anytime') : v + ' ' + t('days')}
            </option>
          ))}
        </select>
      </div>
      <p className="my-4 text-sm text-subtle">
        {t('updated')} · {d.updated ? d.updated + ' UTC' : t('emptyStats')}
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {(['posts', 'roles', 'recommended', 'missing', 'saved', 'hidden'] as const).map((k) => (
          <div key={k} className="panel">
            <span className="text-xs text-subtle">
              {t(k === 'posts' && days !== 'all' ? 'postCount' : k)}
            </span>
            <strong className="block mt-2 text-3xl tracking-tight font-medium">{d[k]}</strong>
          </div>
        ))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {(['latest', 'recent'] as const).map((k) => (
          <div key={k} className="panel">
            <h2>{t(k)}</h2>
            {!d[k].length && t('emptyStats')}
            {d[k].map((j) => (
              <Link
                className="row border-b border-line py-3 last:border-0 hover:underline"
                key={j.id}
                to={'/app/discover?job=' + j.id}
              >
                {j.title}
                <span className="font-mono">{j.score}</span>
              </Link>
            ))}
          </div>
        ))}
        {(['timeline', 'distribution', 'skills', 'locations'] as const).map((k) => (
          <div className="panel" key={k}>
            <h2>{t(k)}</h2>
            {!d[k].length && t('emptyStats')}
            {d[k].map((r) => (
              <div className="mt-3" key={r.label}>
                <div className="row">
                  <span>{k === 'distribution' || r.label === 'unknown' ? t(r.label) : r.label}</span>
                  <span className="font-mono">{r.count}</span>
                </div>
                <div className="mt-1 h-1.5 rounded-md bg-muted">
                  <div
                    className="h-full rounded-md bg-ink"
                    style={{ width: (100 * r.count) / Math.max(...d[k].map((x) => x.count)) + '%' }}
                  />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
function Status({ error }: { error: boolean }) {
  const { t } = useTranslation();
  return error ? (
    <button role="alert" onClick={() => window.location.reload()}>
      {t('offline')} · {t('retry')}
    </button>
  ) : (
    <div className="panel animate-pulse">{t('loading')}…</div>
  );
}
function PreferencesForm({ initial }: { initial: Prefs }) {
  const [form, set] = useState(initial);
  const { t } = useTranslation();
  const w = useWrite();
  function move(from: number, to: number) {
    if (!Number.isInteger(from) || !form.order[from] || !form.order[to]) return;
    const order = [...form.order];
    order.splice(to, 0, order.splice(from, 1)[0]!);
    set({ ...form, order });
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        w.mutate({ path: 'preferences', method: 'PUT', body: form });
      }}
    >
      <h1>{t('prefs')}</h1>
      <p className="my-4 text-subtle">
        {t('revision')} {initial.revision} · {t('future')}
      </p>
      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <div className="panel grid gap-4 md:grid-cols-2">
          {(
            [
              'titles',
              'technologies',
              'avoid',
              'experience',
              'location',
              'mode',
              'contract',
              'salary',
              'required',
              'preferred',
            ] as const
          ).map((k) => (
            <label key={k}>
              {t(k)}
              <input
                className="control mt-1 w-full"
                maxLength={500}
                value={form[k]}
                onChange={(e) => set({ ...form, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="panel">
          <h2>{t('order')}</h2>
          {form.order.map((k, i) => (
            <div
              key={k}
              draggable
              onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i))}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                move(Number(e.dataTransfer.getData('text/plain')), i);
              }}
              className="flex gap-2 py-2 items-center border-b border-line"
            >
              <GripVertical size={15} className="cursor-grab text-subtle" />
              <span className="flex-1">{t(k)}</span>
              {[-1, 1].map((n) => (
                <button
                  type="button"
                  key={n}
                  disabled={!form.order[i + n]}
                  className="p-1 disabled:opacity-20"
                  aria-label={t(n === 1 ? 'down' : 'up') + ' ' + t(k)}
                  onClick={() => move(i, i + n)}
                >
                  {n === 1 ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <button className="primary mt-4" disabled={w.isPending}>
        {t('saveEdit')}
      </button>
      {w.notice && (
        <span className="toast" role="status">
          {w.notice}
        </span>
      )}
    </form>
  );
}
function PreferencesPage({ account }: { account: string }) {
  const q = useQuery({
    queryKey: ['prefs', account],
    queryFn: async () => prefsSchema.parse(await api('preferences')),
  });
  return q.data ? (
    <PreferencesForm key={q.data.revision} initial={q.data} />
  ) : (
    <Status error={q.isError} />
  );
}
function Imports({ account }: { account: string }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ['imports', account],
    queryFn: async () => importList.parse(await api('imports')),
  });
  const w = useWrite();
  return (
    <section>
      <h1>{t('imports')}</h1>
      <div className="grid mt-5 gap-4 lg:grid-cols-2">
        <form
          className="panel space-y-4 self-start"
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const data = new FormData(form);
            w.mutate(
              {
                path: 'jobs/import',
                method: 'POST',
                body: { url: data.get('url') || null, body: data.get('body'), notes: data.get('notes') },
              },
              { onSuccess: () => form.reset() },
            );
          }}
        >
          <h2>{t('add')}</h2>
          <label className="block">
            {t('url')}
            <input
              name="url"
              type="url"
              pattern="https://.*"
              maxLength={2048}
              className="control w-full"
            />
          </label>
          <label className="block">
            {t('body')}
            <textarea className="control w-full" required name="body" rows={10} maxLength={30000} />
          </label>
          <label className="block">
            {t('notes')}
            <textarea className="control w-full" name="notes" maxLength={4000} />
          </label>
          <button disabled={w.isPending} className="primary">
            {t('add')}
          </button>
          {w.notice && (
            <span className="toast" role="status">
              {w.notice}
            </span>
          )}
        </form>
        <div className="space-y-3">
          {!q.data ? (
            <Status error={q.isError} />
          ) : !q.data.length ? (
            <p className="panel">{t('emptyStats')}</p>
          ) : (
            q.data.map((x) => (
              <details className="panel" key={x.id}>
                <summary className="cursor-pointer">
                  <span className="font-medium">{x.body.slice(0, 90)}</span>
                  <small className="block mt-2 text-subtle">{x.created_at} UTC</small>
                </summary>
                <p className="my-4 whitespace-pre-wrap">{x.body}</p>
                <p>{x.notes}</p>
                <Apply id={x.id} />
                <Analysis id={x.id} />
                {x.url && (
                  <a className="underline" href={x.url} target="_blank" rel="noreferrer">
                    {t('source')}
                  </a>
                )}
              </details>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
const pages = [
  ['overview', LayoutDashboard],
  ['discover', Compass],
  ['saved', Bookmark],
  ['imports', FilePlus2],
  ['resumes', FileText],
  ['applications', BriefcaseBusiness],
  ...cloudPages,
  ['preferences', SlidersHorizontal],
  ['settings', Settings2],
] as const;
export function Workspace({ account, logout }: { account: string; logout: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { pathname, search } = useLocation();
  const page = pathname.split('/')[2] ?? 'discover';
  const q = useQuery({
    queryKey: ['settings', account],
    queryFn: async () => settingsSchema.parse(await api('settings')),
  });
  const w = useWrite();
  const data = q.data;
  const layout =
    data?.revision === 0 && window.matchMedia('(max-width: 767px)').matches ? 'cards' : data?.layout;
  useEffect(() => {
    if (!data) return;
    void i18n.changeLanguage(data.language);
    document.documentElement.lang = data.language;
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      document.documentElement.dataset.theme =
        data.theme === 'system' ? (media.matches ? 'dark' : 'light') : data.theme;
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [data, i18n]);
  if (!data) return <Status error={q.isError} />;
  const change = (patch: Partial<Settings>) =>
    w.mutate({ path: 'settings', method: 'PATCH', body: { ...data, layout, ...patch } });
  return (
    <div className="workspace min-h-screen text-sm">
      <header className="border-b border-line">
        <div className="mx-auto max-w-[1680px] px-4 lg:px-7 min-h-16 row py-2">
          <Link
            className="inline-flex gap-2 font-semibold text-base tracking-tight items-center"
            to="/app/discover"
          >
            <Layers size={21} />
            Jobs Finder
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <AgentHeader />
            <Globe size={15} />
            <select
              aria-label={t('language')}
              disabled={w.isPending}
              value={data.language}
              onChange={(e) => change({ language: e.target.value as Settings['language'] })}
            >
              <option value="en">EN</option>
              <option value="vi">VI</option>
            </select>
            <Monitor size={15} />
            <select
              disabled={w.isPending}
              aria-label={t('theme')}
              value={data.theme}
              onChange={(e) => change({ theme: e.target.value as Settings['theme'] })}
            >
              {['system', 'light', 'dark'].map((x) => (
                <option key={x} value={x}>
                  {t(x)}
                </option>
              ))}
            </select>
            {logout}
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-[1680px] lg:grid lg:grid-cols-[200px_minmax(0,1fr)]">
        <aside className="flex overflow-x-auto items-start gap-1 p-3 lg:py-7 lg:px-4 lg:flex-col border-b border-line lg:border-b-0 lg:border-r lg:min-h-[calc(100vh-64px)]">
          {pages.map(([route, Icon]) => (
            <NavLink
              className="px-3 py-2.5 text-subtle flex rounded-lg items-center gap-2 whitespace-nowrap hover:bg-muted lg:w-full aria-[current]:bg-muted aria-[current]:text-ink aria-[current]:font-medium"
              key={route}
              to={'/app/' + route}
            >
              <Icon size={16} />
              {t(route === 'sources' ? 'manageSources' : route === 'preferences' ? 'prefs' : route)}
            </NavLink>
          ))}
          <Link className="primary whitespace-nowrap mt-0 lg:mt-5 lg:w-full" to="/app/imports">
            <Plus size={15} />
            {t('add')}
          </Link>
        </aside>
        <main className="min-w-0 px-4 py-5 lg:px-7 lg:py-7">
          {page === 'resumes' ? (
            <Resumes />
          ) : page === 'applications' ? (
            <Applications />
          ) : cloudPages.some(([key]) => key === page) ? (
            <CloudPage page={page} />
          ) : page === 'overview' ? (
            <Overview account={account} />
          ) : page === 'preferences' ? (
            <PreferencesPage account={account} />
          ) : page === 'imports' ? (
            <Imports account={account} />
          ) : page === 'settings' ? (
            <section className="panel">
              <h1>{t('settings')}</h1>
              <div className="my-5 grid gap-3 max-w-sm">
                {(['language', 'theme', 'layout'] as const).map((k) => (
                  <label key={k} className="row">
                    {t(k)}
                    <select
                      className="control"
                      disabled={w.isPending}
                      value={k === 'layout' ? layout : data[k]}
                      onChange={(e) => change({ [k]: e.target.value })}
                    >
                      {{
                        language: ['en', 'vi'],
                        theme: ['system', 'light', 'dark'],
                        layout: ['split', 'table', 'cards'],
                      }[k].map((v) => (
                        <option value={v} key={v}>
                          {k === 'language' ? v.toUpperCase() : t(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p>
                {t('shortcuts')} · J/K {t('move')} · S {t('save')} · H {t('hide')} · O {t('source')} · /{' '}
                {t('search')} · Esc {t('close')}
              </p>
            </section>
          ) : (
            <DiscoverJobs
              key={pathname + search}
              account={account}
              initial={new URLSearchParams(search).get('job') ?? ''}
              saved={page === 'saved'}
              layout={layout ?? 'split'}
              setLayout={(layout) => change({ layout })}
            />
          )}
        </main>
      </div>
      {w.notice && (
        <div className="toast" role="status">
          {w.notice}
        </div>
      )}
    </div>
  );
}
