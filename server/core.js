// The live API, independent of where the data is stored. supabase/functions/api/index.ts feeds it
// requests and a small database adapter (Postgres); scripts/test-server.mjs feeds it an in-memory one.
//
// Security model
// - The browser never touches the tables (they are in a private schema with row level security on).
// - Every request except login carries a signed session token. The user is re-read from the database on
//   each request, so switching an account off or changing its password ends its sessions at once.
// - Each role only receives the rows it may see (viewFor). Business rules run here, not in the browser,
//   with the signed-in user taken from the database, never from the request.

import * as impl from '../src/data/serviceImpl.js';
import { COLLECTIONS } from '../src/data/collections.js';
import { begin, end } from './store.js';
import { hiddenBillNos, isGstBill, isToday, isTodayCustomer, registerView } from '../src/data/selectors.js';
import { todayKey } from '../src/lib/format.js';
import { USER_ARG } from './userArgs.generated.js';
import { hashPassword, checkPassword } from './password.js';

export { hashPassword };
export { registerView, hiddenBillNos, isGstBill }; // used by scripts/test-server.mjs

const SESSION_HOURS = 12;
const MAX_FAILURES = 5; // wrong passwords per username…
const LOCK_MINUTES = 15; // …within this many minutes locks the username for that long
const MAX_PHOTO_CHARS = 2_500_000; // ~1.8 MB picture
const PHOTO_TYPES = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// Never callable from the browser (handled separately, or not on the live system).
const BLOCKED = new Set(['login', 'changePassword', 'resetDemoData', 'rateLocked']);

class HttpError extends Error {
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}
const deny = (msg = 'You do not have permission to do this.') => new HttpError(403, msg);

// ---------------------------------------------------------------- crypto helpers

const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (s) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));

const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

async function signToken(user, secret, now) {
  const payload = b64url(enc.encode(JSON.stringify({ sub: user.id, v: user.tokenVersion ?? 0, exp: now + SESSION_HOURS * 3600_000 })));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload));
  return `${payload}.${b64url(sig)}`;
}

async function readToken(token, secret, now) {
  const [payload, sig] = String(token ?? '').split('.');
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64url(sig), enc.encode(payload));
    if (!ok) return null;
    const data = JSON.parse(new TextDecoder().decode(unb64url(payload)));
    return data.exp > now ? data : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- helpers

const isSuper = (u) => u?.role === 'admin' && !u?.gstOnly;
const SECRET_KEYS = ['password', 'passwordHash', 'tokenVersion'];

function withoutSecrets(u) {
  const out = { ...u };
  for (const k of SECRET_KEYS) delete out[k];
  return out;
}

/** Deep copy without password fields anywhere (used on values returned to the browser). */
function scrubSecrets(value) {
  if (Array.isArray(value)) return value.map(scrubSecrets);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (!SECRET_KEYS.includes(k)) out[k] = scrubSecrets(v);
    return out;
  }
  return value;
}

/** How someone who isn't the super admin sees the super admin account. */
const maskedSuper = (u) => ({ id: u.id, name: 'Head office', username: 'headoffice', role: 'admin', gstOnly: true, hidden: true, active: true, branchId: null });

// One request at a time runs the business rules, which share the in-memory store.
let queue = Promise.resolve();
function exclusive(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

function loadUser(state, session) {
  const user = state.users?.find((u) => u.id === session?.sub);
  if (!user || !user.active || (user.tokenVersion ?? 0) !== session.v) throw new HttpError(401, 'Your session has ended. Please sign in again.');
  if (user.branchId) {
    const branch = state.branches?.find((b) => b.id === user.branchId);
    if (!branch?.active) throw new HttpError(401, 'Your branch is currently inactive. Contact head office.');
  }
  return user;
}

// ---------------------------------------------------------------- what each role may see

/**
 * The collections as `viewer` may see them.
 * - Super admin: everything (no passwords).
 * - GST admin: GST bills only; non-GST payouts removed from cash with the register figures shifted so
 *   the books stay continuous (same rule as registerView); no refinery dispatches; the super admin masked.
 * - Branch manager: own branch only; bills, estimates and cash of today only; customers seen today or tied
 *   to the branch's open work; other branches' staff reduced to name and role.
 */
export function viewFor(state, viewer, names) {
  const want = new Set(names);
  const out = {};
  const superViewer = isSuper(viewer);
  const superUsers = (state.users ?? []).filter(isSuper);
  const superIds = new Set(superUsers.map((u) => u.id));

  const users = (state.users ?? []).map((u) => {
    if (u.id === viewer.id) return withoutSecrets(u);
    if (!superViewer && isSuper(u)) return maskedSuper(u);
    if (viewer.role !== 'admin' && u.branchId !== viewer.branchId) {
      return { id: u.id, name: u.name, username: u.username, role: u.role, gstOnly: !!u.gstOnly, branchId: u.branchId, active: u.active };
    }
    return withoutSecrets(u);
  });

  let c = { ...state, users };

  if (viewer.role === 'admin' && viewer.gstOnly) {
    const hidden = hiddenBillNos(state.transactions ?? [], true);
    const hiddenTxn = new Set((state.transactions ?? []).filter((t) => !isGstBill(t)).map((t) => t.id));
    const isHiddenCash = (e) => e.ref && hidden.has(e.ref) && (e.category === 'payout' || e.category === 'payout_reversal');
    const saleById = Object.fromEntries((state.sales ?? []).map((s) => [s.id, s]));
    const scrub = (r) => {
      if (!(hiddenTxn.has(r.transactionId) || (r.billNo && hidden.has(r.billNo)))) return r;
      const x = { ...r };
      delete x.transactionId;
      delete x.billNo;
      return x;
    };
    c = {
      ...c,
      transactions: (state.transactions ?? []).filter(isGstBill),
      sales: (state.sales ?? []).filter((s) => !hiddenTxn.has(s.transactionId) && (s.status !== 'billed' || s.gstWithheld)),
      cash: (state.cash ?? []).filter((e) => !isHiddenCash(e)),
      registers: (state.registers ?? []).map((r) => registerView(state.registers, state.cash ?? [], r.branchId, r.date, hidden).register),
      dispatches: [],
      audit: (state.audit ?? []).filter((r) => {
        if (superIds.has(r.userId) && r.action === 'login') return false;
        if (r.entity === 'users' && superIds.has(r.refId)) return false;
        if (r.entity === 'transactions' && hiddenTxn.has(r.refId)) return false;
        if (r.entity === 'sales' && hiddenTxn.has(saleById[r.refId]?.transactionId)) return false;
        return true;
      }),
    };
    for (const name of ['estimates', 'visits', 'enquiries', 'customers', 'recoveries', 'renewals', 'leads']) if (c[name]) c[name] = c[name].map(scrub);
  }

  if (viewer.role !== 'admin') {
    const b = viewer.branchId;
    const own = (rows) => (rows ?? []).filter((r) => r.branchId === b);
    const sales = own(state.sales).filter((s) => s.status !== 'billed' || isToday(s.billedAt ?? s.updatedAt ?? s.createdAt));
    const saleVisits = new Set(sales.map((s) => s.visitId).filter(Boolean));
    c = {
      ...c,
      transactions: own(state.transactions).filter((t) => isToday(t.createdAt)),
      estimates: own(state.estimates).filter((e) => isToday(e.createdAt)),
      sales,
      visits: own(state.visits).filter((v) => isToday(v.createdAt) || saleVisits.has(v.id)),
      enquiries: own(state.enquiries).filter((e) => !e.closedAt || isToday(e.createdAt) || isToday(e.closedAt)),
      leads: own(state.leads),
      renewals: own(state.renewals),
      recoveries: own(state.recoveries),
      registers: own(state.registers),
      cash: own(state.cash).filter((e) => e.date === todayKey()),
      attendance: own(state.attendance),
      dispatches: [],
      audit: [],
      messages: (state.messages ?? []).filter((m) => m.toBranchId === b || m.toBranchId === 'all' || m.fromBranchId === b || m.fromUserId === viewer.id),
    };
    const linked = new Set();
    for (const name of ['transactions', 'estimates', 'sales', 'visits', 'enquiries', 'leads', 'renewals', 'recoveries']) {
      for (const r of c[name]) if (r.customerId) linked.add(r.customerId);
    }
    c.customers = (state.customers ?? []).filter((x) => linked.has(x.id) || (x.branchId === b && isTodayCustomer(x)));
  }

  // Anyone but the super admin: the super admin's name never appears. Whole values equal to their name or
  // username become "Head office"; inside audit descriptions the exact name / username is replaced
  // (case-sensitive, so the company name "Naishitha Gold" is left alone).
  let hideNames = null;
  if (!superViewer && superUsers.length) {
    const exact = new Set(superUsers.flatMap((u) => [u.name, u.username]).filter(Boolean));
    const words = [...exact].filter((w) => w.length > 2).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((x, y) => y.length - x.length);
    const re = words.length ? new RegExp(`\\b(${words.join('|')})\\b`, 'g') : null;
    const fix = (v, key) => {
      if (typeof v === 'string') return exact.has(v) ? 'Head office' : key === 'description' && re ? v.replace(re, 'Head office') : v;
      if (Array.isArray(v)) return v.map((x) => fix(x));
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x, k)]));
      return v;
    };
    hideNames = fix;
  }

  for (const name of want) {
    let rows = c[name] ?? [];
    if (hideNames && name !== 'users') rows = hideNames(rows);
    out[name] = rows;
  }
  return out;
}

/** Every "photo:<id>" reference in some data. */
function photoRefs(value, found = new Set()) {
  if (typeof value === 'string') {
    if (value.startsWith('photo:')) found.add(value.slice(6));
  } else if (Array.isArray(value)) value.forEach((v) => photoRefs(v, found));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => photoRefs(v, found));
  return found;
}

/** Moves pictures out of changed records into the photos table, leaving "photo:<id>" behind. */
function extractPhotos(row, photos) {
  if (typeof row === 'string') {
    if (!row.startsWith('data:')) return row;
    if (row.length > MAX_PHOTO_CHARS) throw new HttpError(413, 'A photo is too large. Retake it and try again.');
    if (!PHOTO_TYPES.test(row)) throw new HttpError(400, 'Only JPEG, PNG or WebP photos can be saved.');
    const id = crypto.randomUUID();
    photos.push({ id, data: row });
    return `photo:${id}`;
  }
  if (Array.isArray(row)) return row.map((v) => extractPhotos(v, photos));
  if (row && typeof row === 'object') {
    for (const k of Object.keys(row)) row[k] = extractPhotos(row[k], photos);
  }
  return row;
}

// ---------------------------------------------------------------- request handler

/**
 * Handles one API request. Returns { status, body }.
 * db: { loadState({ audit }), write(fn(tx)), photos(ids), failures(username, sinceIso), addFailure(username), clearFailures(username) }
 *   tx: { loadState(), save(changes, photos) } — write() runs fn inside one transaction holding a lock.
 */
export async function handle(body, token, db, { secret, now = Date.now() }) {
  try {
    if (!secret || secret.length < 32) throw new HttpError(500, 'The server is not set up yet (APP_SECRET missing).');
    if (!body || typeof body !== 'object') throw new HttpError(400, 'Bad request.');
    const result = await route(body, token, db, secret, now);
    return { status: 200, body: result };
  } catch (err) {
    if (err instanceof HttpError) return { status: err.status, body: { error: err.message, ...(err.field ? { field: err.field } : {}) } };
    if (err?.userFacing) return { status: 400, body: { error: err.message, ...(err.field ? { field: err.field } : {}) } };
    console.error(err);
    return { status: 500, body: { error: 'Something went wrong on the server. Try again.' } };
  }
}

async function route(body, token, db, secret, now) {
  const { action } = body;
  if (action === 'login') return login(body, db, secret, now);

  const session = await readToken(token, secret, now);
  if (!session) throw new HttpError(401, 'Your session has ended. Please sign in again.');

  if (action === 'list') {
    const names = Array.isArray(body.names) ? body.names.filter((n) => typeof n === 'string') : [];
    if (!names.length || names.some((n) => !COLLECTIONS.includes(n))) throw new HttpError(400, 'Bad request.');
    const state = await db.loadState({ audit: names.includes('audit') });
    const user = loadUser(state, session);
    if (names.includes('audit') && user.role !== 'admin') throw deny();
    return { collections: viewFor(state, user, names) };
  }

  if (action === 'photos') {
    const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === 'string').slice(0, 60) : [];
    const state = await db.loadState({ audit: false });
    const user = loadUser(state, session);
    const visible = photoRefs(viewFor(state, user, COLLECTIONS.filter((n) => n !== 'audit')));
    const allowed = ids.filter((id) => visible.has(id));
    return { photos: allowed.length ? await db.photos(allowed) : {} };
  }

  if (action === 'changePassword') return changePassword(body, session, db, secret, now);

  if (action === 'service') {
    const { name } = body;
    if (typeof name !== 'string' || BLOCKED.has(name) || typeof impl[name] !== 'function' || !Object.hasOwn(USER_ARG, name)) throw new HttpError(400, 'Unknown action.');
    const args = Array.isArray(body.args) ? body.args.slice(0, 8) : [];
    return db.write(async (tx) => {
      const state = await tx.loadState();
      const user = loadUser(state, session);
      const idx = USER_ARG[name];
      if (idx >= 0) {
        while (args.length < idx) args.push(undefined);
        args[idx] = { ...user };
      }
      gstAdminAmounts(name, args, state, user);
      const { result, changes } = await exclusive(async () => {
        begin(state);
        try {
          const r = await impl[name](...args);
          return { result: r, changes: end() };
        } catch (e) {
          end();
          throw e;
        }
      });
      const photos = [];
      for (const ch of changes.values()) {
        if (!ch.row) continue;
        extractPhotos(ch.row, photos);
        if (ch.collection === 'users' && ch.row.password) {
          ch.row.passwordHash = await hashPassword(ch.row.password);
          delete ch.row.password;
          ch.row.tokenVersion = (ch.row.tokenVersion ?? 0) + 1; // a new password signs that person out everywhere
        }
      }
      await tx.save([...changes.values()], photos);
      return { result: scrubSecrets(result ?? null) };
    });
  }

  throw new HttpError(400, 'Unknown action.');
}

/**
 * The GST admin types register amounts as they see them (see registerView). Turn them back into real cash:
 * opening − hiddenBefore, closing count − hiddenNet.
 */
function gstAdminAmounts(name, args, state, user) {
  if (!(user.role === 'admin' && user.gstOnly)) return;
  if (!['openRegister', 'updateOpening', 'closeRegister'].includes(name)) return;
  const hidden = hiddenBillNos(state.transactions ?? [], true);
  const v = registerView(state.registers ?? [], state.cash ?? [], args[0], todayKey(), hidden);
  const n = Number(args[1]);
  if (!Number.isFinite(n)) return;
  args[1] = name === 'closeRegister' ? n - v.hiddenNet : n - v.hiddenBefore;
}

async function login(body, db, secret, now) {
  const username = String(body.username ?? '').trim().toLowerCase().slice(0, 60);
  const password = String(body.password ?? '').slice(0, 200);
  if (!username || !password) throw new HttpError(400, 'Enter your username and password.');
  const since = new Date(now - LOCK_MINUTES * 60_000).toISOString();
  if ((await db.failures(username, since)) >= MAX_FAILURES) {
    throw new HttpError(429, `Too many wrong attempts. Try again in ${LOCK_MINUTES} minutes or ask head office to reset the password.`);
  }
  return db.write(async (tx) => {
    const state = await tx.loadState();
    const user = state.users?.find((u) => u.username?.toLowerCase() === username);
    let ok = false;
    let upgrade = null;
    if (user?.passwordHash) ok = await checkPassword(password, user.passwordHash);
    else if (user?.password) {
      ok = user.password === password; // imported from the demo data: replaced by a hash right away
      if (ok) upgrade = await hashPassword(password);
    } else await hashPassword(password); // same timing whether or not the username exists
    if (!ok) {
      await db.addFailure(username);
      throw new HttpError(401, 'Incorrect username or password.');
    }
    if (!user.active) throw new HttpError(403, 'This account has been deactivated. Contact head office.');
    if (user.branchId && !state.branches?.find((b) => b.id === user.branchId)?.active) throw new HttpError(403, 'Your branch is currently inactive. Contact head office.');
    await db.clearFailures(username);
    const at = new Date(now).toISOString();
    const updated = { ...user, lastLoginAt: at, ...(upgrade ? { passwordHash: upgrade } : {}) };
    delete updated.password;
    const entry = { id: crypto.randomUUID(), at, userId: user.id, userName: user.name, action: 'login', entity: 'users', refId: user.id, description: `Signed in as ${user.username}` };
    await tx.save([{ collection: 'users', id: user.id, row: updated }, { collection: 'audit', id: entry.id, row: entry }], []);
    return { token: await signToken(updated, secret, now), user: withoutSecrets(updated) };
  });
}

async function changePassword(body, session, db, secret, now) {
  return db.write(async (tx) => {
    const state = await tx.loadState();
    const user = loadUser(state, session);
    if (user.role !== 'admin') throw deny('Only head office can change passwords.');
    const current = String(body.current ?? '');
    const next = String(body.next ?? '');
    const ok = user.passwordHash ? await checkPassword(current, user.passwordHash) : user.password === current;
    if (!ok) throw new HttpError(400, 'Current password is incorrect.');
    if (next.length < 8) throw new HttpError(400, 'New password must be at least 8 characters.');
    const updated = { ...user, passwordHash: await hashPassword(next), tokenVersion: (user.tokenVersion ?? 0) + 1 };
    delete updated.password;
    const entry = { id: crypto.randomUUID(), at: new Date(now).toISOString(), userId: user.id, userName: user.name, action: 'password_changed', entity: 'users', refId: user.id, description: 'Changed own password' };
    await tx.save([{ collection: 'users', id: user.id, row: updated }, { collection: 'audit', id: entry.id, row: entry }], []);
    return { result: true, token: await signToken(updated, secret, now) };
  });
}
