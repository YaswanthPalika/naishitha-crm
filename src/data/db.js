// A small localStorage-backed database used until the real backend is ready.
// Screens never touch this file directly: they go through `api.js` and
// `services.js`, so switching to HTTP calls later only changes those files.

import { buildSeed } from './seed';
import { buildDemoSales } from './demoSales';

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
  'audit',
  'ornaments',
  'settings',
  'dispatches',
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
  if (storageGet(VERSION_KEY) !== SEED_VERSION) {
    resetDatabase();
    return;
  }
  addMissingCollections();
  migrateAdminLogins();
  addDemoSales();
}

const DEMO_SALES_KEY = `${PREFIX}migrated-demo-sales`;

/** Older demo data had no sales waiting for approval: add a few once per browser. */
function addDemoSales() {
  if (storageGet(DEMO_SALES_KEY) === '1') return;
  const sales = readAll('sales');
  if (!sales.some((s) => String(s.id).startsWith('sale-demo-'))) {
    const demo = buildDemoSales({
      customers: readAll('customers'),
      branches: readAll('branches'),
      rates: readAll('rates'),
      users: readAll('users'),
      existingSales: sales,
    });
    if (demo.length) writeAll('sales', [...demo, ...sales]);
  }
  storageSet(DEMO_SALES_KEY, '1');
}

/** Collections added in later versions start with their default (seed) contents. */
function addMissingCollections() {
  const missing = COLLECTIONS.filter((name) => storageGet(PREFIX + name) === null);
  if (!missing.length) return;
  const seed = buildSeed();
  for (const name of missing) storageSet(PREFIX + name, JSON.stringify(seed[name] ?? []));
}

const LOGINS_KEY = `${PREFIX}migrated-admin-logins`;

/**
 * Data saved by older versions, run once per browser:
 * adds the GST admin if it is missing, then renames the two head office logins
 * (super admin "admin" → "naishitha", GST admin "gstadmin" → "admin").
 * Only the seeded accounts are touched, and only while they still have their old usernames.
 */
function migrateAdminLogins() {
  if (storageGet(LOGINS_KEY) === '1') return;
  let users = readAll('users');
  const taken = (name, exceptId) => users.some((u) => u.username === name && u.id !== exceptId);
  if (!users.some((u) => u.id === 'u-gst')) {
    const gst = buildSeed().users.find((u) => u.id === 'u-gst');
    if (gst) users = [...users, { ...gst, username: 'gstadmin', active: gst.active ?? true }];
  }
  users = users.map((u) => (u.id === 'u-admin' && u.username === 'admin' && !taken('naishitha', u.id) ? { ...u, username: 'naishitha' } : u));
  users = users.map((u) => (u.id === 'u-gst' && u.username === 'gstadmin' && !taken('admin', u.id) ? { ...u, username: 'admin' } : u));
  writeAll('users', users);
  storageSet(LOGINS_KEY, '1');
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
