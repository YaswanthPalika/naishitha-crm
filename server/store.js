// Server stand-in for src/data/api.js: the business rules read and write an in-memory copy of the
// database loaded for one request, and every change is recorded so it can be saved in one transaction.

let state = null;

export function begin(collections) {
  state = { cols: collections, changes: new Map() };
}

/** Ends the run and returns the changes: Map of "collection\u0000id" → { collection, id, row | null }. */
export function end() {
  const changes = state?.changes ?? new Map();
  state = null;
  return changes;
}

function rows(name) {
  if (!state) throw new Error('No request in progress.');
  if (!state.cols[name]) state.cols[name] = [];
  return state.cols[name];
}

function mark(collection, id, row) {
  const key = `${collection}\u0000${id}`;
  state.changes.delete(key); // re-add so the order of changes stays the order things happened
  state.changes.set(key, { collection, id, row });
}

export const sleep = async () => {};

export const all = (name) => rows(name);

export const find = (name, id) => rows(name).find((r) => r.id === id) ?? null;

export function insert(name, row) {
  const rec = { id: crypto.randomUUID(), ...row };
  state.cols[name] = [rec, ...rows(name)];
  mark(name, rec.id, rec);
  return rec;
}

export function update(name, id, patch) {
  let updated = null;
  state.cols[name] = rows(name).map((r) => {
    if (r.id !== id) return r;
    updated = { ...r, ...(typeof patch === 'function' ? patch(r) : patch) };
    return updated;
  });
  if (!updated) {
    const err = new Error('Record not found. It may have been removed.');
    err.userFacing = true;
    throw err;
  }
  mark(name, id, updated);
  return updated;
}

export function remove(name, id) {
  state.cols[name] = rows(name).filter((r) => r.id !== id);
  mark(name, id, null);
}
