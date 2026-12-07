// Talks to the live database (a Supabase edge function, see supabase/README.md).
// When VITE_API_URL is not set the app runs on the in-browser demo data instead.

export const API_URL = (import.meta.env?.VITE_API_URL ?? '').replace(/\/$/, '');
export const REMOTE = Boolean(API_URL);

const TOKEN_KEY = 'ngcrm:token';
const USER_KEY = 'ngcrm:session-user';

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

/** The signed-in user saved at login, used to show the app before the user list has loaded. */
export function savedUser() {
  try {
    return getToken() ? JSON.parse(localStorage.getItem(USER_KEY) ?? 'null') : null;
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    /* ignore */
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    /* ignore */
  }
}

// AuthContext registers this so an expired or revoked session signs the person out.
let onSignedOut = () => {};
export const setSignedOutHandler = (fn) => {
  onSignedOut = fn;
};

/** One call to the server. Throws an Error with a message that is safe to show. */
export async function call(action, body = {}) {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
      body: JSON.stringify({ action, ...body }),
    });
  } catch {
    throw new Error('No connection to the server. Check the internet and try again.');
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (res.status === 401 && action !== 'login') {
    clearSession();
    onSignedOut();
  }
  if (!res.ok) {
    const err = new Error(data?.error ?? 'Something went wrong on the server. Try again.');
    if (data?.field) err.field = data.field;
    throw err;
  }
  return data;
}

// Screens ask for collections one by one; requests made in the same moment are sent together.
let pending = null;
export function listRemote(name) {
  if (!pending) {
    const batch = { names: new Set(), waiters: [] };
    pending = batch;
    setTimeout(() => {
      pending = null;
      call('list', { names: [...batch.names] }).then(
        (data) => batch.waiters.forEach((w) => w.resolve(data.collections?.[w.name] ?? [])),
        (err) => batch.waiters.forEach((w) => w.reject(err)),
      );
    }, 10);
  }
  return new Promise((resolve, reject) => {
    pending.names.add(name);
    pending.waiters.push({ name, resolve, reject });
  });
}

// Photos are stored apart from the records; records carry "photo:<id>" and screens load them on demand.
export const isPhotoRef = (v) => typeof v === 'string' && v.startsWith('photo:');
let photoBatch = null;
export function fetchPhoto(ref) {
  if (!photoBatch) {
    const batch = { ids: new Set(), waiters: [] };
    photoBatch = batch;
    setTimeout(() => {
      photoBatch = null;
      call('photos', { ids: [...batch.ids] }).then(
        (data) => batch.waiters.forEach((w) => w.resolve(data.photos?.[w.id] ?? null)),
        (err) => batch.waiters.forEach((w) => w.reject(err)),
      );
    }, 10);
  }
  const id = ref.slice('photo:'.length);
  return new Promise((resolve, reject) => {
    photoBatch.ids.add(id);
    photoBatch.waiters.push({ id, resolve, reject });
  });
}
