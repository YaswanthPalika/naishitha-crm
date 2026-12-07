import { useEffect } from 'react';
import { useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { list } from './api';
import { COMPANY, ORNAMENT_TYPES } from '../config';
import { rateSummary } from '../lib/rates';
import { todayKey } from '../lib/format';
import { REMOTE } from './remote';

// Who is signed in (set by AuthContext). Only the super admin may know the super admin account exists:
// for everyone else it shows up as "Head office" and is left out of user lists.
let viewer = null;
export const setViewer = (u) => {
  viewer = u;
};
const isSuper = (u) => u?.role === 'admin' && !u?.gstOnly;
const masked = new WeakMap();
function maskUsers(rows) {
  if (isSuper(viewer) || !rows.some(isSuper)) return rows;
  if (!masked.has(rows)) {
    masked.set(rows, rows.map((u) => (isSuper(u) ? { ...u, name: 'Head office', username: 'headoffice', phone: '', email: '', gstOnly: true, hidden: true } : u)));
  }
  return masked.get(rows);
}

/**
 * Loads one or more collections.
 * const { customers, transactions, loading } = useData('customers', 'transactions');
 */
export function useData(...names) {
  const results = useQueries({
    // Live database: refresh every minute and when the app comes back to the front, so other branches' work shows up.
    queries: names.map((name) => ({
      queryKey: [name],
      queryFn: () => list(name),
      ...(REMOTE ? { staleTime: 20_000, refetchInterval: 60_000, refetchOnWindowFocus: true } : { staleTime: Infinity }),
    })),
  });
  const out = { loading: results.some((r) => r.isPending), error: results.find((r) => r.error)?.error ?? null };
  names.forEach((name, i) => {
    out[name] = name === 'users' ? maskUsers(results[i].data ?? []) : results[i].data ?? [];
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
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'photo' }); // photos never change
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
    if (REMOTE) return undefined;
    let timer;
    const onStorage = (e) => {
      if (!e.key?.startsWith('ngcrm:') || e.key === 'ngcrm:session') return;
      clearTimeout(timer);
      timer = setTimeout(() => qc.invalidateQueries(), 150);
    };
    window.addEventListener('storage', onStorage);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, [qc]);
}

/** Company details for bills: what head office saved in Company settings, over the built-in defaults. */
export function useCompany() {
  const { settings } = useData('settings');
  const saved = settings.find((r) => r.id === 'company');
  const merged = { ...COMPANY };
  if (saved) for (const [k, v] of Object.entries(saved)) if (v !== '' && v != null && k !== 'id') merged[k] = v;
  return merged;
}

/** Active ornament names from the Ornament master (falls back to the built-in list). */
export function useOrnamentNames(current) {
  const { ornaments } = useData('ornaments');
  const names = ornaments.length
    ? [...ornaments].filter((o) => o.active !== false).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map((o) => o.name)
    : ORNAMENT_TYPES;
  // Keep a value that was picked before the ornament was switched off, so old rows still show it.
  return current && !names.includes(current) ? [...names, current] : names;
}

/** Today's gold rate as set by head office (see lib/rates.js): { rate, isToday, previous, change, loading }. */
export function useTodayRate() {
  const { rates, loading } = useData('rates');
  return { ...rateSummary(rates, todayKey()), loading };
}
