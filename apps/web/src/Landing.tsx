import {
  ArrowUpRight,
  ArrowRight,
  Layers,
  MonitorDown,
  Orbit,
  Search,
  Bookmark,
  Check,
  Boxes,
  Wind,
  Feather,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { sampleJobs } from './demo';
import type { ReactNode } from 'react';

const repo = 'https://github.com/NgKhai/jobs-finder';
export function Landing({ preferences }: { preferences: ReactNode }) {
  const { t, i18n } = useTranslation();
  const tx = (en: string, vi: string) => (i18n.language === 'vi' ? vi : en);
  const job = sampleJobs[0]!;
  const icons = [Orbit, Boxes, Wind, Feather];
  return (
    <div className="workspace mx-auto max-w-6xl px-5 sm:px-9">
      <header className="row border-b border-line py-5">
        <strong className="flex items-center gap-2 tracking-tight">
          <Layers />
          Jobs Finder
        </strong>
        <div className="row">
          {preferences}
          <a className="control" href="/login">
            {tx('Sign in', 'Đăng nhập')} <ArrowUpRight size={15} />
          </a>
        </div>
      </header>
      <main>
        <section className="grid items-center gap-12 py-16 lg:grid-cols-[.85fr_1.15fr] lg:py-28">
          <div>
            <p className="mb-5 font-mono text-xs uppercase tracking-widest text-subtle">
              Windows x64 &nbsp; / &nbsp; Web
            </p>
            <h1 className="!text-5xl sm:!text-6xl !tracking-[-0.055em] !leading-[1.04] text-balance">
              {tx('Find the jobs that fit your CV.', 'Tìm việc phù hợp với CV của bạn.')}
            </h1>
            <p className="my-6 max-w-md text-lg leading-relaxed text-subtle">
              {tx(
                'Scan your Facebook groups in one click. Review matches, save roles and track which resume you sent.',
                'Quét các nhóm Facebook trong một lần bấm. Xem mức độ phù hợp, lưu vị trí và theo dõi từng bản CV đã gửi.',
              )}
            </p>
            <div className="flex flex-wrap gap-3">
              <a href="/demo" className="primary !px-5 !py-3">
                {t('tryDemo')} <ArrowRight size={17} />
              </a>
              <a className="control" href={repo + '/releases'}>
                <MonitorDown size={17} /> {tx('Windows releases', 'Bản phát hành Windows')}
              </a>
            </div>
            <p className="mt-4 text-xs text-subtle">
              {tx(
                'Demo uses sample data. Personal workspaces are invite only.',
                'Demo dùng dữ liệu mẫu. Không gian cá nhân cần lời mời.',
              )}
            </p>
          </div>
          <figure className="min-w-0 rounded-2xl border border-line bg-muted p-3 sm:p-6">
            <figcaption className="mb-4 flex justify-between text-xs text-subtle">
              <span>Jobs Finder / {t('discover')}</span>
              <span>{t('fixture')}</span>
            </figcaption>
            <div className="rounded-xl border border-line bg-surface shadow-sm">
              <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm text-subtle">
                <Search size={15} />
                {t('search')}
              </div>
              <div className="grid sm:grid-cols-[42%_1fr]">
                <div className="hidden border-r border-line sm:block">
                  {icons.map((Icon, i) => {
                    const item = sampleJobs[i]!;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center gap-2 border-b border-line p-3 text-xs first:border-l-2 first:border-l-ink first:bg-muted"
                      >
                        <Icon size={17} />
                        <div className="flex-1">
                          <b>{item.title}</b>
                          <div className="mt-1 text-subtle">{item.company}</div>
                        </div>
                        <span className="font-mono">{item.score}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-2 text-sm">
                    <Orbit size={30} className="rounded-lg bg-ink p-1.5 text-surface" />
                    {job.company}
                    <Bookmark size={16} className="ml-auto" />
                  </div>
                  <p className="mt-6 text-2xl font-semibold leading-tight tracking-tight">{job.title}</p>
                  <p className="mt-2 text-sm text-subtle">{job.location}</p>
                  <div className="my-5 rounded-lg border border-line bg-muted p-3">
                    <div className="row text-xs">
                      {t('match')}
                      <b className="font-mono">{job.score}/100</b>
                    </div>
                    <div className="mt-3 h-1 rounded bg-line">
                      <div className="h-full rounded bg-ink" style={{ width: job.score + '%' }} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {job.skills.map((s) => (
                      <span className="flex items-center gap-1 text-xs" key={s}>
                        <Check size={13} />
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </figure>
        </section>
        <section className="grid gap-8 border-y border-line py-10 md:grid-cols-3">
          {[
            [
              tx('Collect once', 'Thu thập'),
              tx(
                'The Windows agent uses your Edge session. You choose when to scan.',
                'Agent dùng phiên Edge trên máy bạn. Bạn chọn thời điểm quét.',
              ),
            ],
            [
              tx('Review the match', 'Xem kết quả'),
              tx(
                'Codex CLI compares new listings with your profile and explains the score.',
                'Codex CLI đối chiếu tin mới với hồ sơ và giải thích điểm phù hợp.',
              ),
            ],
            [
              tx('Track applications', 'Theo dõi ứng tuyển'),
              tx(
                'Submit on the original site, then record the date, PDF version and outcome.',
                'Tự nộp tại nguồn, sau đó lưu ngày gửi, phiên bản PDF và kết quả.',
              ),
            ],
          ].map(([title, body], i) => (
            <article key={title}>
              <span className="text-xs font-mono text-subtle">0{i + 1}</span>
              <h2 className="mt-3 text-lg font-semibold tracking-tight">{title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-subtle">{body}</p>
            </article>
          ))}
        </section>
      </main>
      <footer className="row py-7 text-sm text-subtle">
        <span>React · Tauri · Cloudflare Workers · D1</span>
        <a href={repo} className="flex items-center gap-1">
          GitHub <ArrowUpRight size={15} />
        </a>
      </footer>
    </div>
  );
}
