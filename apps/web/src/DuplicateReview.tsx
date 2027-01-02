import { useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api, useWrite } from './work';
import { detailResult } from '@jobs/contracts';
import { X, GitMerge } from 'lucide-react';

type Item = {
  id: string;
  title: string;
  employer: string | null;
  location: string | null;
  skills: string | null;
  experience: string | null;
  seen: string;
  excerpt: string;
  expires: string | null;
};
type Pair = { left: Item; right: Item; reason: string; state: string; revision: number };
type Review = { snapshot: string; pairs: Pair[] };
function Compare({ item, account }: { item: Item; account: string }) {
  const { t, i18n } = useTranslation();
  const { data, error } = useQuery({
    queryKey: ['compare', account, item.id],
    queryFn: async () => detailResult.parse(await api('jobs/' + item.id)),
  });
  return (
    <article className="min-w-0 rounded-xl border border-line p-4">
      <h3 className="font-semibold">{item.title}</h3>
      <p className="text-sm text-subtle">
        {[item.employer, item.location, item.experience].filter(Boolean).join(' · ')}
      </p>
      <p className="my-2 text-sm">{item.skills}</p>
      <p className="text-xs text-subtle">
        {t('seen')} · {new Date(item.seen).toLocaleDateString(i18n.language)}{' '}
        {data && ' · ' + data.score + '/100'}
      </p>
      {data?.sources.map((s) => (
        <a target="_blank" rel="noreferrer" key={s.url} className="mr-3 text-xs underline" href={s.url}>
          {new URL(s.url).hostname} ↗
        </a>
      ))}
      {error && <p role="alert">{t('error')}</p>}
      <p className="mt-3 max-h-64 overflow-y-auto whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">
        {data?.body ?? item.excerpt}
      </p>
    </article>
  );
}
export function DuplicateReview({ account, reset }: { account: string; reset: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('pending');
  const [index, setIndex] = useState(0);
  const { t } = useTranslation();
  const w = useWrite();
  const q = useQuery({
    queryKey: ['duplicates', account],
    enabled: open,
    queryFn: async () => (await api('duplicates')) as Review,
  });
  const rows = q.data?.pairs.filter((p) => p.state === tab) ?? [];
  const pos = Math.max(0, Math.min(index, rows.length - 1));
  const pair = rows[pos];
  function change(action: string) {
    if (!pair || !q.data) return;
    w.mutate(
      {
        path: 'duplicates',
        method: 'POST',
        body: {
          action,
          snapshot: q.data.snapshot,
          revision: pair.revision,
          left: pair.left.id,
          right: pair.right.id,
        },
      },
      { onSuccess: reset },
    );
  }
  return (
    <>
      <button
        className="control"
        onClick={() => {
          setOpen(true);
          ref.current?.showModal();
        }}
      >
        <GitMerge size={15} />
        {t('duplicateReview')}
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        className="m-auto max-h-[90dvh] w-[95vw] max-w-4xl overflow-auto rounded-2xl border border-line bg-surface p-4 text-ink backdrop:bg-black/40 md:p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">{t('duplicateReview')}</h2>
          <button className="control" aria-label={t('close')} onClick={() => ref.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <div className="my-4 flex flex-wrap gap-2">
          {['pending', 'automatic', 'merge', 'separate'].map((k) => (
            <button
              key={k}
              className="control aria-pressed:bg-ink aria-pressed:text-surface"
              aria-pressed={tab === k}
              onClick={() => {
                setTab(k);
                setIndex(0);
              }}
            >
              {t('pair_' + k)} · {q.data?.pairs.filter((p) => p.state === k).length ?? 0}
            </button>
          ))}
        </div>
        {q.isError ? (
          <button onClick={() => void q.refetch()}>{t('retry')}</button>
        ) : q.isLoading ? (
          <p>{t('loading')}</p>
        ) : !pair ? (
          <p className="my-8 text-center text-subtle">{t('noPairs')}</p>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between gap-2 text-sm">
              <span>{t('why_' + pair.reason)}</span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  className="control"
                  disabled={!pos}
                  aria-label={t('previous')}
                  onClick={() => setIndex(pos - 1)}
                >
                  ←
                </button>
                {pos + 1} / {rows.length}
                <button
                  className="control"
                  disabled={pos + 1 === rows.length}
                  aria-label={t('next')}
                  onClick={() => setIndex(pos + 1)}
                >
                  →
                </button>
              </div>
            </div>
            <div key={pair.left.id + pair.right.id} className="grid gap-3 md:grid-cols-2">
              <Compare account={account} item={pair.left} />
              <Compare account={account} item={pair.right} />
            </div>
            <p className="my-4 text-sm text-subtle">{t('mergeHint')}</p>
            <div className="flex flex-wrap gap-3">
              {(tab === 'pending'
                ? ['merge', 'separate']
                : tab === 'automatic'
                  ? ['separate']
                  : ['undo']
              ).map((a) => (
                <button
                  key={a}
                  disabled={w.isPending || q.isFetching}
                  className={a === 'merge' ? 'primary' : 'control'}
                  onClick={() => change(a)}
                >
                  {t('action_' + a)}
                </button>
              ))}
            </div>
          </>
        )}
        <span aria-live="polite">{w.notice}</span>
      </dialog>
    </>
  );
}
