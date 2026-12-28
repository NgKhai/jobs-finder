import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, ArrowUpRight, Download, Plus, Check, Send, Clock3 } from 'lucide-react';
import { statuses, channels, pdfLimit, type Resume, type Application } from '@jobs/contracts';
import { api } from './work';

type Version = {
  id: string;
  name: string;
  version: number;
  profileId: string;
  active: number;
  created: number;
  bytes: number | null;
  uses: number;
  locked: number;
  snapshot: Resume;
};
type Profiles = { versions: Version[]; agent: null | { profile: Partial<Resume>; version: number } };
type Entry = Application & {
  id: string;
  title: string;
  jobId: string;
  revision: number;
  updated: number;
};
type Job = { title: string; url: string | null };
type Log = { revision: number; created: number; to_status: Application['status']; notes: string };
type Tx = (en: string, vi: string) => string;
function useText(): Tx {
  const { i18n } = useTranslation();
  return (en, vi) => (i18n.language === 'vi' ? vi : en);
}
function useResource<T>(path: string) {
  return useQuery({
    queryKey: ['career', path],
    queryFn: async () => (await api(path)) as T,
    retry: false,
  });
}
function useSave() {
  const client = useQueryClient(),
    tx = useText();
  const action = useMutation({
    mutationFn: async ({
      path,
      data,
      method = 'POST',
    }: {
      path: string;
      data: unknown;
      method?: string;
    }) => {
      const binary = data instanceof File;
      const res = await fetch('/api/v1/' + path, {
        method,
        headers: {
          'X-Jobs-CSRF': 'workspace',
          'Content-Type': binary ? 'application/pdf' : 'application/json',
        },
        body: binary ? data : JSON.stringify(data),
      });
      if (res.status === 401) window.location.replace('/login');
      if (!res.ok) {
        const reason = await res.json().catch(() => null);
        throw Error(reason?.error?.code ?? String(res.status));
      }
      return (await res.json()) as { id: string };
    },
    onSettled: async () => {
      await client.invalidateQueries({
        predicate: (q) => ['career', 'cloud'].includes(String(q.queryKey[0])),
      });
    },
  });
  const code = action.error?.message;
  const issue =
    code === 'DUPLICATE_JOB'
      ? tx(
          'An application already exists. Review it below.',
          'Đã có đơn cho vị trí này. Xem lại bên dưới.',
        )
      : code === 'REFRESH_REQUIRED'
        ? tx(
            'Name taken, file locked or data changed. Check the latest version.',
            'Tên trùng, tệp đã khóa hoặc dữ liệu đã đổi. Kiểm tra lại phiên bản.',
          )
        : code === 'SUMMARY_TOO_LONG'
          ? tx(
              'Shorten the combined profile to 4,000 characters for matching.',
              'Rút gọn nội dung hồ sơ xuống 4.000 ký tự để đối chiếu.',
            )
          : tx(
              'Check the fields or PDF (maximum 1.5 MB).',
              'Kiểm tra thông tin hoặc PDF (tối đa 1,5 MB).',
            );
  return {
    ...action,
    message: code ? (
      <p role="alert" className="text-red-600">
        {issue}
      </p>
    ) : action.isSuccess ? (
      <span role="status">{tx('Saved', 'Đã lưu')}</span>
    ) : null,
  };
}
function Pending({ error }: { error: boolean }) {
  const tx = useText();
  return (
    <p role="status">
      {error
        ? tx('Could not load. Refresh to retry.', 'Không tải được. Hãy tải lại trang.')
        : tx('Loading…', 'Đang tải…')}
    </p>
  );
}
const fileUrl = (v: Version) => '/api/v1/cv-versions/' + v.id + '/file';
const label = (v: Version) => v.name + ' · v' + v.version;
function FileLinks({ v }: { v: Version }) {
  const tx = useText();
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <a className="control" href={fileUrl(v)} target="_blank" rel="noreferrer">
        <ArrowUpRight size={15} />
        {tx('Preview PDF', 'Xem PDF')}
      </a>
      <a className="control" href={fileUrl(v) + '?download=1'}>
        <Download size={15} />
        {tx('Download', 'Tải về')}
      </a>
      <small className="text-subtle">{Math.ceil((v.bytes ?? 0) / 1000)} KB</small>
    </div>
  );
}
const fields = [
  ['fullName', 'Full name', 'Họ và tên'],
  ['contact', 'Contact', 'Liên hệ'],
  ['years', 'Years of experience', 'Số năm kinh nghiệm'],
  ['summary', 'Summary', 'Giới thiệu'],
  ['skills', 'Skills', 'Kỹ năng'],
  ['experience', 'Experience', 'Kinh nghiệm'],
  ['projects', 'Projects', 'Dự án'],
  ['education', 'Education', 'Học vấn'],
  ['languages', 'Languages', 'Ngôn ngữ'],
  ['targets', 'Target roles', 'Vị trí mong muốn'],
  ['avoid', 'Avoid', 'Cần tránh'],
] as const;
function Editor({
  base,
  profiles,
  done,
}: {
  base: Version | null;
  profiles: Profiles;
  done: (id?: string) => void;
}) {
  const save = useSave(),
    tx = useText(),
    values = base?.snapshot ?? profiles.agent?.profile ?? {};
  return (
    <form
      className="panel grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget),
          get = (k: string) => String(f.get(k) ?? '').trim();
        const snapshot = Object.fromEntries(
          fields.map(([k]) => [
            k,
            k === 'years'
              ? Number(get(k))
              : ['skills', 'targets', 'avoid'].includes(k)
                ? get(k)
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean)
                : get(k),
          ]),
        );
        save.mutate(
          base
            ? {
                path: 'profiles/' + base.profileId + '/versions',
                data: {
                  previous: Math.max(
                    ...profiles.versions
                      .filter((x) => x.profileId === base.profileId)
                      .map((x) => x.version),
                  ),
                  snapshot,
                },
              }
            : { path: 'profiles', data: { name: get('name'), snapshot } },
          { onSuccess: (r) => done(r.id) },
        );
      }}
    >
      <div className="sm:col-span-2">
        <h2>
          {base
            ? tx('New version from ', 'Tạo phiên bản từ ') + label(base)
            : tx('New resume', 'Hồ sơ mới')}
        </h2>
        <p className="text-subtle">
          {tx(
            'Enter one skill, target or exclusion per line. Attach the PDF after saving.',
            'Mỗi kỹ năng, mục tiêu hoặc tiêu chí loại trừ nằm trên một dòng. Đính kèm PDF sau khi lưu.',
          )}
        </p>
        {!base && profiles.agent && (
          <p>{tx('Prefilled from your agent profile.', 'Đã điền từ hồ sơ agent.')}</p>
        )}
      </div>
      {!base && (
        <label>
          {tx('Resume name', 'Tên hồ sơ')}
          <input
            name="name"
            required
            maxLength={160}
            className="control w-full mt-1"
            placeholder="Backend Java"
          />
        </label>
      )}
      {fields.map(([k, en, vi]) => {
        const v = values[k];
        return (
          <label key={k} className="min-w-0">
            {tx(en, vi)}
            {k === 'years' ? (
              <input
                className="control w-full mt-1"
                type="number"
                step="any"
                min="0"
                max="100"
                name={k}
                defaultValue={v ?? 0}
                required
              />
            ) : k === 'fullName' || k === 'contact' ? (
              <input className="control w-full mt-1" name={k} maxLength={160} defaultValue={v} />
            ) : (
              <textarea
                className="control w-full mt-1"
                rows={4}
                name={k}
                maxLength={4000}
                defaultValue={Array.isArray(v) ? v.join('\n') : v}
              />
            )}
          </label>
        );
      })}
      <div className="row sm:col-span-2">
        <button type="button" className="control" onClick={() => done()}>
          {tx('Cancel', 'Hủy')}
        </button>
        {save.message}
        <button className="primary" disabled={save.isPending}>
          {tx('Save version', 'Lưu phiên bản')}
        </button>
      </div>
    </form>
  );
}
function VersionPanel({ v, profiles, edit }: { v: Version; profiles: Profiles; edit: () => void }) {
  const tx = useText(),
    save = useSave(),
    path = 'cv-versions/' + v.id;
  const busy = save.isPending;
  return (
    <section className="panel space-y-5">
      <div className="row">
        <div>
          <h2>{label(v)}</h2>
          <small className="text-subtle">{new Date(v.created).toLocaleString()}</small>
        </div>
        <button className="control" onClick={edit}>
          <Plus size={15} />
          {tx('New version', 'Phiên bản mới')}
        </button>
      </div>
      <div className="flex gap-2 flex-wrap">
        {v.active ? (
          <span className="control">
            <Check size={14} />
            {tx('Default for Apply', 'Mặc định khi ứng tuyển')}
          </span>
        ) : (
          <button
            disabled={busy}
            className="control"
            onClick={() => save.mutate({ path: path + '/select', data: {} })}
          >
            {tx('Set as default', 'Đặt làm mặc định')}
          </button>
        )}
        {profiles.agent && (
          <button
            disabled={busy}
            className="control"
            onClick={() => {
              if (
                window.confirm(
                  tx(
                    'Replace the agent matching profile? Future scans may use additional Codex quota.',
                    'Thay hồ sơ matching của agent? Lượt quét sau có thể dùng thêm quota Codex.',
                  ),
                )
              )
                save.mutate({ path: path + '/matching', data: { version: profiles.agent?.version } });
            }}
          >
            {tx('Use for matching', 'Dùng để matching')}
          </button>
        )}
        <Link className="control" to={'/app/applications?cvVersion=' + v.id}>
          {tx('Applications', 'Đơn ứng tuyển')} · {v.uses}
        </Link>
      </div>
      <div className="bg-muted rounded-lg p-4 space-y-2">
        {v.bytes ? (
          <FileLinks v={v} />
        ) : v.locked ? (
          <small>
            {tx(
              'Already used without a PDF. Create a new version to attach one.',
              'Đã dùng khi chưa gắn PDF. Tạo phiên bản mới để gắn tệp.',
            )}
          </small>
        ) : (
          <form
            className="flex flex-wrap gap-3 items-center"
            onSubmit={(e) => {
              e.preventDefault();
              const file = new FormData(e.currentTarget).get('pdf');
              if (file instanceof File) {
                if (file.size > pdfLimit || !file.size) {
                  window.alert(tx('Select a PDF up to 1.5 MB', 'Chọn PDF tối đa 1,5 MB'));
                  return;
                }
                save.mutate({ path: path + '/file', data: file });
              }
            }}
          >
            <label className="min-w-0">
              PDF · 1.5 MB
              <input
                className="block max-w-full mt-1 file:underline"
                type="file"
                name="pdf"
                accept="application/pdf,.pdf"
                required
              />
            </label>
            <button className="primary" disabled={busy}>
              {tx('Attach PDF', 'Gắn PDF')}
            </button>
            <small>
              {tx(
                'One PDF per version, before submission. Create a new version to replace it.',
                'Mỗi phiên bản chỉ nhận một PDF trước khi gửi. Tạo phiên bản mới để đổi tệp.',
              )}
            </small>
          </form>
        )}
      </div>
      {save.message}
      <dl className="divide-y divide-line">
        {fields.map(([k, en, vi]) => {
          const value = v.snapshot[k];
          return value !== '' && (!Array.isArray(value) || value.length > 0) ? (
            <div key={k} className="grid gap-2 sm:grid-cols-[10rem_1fr] py-3">
              <dt className="text-subtle">{tx(en, vi)}</dt>
              <dd className="whitespace-pre-wrap">{Array.isArray(value) ? value.join(' · ') : value}</dd>
            </div>
          ) : null;
        })}
      </dl>
    </section>
  );
}
export function Resumes() {
  const tx = useText(),
    q = useResource<Profiles>('profiles'),
    [params, set] = useSearchParams();
  const [editor, open] = useState<Version | null | undefined>(undefined);
  if (!q.data) return <Pending error={q.isError} />;
  const versions = q.data.versions,
    v =
      versions.find((x) => x.id === params.get('version')) ??
      versions.find((x) => x.active) ??
      versions[0];
  return (
    <div className="space-y-5 max-w-6xl">
      <div className="row">
        <h1>{tx('Resumes', 'Hồ sơ CV')}</h1>
        {editor === undefined && (
          <button className="primary" onClick={() => open(null)}>
            <Plus size={16} />
            {tx('New resume', 'Tạo CV')}
          </button>
        )}
      </div>
      {editor !== undefined ? (
        <Editor
          base={editor}
          profiles={q.data}
          done={(id) => {
            open(undefined);
            if (id) set({ version: id });
          }}
        />
      ) : v ? (
        <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <div className="space-y-2">
            {versions.map((x) => (
              <button
                key={x.id}
                aria-pressed={v.id === x.id}
                className="control w-full justify-start! text-left [overflow-wrap:anywhere]"
                onClick={() => set({ version: x.id })}
              >
                <FileText size={16} />
                {label(x)}
                {x.active ? <Check size={14} /> : null}
              </button>
            ))}
          </div>
          <VersionPanel key={v.id} v={v} profiles={q.data} edit={() => open(v)} />
        </div>
      ) : (
        <p className="panel">
          {tx(
            'Create a resume to track the version used for each application.',
            'Tạo CV để theo dõi phiên bản đã gửi cho từng vị trí.',
          )}
        </p>
      )}
    </div>
  );
}
const viStatus = [
  'Nháp',
  'Đã gửi',
  'Sàng lọc',
  'Bài kiểm tra',
  'Phỏng vấn',
  'Nhận offer',
  'Đã nhận việc',
  'Bị từ chối',
  'Đã rút',
  'Không phản hồi',
];
const statusName = (s: Application['status'], tx: Tx) => tx(s, viStatus[statuses.indexOf(s)] ?? s);
const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export function Apply({ id }: { id: string }) {
  const tx = useText();
  return (
    <Link className="primary mt-3" to={'/app/applications?jobId=' + id + '&new=1'}>
      <Send size={15} />
      {tx('Apply', 'Ứng tuyển')}
    </Link>
  );
}
function History({ id }: { id: string }) {
  const q = useResource<Log[]>('applications/' + id + '/events'),
    tx = useText();
  if (!q.data) return <Pending error={q.isError} />;
  return (
    <div className="mt-5 border-t border-line pt-4 space-y-3">
      <h3 className="flex gap-2 items-center font-medium">
        <Clock3 size={16} />
        {tx('History', 'Lịch sử')}
      </h3>
      {q.data.map((x) => (
        <div key={x.revision} className="border-l-2 border-line pl-3">
          <span>{statusName(x.to_status, tx)}</span>
          <small className="ml-3 text-subtle">{new Date(x.created).toLocaleString()}</small>
          {x.notes && <p className="text-subtle whitespace-pre-wrap">{x.notes}</p>}
        </div>
      ))}
    </div>
  );
}
function ApplicationForm({
  jobId,
  entry,
  profiles,
  duplicate = false,
}: {
  jobId: string;
  entry?: Entry;
  profiles: Profiles;
  duplicate?: boolean;
}) {
  const tx = useText(),
    q = useResource<Job>('applications/job/' + jobId),
    save = useSave(),
    navigate = useNavigate();
  const locked = !!entry && entry.status !== 'Draft';
  const [phase, change] = useState<Application['status']>(entry?.status ?? 'Draft');
  const [cv, select] = useState(
    entry ? (entry.cvVersion ?? '') : (profiles.versions.find((v) => v.active)?.id ?? ''),
  );
  const selected = profiles.versions.find((v) => v.id === cv);
  const submitted = phase !== 'Draft';
  if (!q.data && !entry) return <Pending error={q.isError} />;
  const source = q.data?.url;
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget),
          get = (k: string) => String(f.get(k) ?? '').trim();
        const values = {
          cvVersion: cv || null,
          company: get('company'),
          method: get('method'),
          recipient: get('recipient'),
          notes: get('notes'),
          status: phase,
          appliedAt: submitted ? get('appliedAt') : null,
        };
        save.mutate(
          entry
            ? {
                path: 'applications/' + entry.id,
                method: 'PATCH',
                data: { ...values, revision: entry.revision },
              }
            : { path: 'applications', data: { ...values, jobId, allowDuplicate: f.has('duplicate') } },
          {
            onSuccess: () => {
              if (!entry) navigate('/app/applications?jobId=' + jobId, { replace: true });
            },
          },
        );
      }}
    >
      <div className="sm:col-span-2 space-y-2">
        {!entry && <h2>{q.data?.title}</h2>}
        <p className="text-subtle">
          {tx(
            'Apply on the original site or by email yourself. Jobs Finder only records your progress.',
            'Bạn tự gửi đơn trên trang gốc hoặc qua email. Jobs Finder chỉ ghi nhận tiến độ.',
          )}
        </p>
        <div className="flex gap-2 flex-wrap">
          {source && (
            <a className="control" href={source} target="_blank" rel="noreferrer">
              {tx('Open source', 'Mở nguồn')}
              <ArrowUpRight size={15} />
            </a>
          )}
          <Link
            className="control"
            to={jobId.length === 64 ? '/app/discover?job=' + jobId : '/app/imports'}
          >
            {tx('View job', 'Xem vị trí')}
          </Link>
        </div>
        {duplicate && (
          <label className="block rounded-lg p-3 bg-amber-500/10">
            <input type="checkbox" name="duplicate" required />{' '}
            {tx(
              'This job has an application. Create another anyway.',
              'Vị trí này đã có đơn. Tôi vẫn muốn tạo thêm đơn.',
            )}
          </label>
        )}
      </div>
      <label>
        {tx('Company', 'Công ty')}
        <input
          className="control w-full mt-1"
          name="company"
          maxLength={160}
          defaultValue={entry?.company}
        />
      </label>
      <label>
        {tx('Resume version', 'Phiên bản CV')}
        <select
          className="control w-full mt-1"
          value={cv}
          disabled={locked}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{tx('No CV recorded', 'Chưa ghi nhận CV')}</option>
          {profiles.versions.map((v) => (
            <option key={v.id} value={v.id}>
              {label(v)}
            </option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <Link className="underline" to={'/app/resumes' + (selected ? '?version=' + selected.id : '')}>
          {tx('Manage resumes', 'Quản lý CV')}
        </Link>
        {selected &&
          (selected.bytes ? (
            <FileLinks v={selected} />
          ) : (
            <span className="text-subtle">{tx('No PDF attached', 'Chưa gắn PDF')}</span>
          ))}
      </div>
      <label>
        {tx('Method', 'Kênh gửi')}
        <select
          className="control w-full mt-1"
          name="method"
          defaultValue={entry?.method ?? (source?.includes('facebook.com') ? 'Facebook' : 'Website')}
        >
          {channels.map((m, i) => (
            <option key={m} value={m}>
              {tx(m, ['Facebook', 'Email', 'Website', 'Giới thiệu', 'Khác'][i] ?? m)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {tx('Recipient', 'Người nhận')}
        <input
          name="recipient"
          className="control w-full mt-1"
          maxLength={500}
          defaultValue={entry?.recipient}
        />
      </label>
      <label>
        {tx('Status', 'Trạng thái')}
        <select
          className="control w-full mt-1"
          value={phase}
          onChange={(e) => change(e.target.value as Application['status'])}
        >
          {statuses
            .filter((s) => !locked || s !== 'Draft')
            .map((s) => (
              <option value={s} key={s}>
                {statusName(s, tx)}
              </option>
            ))}
        </select>
      </label>
      {submitted && (
        <label>
          {tx('Date sent', 'Ngày gửi')}
          <input
            type="date"
            className="control w-full mt-1"
            required
            name="appliedAt"
            max={today()}
            defaultValue={entry?.appliedAt ?? today()}
          />
        </label>
      )}
      <label className="sm:col-span-2">
        {tx('Application notes', 'Ghi chú đơn')}
        <textarea
          className="control w-full mt-1"
          rows={3}
          name="notes"
          maxLength={4000}
          defaultValue={entry?.notes}
        />
      </label>
      {!locked && submitted && (
        <label className="sm:col-span-2">
          <input type="checkbox" required />{' '}
          {tx(
            'I already submitted this application. Lock this CV choice.',
            'Tôi đã gửi đơn này và xác nhận khóa lựa chọn CV.',
          )}
        </label>
      )}
      <div className="row sm:col-span-2">
        {save.message}
        <button className="primary" disabled={save.isPending}>
          {!submitted
            ? tx('Save draft', 'Lưu nháp')
            : locked
              ? tx('Save changes', 'Lưu thay đổi')
              : tx('Record submission', 'Ghi nhận đã gửi')}
        </button>
      </div>
    </form>
  );
}
function ApplicationCard({ entry, profiles }: { entry: Entry; profiles: Profiles }) {
  const [expanded, toggle] = useState(false),
    tx = useText();
  const v = profiles.versions.find((x) => x.id === entry.cvVersion);
  return (
    <section className="panel">
      <button
        className="row w-full text-left"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        <span className="min-w-0">
          <strong className="block">{entry.title}</strong>
          <span className="text-subtle">
            {[entry.company, entry.method, entry.appliedAt, v && label(v)].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="rounded-lg bg-muted px-3 py-1 border border-line">
          {statusName(entry.status, tx)}
        </span>
      </button>
      {expanded && (
        <div className="mt-5">
          <ApplicationForm entry={entry} jobId={entry.jobId} profiles={profiles} />
          <History id={entry.id} />
        </div>
      )}
    </section>
  );
}
export function Applications() {
  const tx = useText(),
    [params, set] = useSearchParams();
  const jobId = params.get('jobId'),
    creating = jobId && params.has('new'),
    page = Number(params.get('page') || 1);
  const query = new URLSearchParams(params);
  query.delete('new');
  const q = useResource<{ items: Entry[]; more: boolean }>('applications?' + query),
    profiles = useResource<Profiles>('profiles');
  const filter = (k: string, v: string) => {
    const next = new URLSearchParams(query);
    next.delete('page');
    if (v) next.set(k, v);
    else next.delete(k);
    set(next);
  };
  const records = q.data,
    cv = profiles.data;
  if (!records || !cv) return <Pending error={q.isError || profiles.isError} />;
  return (
    <div className="max-w-5xl space-y-4">
      <div className="row">
        <h1>
          {creating
            ? tx('Record application', 'Ghi nhận ứng tuyển')
            : tx('Applications', 'Đơn ứng tuyển')}
        </h1>
        {params.size > 0 ? (
          <Link className="control" to="/app/applications">
            {tx('All applications', 'Tất cả đơn')}
          </Link>
        ) : (
          <Link className="primary" to="/app/discover">
            {tx('Discover jobs', 'Tìm việc')}
          </Link>
        )}
      </div>
      {creating ? (
        <section className="panel">
          <ApplicationForm
            key={jobId}
            jobId={jobId}
            profiles={cv}
            duplicate={records.items.length > 0}
          />
        </section>
      ) : (
        <div className="flex flex-wrap gap-3">
          <select
            className="control max-w-full"
            aria-label={tx('Filter status', 'Lọc trạng thái')}
            value={params.get('status') ?? ''}
            onChange={(e) => filter('status', e.target.value)}
          >
            <option value="">{tx('All statuses', 'Mọi trạng thái')}</option>
            {statuses.map((s) => (
              <option key={s} value={s}>
                {statusName(s, tx)}
              </option>
            ))}
          </select>
          <select
            className="control max-w-full"
            aria-label={tx('Filter resume', 'Lọc CV')}
            value={params.get('cvVersion') ?? ''}
            onChange={(e) => filter('cvVersion', e.target.value)}
          >
            <option value="">{tx('All resumes', 'Mọi CV')}</option>
            {cv.versions.map((v) => (
              <option key={v.id} value={v.id}>
                {label(v)}
              </option>
            ))}
          </select>
          {jobId && <span className="control">{tx('Selected job', 'Vị trí đã chọn')}</span>}
        </div>
      )}
      {records.items.map((entry) => (
        <ApplicationCard key={entry.id + '-' + entry.revision} entry={entry} profiles={cv} />
      ))}
      {!creating && !records.items.length && (
        <p className="panel text-subtle">
          {tx(
            'No applications here. Choose Apply on a job to get started.',
            'Chưa có đơn phù hợp. Chọn Ứng tuyển trên một vị trí để bắt đầu.',
          )}
        </p>
      )}
      <div className="row">
        {page > 1 && (
          <button className="control" onClick={() => filter('page', String(page - 1))}>
            {tx('Previous', 'Trang trước')}
          </button>
        )}
        {records.more && (
          <button className="control" onClick={() => filter('page', String(page + 1))}>
            {tx('Next', 'Trang tiếp')}
          </button>
        )}
      </div>
    </div>
  );
}
