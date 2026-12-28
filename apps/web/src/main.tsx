import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  Bookmark,
  Search,
  Layers,
  Monitor,
  Globe,
  MapPin,
  X,
  Orbit,
  Boxes,
  Wind,
  Feather,
  Layers2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import './i18n';
import { Button } from '@jobs/ui';
import { sampleJobs } from './demo';
import { sessionSchema } from '@jobs/contracts';
import './style.css';
import { Workspace } from './Workspace';
import { Landing } from './Landing';

const client = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30000 } } });
async function get(path: string): Promise<unknown> {
  const res = await fetch(path);
  if (!res.ok) throw Error(String(res.status));
  return res.json();
}
function Preferences() {
  const { t, i18n } = useTranslation();
  const [theme, setTheme] = useState(localStorage.getItem('demo.theme') ?? 'system');
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    };
    sync();
    localStorage.setItem('demo.theme', theme);
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [theme]);
  useEffect(() => {
    document.documentElement.lang = i18n.language;
    localStorage.setItem('demo.language', i18n.language);
  }, [i18n.language]);
  return (
    <div className="flex items-center gap-3 text-sm">
      <label className="flex items-center gap-1">
        <Globe size={15} />
        <select
          aria-label={t('language')}
          value={i18n.language}
          onChange={(e) => void i18n.changeLanguage(e.target.value)}
        >
          <option value="en">EN</option>
          <option value="vi">VI</option>
        </select>
      </label>
      <label className="flex items-center gap-1">
        <Monitor size={15} />
        <select aria-label={t('theme')} value={theme} onChange={(e) => setTheme(e.target.value)}>
          {(['system', 'light', 'dark'] as const).map((x) => (
            <option key={x} value={x}>
              {t(x)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
const logos: Record<string, typeof Orbit> = {
  'demo-01': Orbit,
  'demo-02': Boxes,
  'demo-03': Wind,
  'demo-04': Feather,
  'demo-05': Layers2,
};
function Discover() {
  const { t, i18n } = useTranslation();
  const tx = (en: string, vi: string) => (i18n.language === 'vi' ? vi : en);
  const tracked = useLocation().pathname === '/demo/applications';
  const [filter, setFilter] = useState('');
  const [applications, record] = useState<Record<string, string>>(() =>
    JSON.parse(localStorage.getItem('demo.applications') ?? '{}'),
  );
  function update(id: string, value: string) {
    const next = { ...applications, [id]: value };
    localStorage.setItem('demo.applications', JSON.stringify(next));
    record(next);
  }
  const skills = ['Node.js', 'PostgreSQL', 'REST', 'React', 'SQL', 'TypeScript'];
  const savedView = useLocation().pathname === '/demo/saved';

  const [search, setSearch] = useState('');
  const [selected, select] = useState('');
  const [saved, setSaved] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem('demo.saved') ?? '[]'),
  );
  function toggle(id: string) {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id];
    localStorage.setItem('demo.saved', JSON.stringify(next));
    setSaved(next);
  }
  const items = sampleJobs.filter(
    (j) =>
      (!savedView || saved.includes(j.id)) &&
      (!tracked || applications[j.id]) &&
      (!filter || (filter === 'remote' ? j.location === 'Remote' : j.score >= 80)) &&
      [j.company, j.title, j.location, ...j.skills]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const job = items.find((j) => j.id === selected) ?? items[0];
  const Logo = logos[job?.id ?? ''] ?? Layers;
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-8">
          <a href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
            <Layers size={24} strokeWidth={2.5} />
            Jobs Finder
            <span className="hidden rounded border border-line px-1.5 font-mono text-xs text-subtle sm:block">
              {t('demo')}
            </span>
          </a>
          <Preferences />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">{t('discover')}</h1>
          <span className="flex items-center gap-2 text-xs text-subtle">
            <span className="size-2 rounded-full bg-amber-500" />
            {t('fixture')}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-3 text-sm text-subtle">
          <p>
            {t('intro')} {tx('Changes stay in this browser.', 'Thay đổi chỉ lưu trên trình duyệt này.')}
          </p>
          <button
            className="underline"
            onClick={() => {
              for (const key of ['saved', 'applications', 'theme', 'language'])
                localStorage.removeItem('demo.' + key);
              window.location.replace('/demo');
            }}
          >
            {tx('Reset demo', 'Đặt lại bản mẫu')}
          </button>
        </div>
        <div className="mt-7 mb-4 flex flex-wrap items-center justify-between gap-3">
          <nav className="flex flex-wrap gap-1">
            {[
              ['/demo', 'all'],
              ['/demo/saved', 'saved'],
              ['/demo/applications', 'applications'],
            ].map(([url, key]) => (
              <NavLink
                key={key}
                className="rounded-lg px-3 py-2 text-sm font-medium text-subtle aria-[current=page]:bg-ink aria-[current=page]:text-surface"
                onClick={() => {
                  setSearch('');
                  setFilter('');
                  select('');
                }}
                to={url!}
                end
              >
                {t(key!)}
              </NavLink>
            ))}
          </nav>
          <select
            className="rounded-lg border border-line p-2 text-sm"
            aria-label={tx('Filter roles', 'Lọc vị trí')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">{tx('All matches', 'Mọi mức điểm')}</option>
            <option value="remote">Remote</option>
            <option value="strong">{tx('Score ≥ 80', 'Điểm ≥ 80')}</option>
          </select>
          <div className="flex h-10 w-full items-center gap-2 rounded-lg border border-line px-3 text-subtle sm:w-80">
            <Search size={16} />
            <input
              aria-label={t('search')}
              placeholder={t('search')}
              className="min-w-0 flex-1 text-sm text-ink"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button aria-label={t('reset')} onClick={() => setSearch('')}>
                <X size={16} />
              </button>
            )}
          </div>
        </div>
        {!job ? (
          <div className="rounded-xl border border-line p-12 text-center">{t('empty')}</div>
        ) : (
          <div className="grid overflow-hidden rounded-xl border border-line md:grid-cols-[38%_1fr]">
            <div className="order-2 divide-y divide-line border-line md:order-1 md:border-r">
              {items.map((item) => {
                const Icon = logos[item.id] ?? Layers;
                return (
                  <button
                    className="flex w-full items-center gap-3 border-l-2 border-l-transparent p-5 text-left hover:bg-muted aria-pressed:border-l-ink aria-pressed:bg-muted"
                    key={item.id}
                    aria-pressed={item.id === job.id}
                    onClick={() => select(item.id)}
                  >
                    <Icon size={23} />
                    <span className="flex-1">
                      <strong className="block text-sm font-semibold">{item.title}</strong>
                      <span className="text-xs text-subtle">
                        {item.company} · {item.location}
                      </span>
                    </span>
                    {saved.includes(item.id) && <Bookmark size={14} fill="currentColor" />}
                    {applications[item.id] && (
                      <span className="text-xs text-subtle">{applications[item.id]}</span>
                    )}
                    <span className="font-mono text-sm">{item.score}</span>
                  </button>
                );
              })}
            </div>
            <article className="order-1 min-w-0 border-line p-5 max-md:border-b md:order-2 sm:p-8">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3 font-medium">
                  <span className="rounded-xl bg-ink p-3 text-surface">
                    <Logo />
                  </span>
                  {job.company}
                </div>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label={t(saved.includes(job.id) ? 'remove' : 'save')}
                  aria-pressed={saved.includes(job.id)}
                  onClick={() => toggle(job.id)}
                >
                  <Bookmark size={17} fill={saved.includes(job.id) ? 'currentColor' : 'none'} />
                </Button>
              </div>
              <h2 className="mt-6 text-2xl font-semibold tracking-tight">{job.title}</h2>
              <div className="mt-2 flex items-center gap-1 text-sm text-subtle">
                <MapPin size={15} />
                {job.location}
              </div>
              <div className="my-6 rounded-lg border border-line bg-muted p-4">
                <div className="mb-3 flex justify-between text-sm font-medium">
                  {t('match')}
                  <span className="font-mono">{job.score}/100</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full bg-ink" style={{ width: job.score + '%' }} />
                </div>
              </div>
              <h3 className="text-sm font-semibold">{t('details')}</h3>
              <p className="mt-2 text-sm text-subtle">{job.summary}</p>
              <h3 className="mt-6 text-sm font-semibold">{t('skills')}</h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {job.skills.map((skill) => (
                  <span key={skill} className="rounded-md border border-line bg-muted px-2 py-1 text-xs">
                    {skill}
                  </span>
                ))}
              </div>
              <details className="mt-5 text-sm">
                <summary className="cursor-pointer font-medium">
                  {tx('Sample resume', 'CV mẫu')} · Linh / Fullstack v1
                </summary>
                <p className="my-2 text-subtle">{skills.join(' · ')}</p>
                <p>
                  {tx('Skills in common', 'Kỹ năng phù hợp')} ·{' '}
                  {job.skills.filter((x) => skills.includes(x)).join(', ') || '—'}
                </p>
                <p>
                  {tx('Check requirements', 'Cần kiểm tra')} ·{' '}
                  {job.skills.filter((x) => !skills.includes(x)).join(', ') || '—'}
                </p>
              </details>
              <label className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-5 text-sm">
                {tx('Demo application', 'Đơn mẫu')}
                <select
                  className="rounded-lg border border-line p-2"
                  value={applications[job.id] ?? ''}
                  onChange={(e) => update(job.id, e.target.value)}
                >
                  <option value="">{tx('Not tracked', 'Chưa theo dõi')}</option>
                  {Object.entries({
                    Draft: 'Nháp',
                    Applied: 'Đã gửi',
                    Interview: 'Phỏng vấn',
                    Offer: 'Đề nghị',
                    Rejected: 'Từ chối',
                  }).map(([en, vi]) => (
                    <option key={en} value={en}>
                      {tx(en, vi)}
                    </option>
                  ))}
                </select>
              </label>
              <p className="mt-2 text-xs text-subtle">
                {tx('Simulation only. No application is sent.', 'Chỉ mô phỏng. Không gửi hồ sơ.')}
              </p>
            </article>
          </div>
        )}
      </main>
    </>
  );
}
function Login() {
  const { t } = useTranslation();
  const denied = new URLSearchParams(useLocation().search).has('error');
  return (
    <main className="grid min-h-dvh place-items-center bg-muted p-4">
      <section className="w-full max-w-md rounded-2xl border border-line bg-surface p-7 shadow-sm sm:p-10">
        <div className="mb-10 flex items-center justify-between">
          <Layers size={28} />
          <Preferences />
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">Jobs Finder</h1>
        <p className="my-4 text-sm text-subtle">{t('invite')}</p>
        {denied && (
          <p role="alert" className="mb-4 rounded-lg bg-amber-500/15 p-3 text-sm">
            {t('denied')}
          </p>
        )}
        <a
          href="/api/v1/auth/google"
          className="block rounded-lg bg-ink p-3 text-center text-sm font-semibold text-surface"
        >
          {t('google')}
        </a>
        <a href="/demo" className="mt-5 block text-center text-sm underline">
          {t('tryDemo')}
        </a>
      </section>
    </main>
  );
}
function Dashboard() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const session = useQuery({
    queryKey: ['session'],
    queryFn: async () => sessionSchema.parse(await get('/api/v1/me')),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
  useEffect(() => {
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);
  async function logout() {
    try {
      const res = await fetch('/api/v1/auth/logout', {
        method: 'POST',
        headers: { 'X-Jobs-CSRF': 'logout' },
      });
      if (!res.ok) throw Error();
      client.clear();
      window.location.replace('/login');
    } catch {
      setFailed(true);
    }
  }
  if (session.isError && session.error.message === '401') return <Navigate replace to="/login" />;
  if (session.isError)
    return (
      <div role="alert" className="p-6">
        {t('offline')} <Button onClick={() => void session.refetch()}>{t('retry')}</Button>
      </div>
    );
  if (!session.data) return <p className="p-6">{t('loading')}…</p>;
  const user = session.data.mode === 'cloud' ? session.data.user : null;
  return (
    <>
      {failed && (
        <p className="p-2 text-center" role="alert">
          {t('logoutError')}
        </p>
      )}
      <Workspace
        key={user?.id ?? 'local'}
        account={user?.id ?? 'local'}
        logout={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {user && (
              <button
                title={user.email}
                className="rounded-lg border border-line px-2 py-1 text-xs"
                onClick={() => void logout()}
              >
                {t('logout')}
              </button>
            )}
          </div>
        }
      />
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing preferences={<Preferences />} />} />
        <Route path="/demo/*" element={<Discover />} />
        <Route path="/login" element={<Login />} />
        <Route path="/app/*" element={<Dashboard />} />
        <Route path="*" element={<Navigate to="/app/discover" replace />} />
      </Routes>
    </BrowserRouter>
  </QueryClientProvider>,
);
