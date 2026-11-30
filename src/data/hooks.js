import { useEffect } from 'react';
import { useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { list } from './api';

/**
 * Loads one or more collections.
 * const { customers, transactions, loading } = useData('customers', 'transactions');
 */
export function useData(...names) {
  const results = useQueries({
    queries: names.map((name) => ({ queryKey: [name], queryFn: () => list(name), staleTime: Infinity })),
  });
  const out = { loading: results.some((r) => r.isPending), error: results.find((r) => r.error)?.error ?? null };
  names.forEach((name, i) => {
    out[name] = results[i].data ?? [];
  });
  return out;
}

/**
 * Wraps a service call: shows a success/error toast and refreshes data.
 * const save = useAction(services.saveLead, { success: 'Lead saved' });
 * const result = await save.run(args...); // false if it failed, else the result (or true)
 */
export function useAction(fn, { success } = {}) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (args) => fn(...args),
    onSuccess: (result) => {
      // Refresh app data, but don't re-fetch live market rates on every save.
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'market-rates' });
      const msg = typeof success === 'function' ? success(result) : success;
      if (msg) notifications.show({ color: 'green', title: 'Done', message: msg });
    },
    onError: (err) => {
      notifications.show({ color: 'red', title: 'Could not complete', message: err?.message ?? 'Something went wrong.', autoClose: 6000 });
    },
  });
  return {
    run: async (...args) => {
      try {
        return (await m.mutateAsync(args)) ?? true;
      } catch {
        return false;
      }
    },
    loading: m.isPending,
  };
}

/** Refreshes screens when another browser tab changes the data (e.g. an admin approval). */
export function useStorageSync() {
  const qc = useQueryClient();
  useEffect(() => {
    let timer;
    const onStorage = (e) => {
      if (!e.key?.startsWith('ngcrm:') || e.key === 'ngcrm:session' || e.key === 'ngcrm:market-history') return;
      clearTimeout(timer);
      timer = setTimeout(() => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'market-rates' }), 150);
    };
    window.addEventListener('storage', onStorage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, [qc]);
}
