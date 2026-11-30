// A small localStorage-backed database used until the real backend is ready.
// Screens never touch this file directly: they go through `api.js` and
// `services.js`, so switching to HTTP calls later only changes those files.

import { buildSeed } from './seed';

const PREFIX = 'ngcrm:';
const VERSION_KEY = `${PREFIX}version`;
const SEED_VERSION = '2';

export const COLLECTIONS = [
  'branches',
  'users',
  'customers',
  'estimates',
  'transactions',
  'visits',
  'leads',
  'enquiries',
  'renewals',
  'recoveries',
  'registers',
  'cash',
  'attendance',
  'messages',
  'rates',
  'sales',
];

const cache = new Map();

function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.error('Could not save data to browser storage', err);
    return false;
  }
}

// Another tab (e.g. head office approving a sale) changed the data: drop our cached copy.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key?.startsWith(PREFIX)) cache.delete(e.key.slice(PREFIX.length));
  });
}

export function ensureSeeded() {
  if (storageGet(VERSION_KEY) === SEED_VERSION) return;
  resetDatabase();
}

export function resetDatabase() {
  const seed = buildSeed();
  cache.clear();
  for (const name of COLLECTIONS) {
    storageSet(PREFIX + name, JSON.stringify(seed[name] ?? []));
  }
  storageSet(VERSION_KEY, SEED_VERSION);
}

export function readAll(name) {
  if (!cache.has(name)) {
    const raw = storageGet(PREFIX + name);
    let rows = [];
    try {
      rows = raw ? JSON.parse(raw) : [];
    } catch {
      rows = [];
    }
    cache.set(name, rows);
  }
  return cache.get(name);
}

export function writeAll(name, rows) {
  if (!storageSet(PREFIX + name, JSON.stringify(rows))) {
    throw new Error('Browser storage is full (too many photos). Remove a few photos or reset the demo data in Settings.');
  }
  cache.set(name, rows);
}

export const newId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
