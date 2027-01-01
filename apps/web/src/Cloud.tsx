import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Radio, Monitor, History, ChartNoAxesCombined, Bell, Play, ArrowUpRight } from 'lucide-react';
import { boardOrigins, mailProvider, type CommandKind } from '@jobs/contracts';
import { api, useWrite } from './work';

export const cloudPages = [
  ['sources', Radio],
  ['devices', Monitor],
  ['activity', History],
  ['usage', ChartNoAxesCombined],
  ['notifications', Bell],
] as const;
type Device = { id: string; name: string; seen: number; status: string | null };
type Devices = { devices: Device[]; primary: string | null; until: number };
type RecordSource = { id: string; url: string; label: string; enabled: number; last: string | null };
type Run = {
  hasResults: boolean;
  id: string;
  started: number;
  trigger: string;
  summary: {
    phase: string;
    seen: number;
    fresh: number;
    duplicate: number;
    known: number;
    pending: number;
    roles: number;
    tokens: number;
  };
  sources: { url: string; reason: string; seen: number; fresh: number }[];
};
type Command = { id: string; kind: string; status: string; result: string | null; created: number };
type Notice = { id: string; message: string; created: number; job_id: string | null; seen: number };
type Meter = { usedPercent: number; resetsAt: number };
type Usage = {
  quota: null | { primary: Meter; secondary: Meter; time: string };
  rows: {
    run: string;
    inputs: number;
    outputs: number;
    cached: number;
    missing: number;
    calls: number;
  }[];
};
type Profile = { years: number; summary: string; skills: string[]; targets: string[]; avoid: string[] };
type Setup = { version: number; threshold: number; profile: Profile };
const date = (n: number) => (n ? new Date(n).toLocaleString() : '—');
function useCloud<T>(path: string, interval: number | false = 15000) {
  return useQuery({
    queryKey: ['cloud', path],
    queryFn: async () => (await api(path)) as T,
    refetchInterval: interval,
    retry: false,
  });
}
const send = (kind: CommandKind, target = '') => ({
  path: 'commands',
  method: 'POST',
  body: { kind, target, requestKey: crypto.randomUUID() },
});
function useText() {
  const { i18n } = useTranslation();
  return (en: string, vi: string) => (i18n.language === 'vi' ? vi : en);
}
function Message({ write }: { write: ReturnType<typeof useWrite> }) {
  const tx = useText();
  return write.notice ? (
    <span role="status" className="text-sm text-subtle">
      {write.isError ? write.notice : tx('Saved', 'Đã lưu')}
    </span>
  ) : null;
}
function CommandButton({
  kind,
  target = '',
  children,
}: {
  kind: CommandKind;
  target?: string;
  children: string;
}) {
  const w = useWrite(),
    tx = useText();
  return (
    <>
      <button className="control" disabled={w.isPending} onClick={() => w.mutate(send(kind, target))}>
        {children}
      </button>
      {w.notice && (
        <Link className="underline" to="/app/activity">
          {w.isError ? w.notice : tx('Queued', 'Đã xếp hàng')}
        </Link>
      )}
    </>
  );
}
export function AgentHeader() {
  const tx = useText(),
    d = useCloud<Devices>('devices'),
    w = useWrite(),
    client = useQueryClient();
  const primary = d.data?.devices.find((x) => x.id === d.data.primary);
  const status = JSON.parse(primary?.status ?? '{}');
  const online = primary && Date.now() - primary.seen < 90000;
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (running && !status.busy)
      void client.invalidateQueries({
        predicate: (q) => ['jobs', 'role', 'overview'].includes(String(q.queryKey[0])),
      });
    setRunning(!!status.busy);
  }, [status.busy, running, client]);
  return (
    <>
      <Link className="flex gap-2 items-center text-xs" to="/app/devices">
        <span className={'size-2 rounded-full ' + (online ? 'bg-emerald-500' : 'bg-neutral-400')} />
        {!primary
          ? tx('Connect device', 'Ghép thiết bị')
          : !online
            ? tx('Offline', 'Ngoại tuyến')
            : status.busy
              ? status.phase + ' · ' + status.seen
              : tx('Online', 'Trực tuyến')}
      </Link>
      {primary && (
        <button
          className="primary"
          disabled={w.isPending || !!(online && status.busy)}
          onClick={() => w.mutate(send('SCAN_ALL'))}
        >
          <Play size={13} />
          {tx('Find Jobs', 'Tìm việc')}
        </button>
      )}
      {w.notice && (
        <Link to="/app/activity">{w.isError ? w.notice : tx('View queue', 'Xem hàng đợi')}</Link>
      )}
    </>
  );
}
export function Analysis({ id }: { id: string }) {
  const tx = useText(),
    q = useCloud<{
      score: number;
      evidence: string;
      gaps: string;
      questions: string;
      recommendation: string;
    } | null>('analysis/' + id, 30000);
  return (
    <section className="my-3">
      <div className="flex flex-wrap items-center gap-2">
        <CommandButton kind="REANALYZE_JOB" target={id}>
          {tx('Deep analysis', 'Phân tích sâu')}
        </CommandButton>
        <CommandButton kind="MATCH_CV" target={id}>
          {tx('Match CV', 'Đối chiếu CV')}
        </CommandButton>
      </div>
      {q.data && (
        <div className="panel mt-3 space-y-2">
          <strong>
            {tx('CV match', 'Độ phù hợp')} · {q.data.score}/100
          </strong>
          {[
            [tx('Evidence', 'Bằng chứng'), q.data.evidence],
            [tx('Gaps', 'Còn thiếu'), q.data.gaps],
            [tx('Questions', 'Cần xác nhận'), q.data.questions],
            [tx('Recommendation', 'Đề xuất'), q.data.recommendation],
          ].map(([label, value]) => (
            <p key={label}>
              <b>{label}</b> · {value}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
function DevicesPage() {
  const q = useCloud<Devices>('devices'),
    tx = useText(),
    w = useWrite();
  return (
    <>
      <form
        className="panel"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          w.mutate(
            {
              method: 'POST',
              path: 'devices/pair',
              body: { code: String(new FormData(f).get('code')).toUpperCase().trim() },
            },
            { onSuccess: () => f.reset() },
          );
        }}
      >
        <h2>{tx('Pair Windows agent', 'Ghép ứng dụng Windows')}</h2>
        <p className="mb-4 text-subtle">
          {tx(
            'Open Settings in your desktop app and request a code. Confirm the account on your laptop after pairing.',
            'Mở Settings trên ứng dụng để lấy mã. Sau khi ghép, xác nhận tài khoản trên laptop.',
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            required
            name="code"
            className="control uppercase font-mono"
            aria-label={tx('Pairing code', 'Mã ghép')}
            pattern="[a-fA-F0-9]{8}"
            placeholder="XXXXXXXX"
            maxLength={8}
          />
          <button className="primary">{tx('Pair device', 'Ghép thiết bị')}</button>
          <Message write={w} />
        </div>
      </form>
      {q.data?.devices.map((d) => (
        <section className="panel row" key={d.id}>
          <div>
            <strong>{d.name}</strong> · {d.id === q.data.primary ? 'Primary' : 'Standby'}
            <p className="text-subtle">
              {date(d.seen)} · {JSON.parse(d.status ?? '{}')?.phase ?? '—'}
            </p>
          </div>
          <div className="flex gap-2">
            {d.id !== q.data.primary && (
              <button
                className="control"
                disabled={q.data.until > Date.now()}
                title={tx('Wait for the primary lease to expire', 'Chờ quyền máy chính hết hạn')}
                onClick={() =>
                  w.mutate({ path: 'devices/' + d.id + '/promote', method: 'POST', body: {} })
                }
              >
                {tx('Make primary', 'Chọn máy chính')}
              </button>
            )}
            <button
              className="control"
              onClick={() => {
                if (confirm(tx('Revoke this device?', 'Thu hồi thiết bị này?')))
                  w.mutate({ path: 'devices/' + d.id + '/revoke', method: 'POST', body: {} });
              }}
            >
              {tx('Revoke', 'Thu hồi')}
            </button>
          </div>
        </section>
      ))}
      {q.data?.primary && (
        <div>
          <CommandButton kind="CHECK_SESSION">{tx('Check session', 'Kiểm tra phiên')}</CommandButton>
        </div>
      )}
    </>
  );
}
function SourcesPage() {
  const tx = useText(),
    q = useCloud<RecordSource[]>('sources'),
    w = useWrite();
  return (
    <>
      <form
        className="row panel"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget,
            fields = new FormData(f);
          w.mutate(
            {
              method: 'POST',
              path: 'sources',
              body: {
                label: fields.get('label'),
                url: String(fields.get('url')).trim().replace(/\/?$/, '/'),
                enabled: true,
              },
            },
            { onSuccess: () => f.reset() },
          );
        }}
      >
        <input
          className="control"
          name="label"
          placeholder={tx('Group name', 'Tên nhóm')}
          required
          maxLength={100}
        />
        <input
          name="url"
          type="url"
          required
          className="control flex-1 min-w-48"
          placeholder="https://www.facebook.com/groups/…/"
        />
        <button className="primary">{tx('Add source', 'Thêm nguồn')}</button>
        <Message write={w} />
      </form>
      {q.data?.map((s) => {
        const update = (label: string, enabled: boolean) =>
          w.mutate({ path: 'sources/' + s.id, method: 'PATCH', body: { label, url: s.url, enabled } });
        const last = JSON.parse(s.last ?? 'null');
        return (
          <section key={s.id} className="panel row">
            <div className="min-w-0">
              <strong>{s.label}</strong>
              <a className="flex gap-1 text-subtle" href={s.url} target="_blank" rel="noreferrer">
                {s.url}
                <ArrowUpRight size={14} />
              </a>
              {last && (
                <p>
                  {last.reason} · {last.seen} {tx('seen', 'đã gặp')} · {last.fresh} {tx('new', 'mới')}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!!s.enabled && (
                <CommandButton kind="SCAN_SOURCE" target={s.id}>
                  {tx('Scan', 'Quét')}
                </CommandButton>
              )}
              <button
                className="control"
                onClick={() => {
                  const name = prompt(tx('Group name', 'Tên nhóm'), s.label);
                  if (name) update(name, !!s.enabled);
                }}
              >
                {tx('Rename', 'Đổi tên')}
              </button>
              <button className="control" onClick={() => update(s.label, !s.enabled)}>
                {s.enabled ? tx('Disable', 'Tắt') : tx('Enable', 'Bật')}
              </button>
              <button
                className="control"
                onClick={() => {
                  if (
                    confirm(
                      tx('Remove source? Existing jobs will stay.', 'Xóa nguồn và giữ các việc đã có?'),
                    )
                  )
                    w.mutate({ path: 'sources/' + s.id, method: 'DELETE', body: {} });
                }}
              >
                {tx('Remove', 'Xóa')}
              </button>
            </div>
          </section>
        );
      })}
    </>
  );
}
function ActivityPage() {
  const tx = useText(),
    w = useWrite(),
    commands = useCloud<Command[]>('commands', 5000),
    runs = useCloud<Run[]>('runs', 10000),
    devices = useCloud<Devices>('devices', 5000);
  const live = devices.data?.devices.find((d) => d.id === devices.data.primary);
  const status = JSON.parse(live?.status ?? '{}');
  return (
    <>
      <section className="panel">
        <h2>{tx('Command queue', 'Hàng đợi lệnh')}</h2>
        {live && (
          <p className="mb-3">
            {live.name} · {status.phase} · {tx('Source', 'Nguồn')} {status.group} · {status.seen}{' '}
            {tx('seen', 'đã gặp')} · {status.pending} {tx('pending', 'đang chờ')}
          </p>
        )}
        <div className="flex gap-2 flex-wrap items-center mb-4">
          <CommandButton kind="ANALYZE_PENDING">
            {tx('Analyze pending', 'Phân tích bài chờ')}
          </CommandButton>
          <CommandButton kind="PAUSE_WORKER">{tx('Pause', 'Tạm dừng')}</CommandButton>
          <CommandButton kind="RESUME_WORKER">{tx('Resume', 'Tiếp tục')}</CommandButton>
          <Message write={w} />
        </div>
        {commands.data?.map((x) => (
          <div className="row border-t border-line py-3" key={x.id}>
            <div>
              <b>{x.kind}</b>
              <p className="text-xs text-subtle">{date(x.created)}</p>
            </div>
            <span>
              {x.status}
              {x.result && x.result !== x.status ? ' · ' + x.result : ''}
            </span>
            {x.status === 'queued' && (
              <button
                className="control"
                onClick={() =>
                  w.mutate({ path: 'commands/' + x.id + '/cancel', method: 'POST', body: {} })
                }
              >
                {tx('Cancel', 'Hủy')}
              </button>
            )}
          </div>
        ))}
      </section>
      <h2 className="font-medium">{tx('Scan history', 'Lịch sử quét')}</h2>
      {runs.data?.map(({ id, started, summary: s, trigger, sources, hasResults }) => (
        <details key={id} className="panel">
          <summary>
            {date(started)} · {trigger} · <b>{s.phase}</b> · {s.fresh} {tx('new', 'mới')}
          </summary>
          <p className="my-3 text-subtle">
            {s.seen} {tx('seen', 'đã gặp')} · {s.known} {tx('known', 'đã biết')} · {s.duplicate}{' '}
            {tx('duplicates', 'bản trùng')} · {s.roles} {tx('roles', 'vị trí')} ·{' '}
            {s.tokens.toLocaleString()} tokens
          </p>
          {sources.map((x) => (
            <p key={x.reason.startsWith('Gmail ') ? 'gmail:' + x.url : x.url}>
              {mailProvider.options.some((p) => boardOrigins[p] === x.url) ? 'Job Alert · ' : ''}
              {x.url} · {x.reason} · +{x.fresh}
            </p>
          ))}
          {hasResults ? (
            <Link className="underline" to={'/app/discover?runId=' + id}>
              {tx('Open results', 'Xem kết quả')}
            </Link>
          ) : (
            <small>{tx('No roles linked to this run', 'Chưa có vị trí liên kết với lượt này')}</small>
          )}
        </details>
      ))}
    </>
  );
}
function UsagePage() {
  const info = useCloud<Usage>('usage'),
    tx = useText();
  const data = info.data;
  return (
    <>
      <section className="panel">
        <h2>{tx('Codex account quota', 'Hạn mức tài khoản Codex')}</h2>
        {data?.quota ? (
          [data.quota.primary, data.quota.secondary].map((m, i) => (
            <div key={i} className="mb-4">
              <div className="row">
                <strong>
                  {i ? tx('Weekly', 'Tuần') : tx('5 hours', '5 giờ')} · {m.usedPercent}%
                </strong>
                <small>
                  {tx('Resets', 'Đặt lại')} {date(m.resetsAt * 1000)}
                </small>
              </div>
              <progress className="w-full accent-emerald-600" value={m.usedPercent} max={100} />
            </div>
          ))
        ) : (
          <p>{tx('Waiting for quota data', 'Chờ dữ liệu hạn mức')}</p>
        )}
      </section>
      <section className="panel">
        <h2>
          {tx('Agent usage', 'Mức dùng của agent')} ·{' '}
          {data?.rows.reduce((n, r) => n + r.inputs + r.outputs, 0).toLocaleString()} tokens
        </h2>
        {data?.rows.map((r) => (
          <div className="row border-t border-line py-3" key={r.run}>
            <span className="font-mono">
              {r.run === 'null' ? tx('Direct analysis', 'Phân tích riêng') : r.run.slice(0, 8)} ·{' '}
              {r.calls} {tx(r.calls === 1 ? 'call' : 'calls', 'lượt')}
            </span>
            <span>
              Input {r.inputs} · Cache {r.cached} · Output {r.outputs} ·{' '}
              {tx('Unmetered', 'Thiếu số liệu')} {r.missing}
            </span>
          </div>
        ))}
      </section>
    </>
  );
}
export function ProfileEditor() {
  const setup = useCloud<Setup | null>('agent-settings', false),
    tx = useText(),
    w = useWrite(),
    d = setup.data;
  if (!d?.profile) return null;
  return (
    <form
      key={d.version}
      className="panel grid gap-3 mt-5"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget),
          list = (k: string) =>
            String(fields.get(k))
              .split('\n')
              .map((s) => s.trim())
              .filter(Boolean);
        w.mutate({
          method: 'PUT',
          path: 'agent-settings',
          body: {
            version: d.version,
            threshold: Number(fields.get('threshold')),
            profile: {
              years: Number(fields.get('years')),
              summary: fields.get('summary'),
              skills: list('skills'),
              targets: list('targets'),
              avoid: list('avoid'),
            },
          },
        });
      }}
    >
      <h2>{tx('Agent profile', 'Hồ sơ agent')}</h2>
      <p>
        {tx(
          'One item per line for lists. Changing the profile may trigger new Codex calls on the next scan.',
          'Nhập mỗi mục trên một dòng. Đổi hồ sơ có thể phát sinh lượt gọi Codex khi quét tiếp.',
        )}
      </p>
      <label>
        {tx('Pause AI at quota (%)', 'Tạm dừng AI khi đạt (%)')}{' '}
        <input
          className="control"
          type="number"
          min="1"
          max="100"
          name="threshold"
          required
          defaultValue={d.threshold}
        />
      </label>
      <label>
        {tx('Years of experience', 'Số năm kinh nghiệm')}{' '}
        <input
          className="control"
          type="number"
          min="0"
          max="100"
          step="any"
          name="years"
          required
          defaultValue={d.profile.years}
        />
      </label>
      {(['summary', 'skills', 'targets', 'avoid'] as const).map((k, i) => (
        <label key={k}>
          {tx(k, ['Tóm tắt', 'Kỹ năng', 'Mục tiêu', 'Tránh'][i]!)}
          <textarea
            name={k}
            className="control block w-full"
            defaultValue={k === 'summary' ? d.profile[k] : d.profile[k].join('\n')}
          />
        </label>
      ))}
      <button className="primary">{tx('Save profile', 'Lưu hồ sơ')}</button>
      <Message write={w} />
    </form>
  );
}
function Notices() {
  const q = useCloud<Notice[]>('notifications'),
    tx = useText(),
    w = useWrite();
  return (
    <section className="panel">
      <button
        className="control mb-4"
        onClick={() => w.mutate({ path: 'notifications/read', method: 'POST', body: {} })}
      >
        {tx('Mark all read', 'Đánh dấu đã đọc')}
      </button>
      {q.data?.map((n) => (
        <div key={n.id} className="row py-3 border-t border-line">
          <Link
            className={n.seen ? 'text-subtle' : 'font-semibold'}
            to={
              n.job_id?.length === 43
                ? '/app/imports'
                : n.job_id
                  ? '/app/discover?job=' + n.job_id
                  : '/app/activity'
            }
          >
            {n.message}
          </Link>
          <small>{date(n.created)}</small>
        </div>
      ))}
    </section>
  );
}
export function CloudPage({ page }: { page: string }) {
  const { t } = useTranslation();
  return (
    <div className="grid min-w-0 gap-4 max-w-5xl">
      <h1>{t(page === 'sources' ? 'manageSources' : page)}</h1>
      {page === 'sources' ? (
        <SourcesPage />
      ) : page === 'devices' ? (
        <>
          <DevicesPage />
          <ProfileEditor />
        </>
      ) : page === 'activity' ? (
        <ActivityPage />
      ) : page === 'usage' ? (
        <UsagePage />
      ) : (
        <Notices />
      )}
    </div>
  );
}
