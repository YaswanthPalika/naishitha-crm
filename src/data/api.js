// Read access to data. When the backend is ready, replace the bodies of these
// functions with fetch() calls — the rest of the app stays the same.

import { readAll, writeAll, newId } from './db';
import { REMOTE, listRemote } from './remote';

const LATENCY = 120;
export const sleep = (ms = LATENCY) => new Promise((res) => setTimeout(res, ms));

const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

export async function list(name) {
  if (REMOTE) return listRemote(name);
  await sleep();
  return clone(readAll(name));
}

// ---- low-level write helpers used by services.js (synchronous, in-memory) ----

export function all(name) {
  return readAll(name);
}

export function find(name, id) {
  return readAll(name).find((r) => r.id === id) ?? null;
}

export function insert(name, row) {
  const rec = { id: newId(), ...row };
  writeAll(name, [rec, ...readAll(name)]);
  return rec;
}

export function update(name, id, patch) {
  let updated = null;
  writeAll(
    name,
    readAll(name).map((r) => {
      if (r.id !== id) return r;
      updated = { ...r, ...(typeof patch === 'function' ? patch(r) : patch) };
      return updated;
    }),
  );
  if (!updated) throw new Error('Record not found. It may have been removed.');
  return updated;
}

export function remove(name, id) {
  writeAll(name, readAll(name).filter((r) => r.id !== id));
}
