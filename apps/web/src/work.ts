import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
export async function api(path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const r = await fetch('/api/v1/' + path, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json', 'X-Jobs-CSRF': 'workspace' },
          body: JSON.stringify(body),
        }),
  });
  if (r.status === 401) window.location.replace('/login');
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
export function useWrite() {
  const client = useQueryClient();
  const { t } = useTranslation();
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(''), 3200);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [notice]);
  const refresh = () => client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
  const write = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body: unknown }) =>
      api(path, method, body),
    onMutate: () => setNotice(''),
    onSuccess: async (result) => {
      setNotice(
        t(
          result && typeof result === 'object' && 'duplicate' in result && result.duplicate
            ? 'duplicate'
            : 'savedOk',
        ),
      );
      await refresh();
    },
    onError: async (e) => {
      if (e.message === '409') await refresh();
    },
  });
  return {
    ...write,
    notice: write.error ? t(write.error.message === '409' ? 'conflict' : 'failed') : notice,
  };
}
