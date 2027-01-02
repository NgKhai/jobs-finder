import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bookmark,
  EyeOff,
  Eye,
  Check,
  MessageCircle,
  NotebookPen,
  FilePlus2,
  SlidersHorizontal,
} from 'lucide-react';
import type { Detail, Change } from '@jobs/contracts';
import { useWrite } from './work';
export function JobTools({
  job,
  onRemove,
}: {
  job: Detail;
  onRemove: (action: 'hidden' | 'saved' | 'read') => void;
}) {
  const { t } = useTranslation();
  const [panel, setPanel] = useState('');
  const w = useWrite();
  function update(patch: Omit<Change, 'revision'>, action?: 'hidden' | 'saved' | 'read') {
    w.mutate(
      { path: 'jobs/' + job.id + '/state', method: 'PATCH', body: { ...patch, revision: job.revision } },
      {
        onSuccess: () => {
          if (action) onRemove(action);
          setPanel('');
        },
      },
    );
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return;
      if (
        e.repeat ||
        !document.querySelector('article')?.getClientRects().length ||
        w.isPending ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as Element).closest('input,textarea,select,[contenteditable]')
      )
        return;
      if (e.key === 'o') window.open(job.sources[0]?.url, '_blank', 'noopener,noreferrer');
      if (e.key === 's') update({ saved: !job.saved }, 'saved');
      if (e.key === 'h') update({ hidden: !job.hidden }, 'hidden');
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <div className="my-4">
      <fieldset
        disabled={w.isPending}
        className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 xl:grid-cols-3 gap-2"
      >
        <button
          className="control"
          aria-pressed={job.saved}
          onClick={() => update({ saved: !job.saved }, 'saved')}
        >
          <Bookmark size={14} fill={job.saved ? 'currentColor' : 'none'} />
          {t(job.saved ? 'remove' : 'save')}
        </button>
        <button
          className="control"
          onClick={() => {
            update({ hidden: !job.hidden }, 'hidden');
          }}
        >
          {job.hidden ? <Eye size={14} /> : <EyeOff size={14} />}
          {t(job.hidden ? 'unhide' : 'hide')}
        </button>
        <button className="control" onClick={() => update({ read: !job.read }, 'read')}>
          <Check size={14} />
          {t(job.read ? 'markUnread' : 'markRead')}
        </button>
        {(
          [
            ['notes', NotebookPen],
            ['feedback', MessageCircle],
            ['extra', FilePlus2],
          ] as const
        ).map(([k, Icon]) => (
          <button
            className="control"
            aria-pressed={panel === k}
            key={k}
            onClick={() => setPanel(panel === k ? '' : k)}
          >
            <Icon size={14} />
            {t(k)}
          </button>
        ))}
      </fieldset>
      {job.notes && <p className="mt-3 border-l-2 pl-3 whitespace-pre-wrap">{job.notes}</p>}
      {job.supplement && (
        <details className="mt-3">
          <summary>
            {t('extra')} · v{job.jdRevision} · {t('pending')}
          </summary>
          <p className="whitespace-pre-wrap">{job.supplement}</p>
        </details>
      )}
      {panel && (
        <form
          key={panel + job.revision + ':' + job.jdRevision}
          className="panel mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const value = String(data.get('value') ?? '');
            if (panel === 'notes') return update({ notes: value });
            const feedback = panel === 'feedback';
            w.mutate(
              {
                method: 'POST',
                path: 'jobs/' + job.id + (feedback ? '/feedback' : '/revisions'),
                body: feedback
                  ? { reason: data.get('reason'), comment: value }
                  : { body: value, revision: job.jdRevision },
              },
              { onSuccess: () => setPanel('') },
            );
          }}
        >
          {panel === 'feedback' && (
            <select className="control w-full" name="reason" aria-label={t('feedback')}>
              {['stack', 'level', 'location', 'salary', 'company', 'incorrect', 'expired', 'other'].map(
                (v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ),
              )}
            </select>
          )}
          <label className="block">
            {t(panel === 'feedback' ? 'comment' : panel)}
            <textarea
              className="control w-full"
              name="value"
              required={panel === 'extra'}
              rows={4}
              defaultValue={
                panel === 'notes' ? job.notes : panel === 'extra' ? (job.supplement ?? '') : ''
              }
              maxLength={panel === 'notes' ? 4000 : panel === 'extra' ? 30000 : 1000}
            />
          </label>
          <button className="primary" disabled={w.isPending}>
            {t(panel === 'feedback' ? 'sendFeedback' : 'saveEdit')}
          </button>
        </form>
      )}
      {w.notice && (
        <div role="status" className="toast">
          {w.notice}
        </div>
      )}
    </div>
  );
}
export type Filters = Record<string, string> & { q: string; view: string; sort: string };
const fields = {
  deadline: ['active', 'soon', 'expired', 'unknown'],
  grouping: ['multiple', 'suspected', 'merged'],
  mode: ['remote', 'hybrid', 'onsite', 'unknown'],
  level: ['intern', 'fresher', 'junior', 'middle', 'senior', 'unknown'],
  salary: ['stated', 'unknown'],
  read: ['read', 'unread'],
  saved: ['yes', 'no'],
  completeness: ['complete', 'needs-info'],
  fit: ['strong', 'review', 'low'],
  priority: [
    'junior_backend',
    'software_backend',
    'fullstack_mobile',
    'fresher',
    'intern',
    'relocation',
    'other',
  ],
};
export function FiltersPanel({
  filters,
  change,
  reset,
}: {
  filters: Filters;
  change: (patch: Partial<Filters>) => void;
  reset: () => void;
}) {
  const { t } = useTranslation();
  const [show, set] = useState(false);
  const count = Object.keys(filters).filter(
    (k) => !['q', 'view', 'sort'].includes(k) && filters[k],
  ).length;
  return (
    <div className="mb-3">
      <div className="flex flex-wrap gap-3 pr-36">
        <button className="control" aria-expanded={show} onClick={() => set(!show)}>
          <SlidersHorizontal size={15} />
          {t('filters')}
          {count ? ' · ' + count : ''}
        </button>
        {(count > 0 || show) && (
          <button className="text-xs underline" onClick={reset}>
            {t('clear')}
          </button>
        )}
      </div>
      {show && (
        <div className="panel mt-2 grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
          {[
            'company',
            'location',
            'skill',
            'experience',
            'source',
            'minScore',
            'since',
            'minSalary',
          ].map((k) => (
            <label key={k} className="text-xs min-w-0">
              {t(k === 'skill' ? 'skills' : k)}
              <input
                className="control w-full mt-1"
                type={k === 'minScore' || k === 'minSalary' ? 'number' : k === 'since' ? 'date' : 'text'}
                maxLength={100}
                min={k === 'since' ? undefined : 0}
                max={k === 'minScore' ? 100 : undefined}
                value={filters[k] ?? ''}
                onChange={(e) => change({ [k]: e.target.value })}
              />
              {['location', 'skill', 'experience'].includes(k) && (
                <button
                  className="mt-1 text-subtle underline"
                  onClick={() => change({ [k]: 'unknown' })}
                >
                  {t('unknown')}
                </button>
              )}
            </label>
          ))}
          {Object.entries(fields).map(([k, opts]) => (
            <label key={k} className="text-xs">
              {t(k === 'read' ? 'status' : k === 'fit' ? 'match' : k)}
              <select
                className="control w-full mt-1"
                value={filters[k] ?? ''}
                onChange={(e) => change({ [k]: e.target.value })}
              >
                <option value="">{t('any')}</option>
                {opts.map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
