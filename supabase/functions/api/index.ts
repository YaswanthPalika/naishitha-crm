// Supabase edge function: the only way into the database. Deploy with `npm run deploy:api`.
// Secrets it needs (set once with `npx supabase secrets set ...`):
//   APP_SECRET       long random string that signs sign-in sessions (never share it)
//   ALLOWED_ORIGINS  comma-separated web addresses allowed to call it, e.g. https://main.xxxx.amplifyapp.com
// SUPABASE_DB_URL is provided by Supabase automatically.
import postgres from 'npm:postgres@3.4.5';
import { handle } from './core.js';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 4, idle_timeout: 20 });
const SECRET = Deno.env.get('APP_SECRET') ?? '';
const ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_BODY = 12 * 1024 * 1024;
const AUDIT_LIMIT = 5000;

type Row = { collection: string; id: string; data: Record<string, unknown> };
type Change = { collection: string; id: string; row: Record<string, unknown> | null };

function group(rows: Row[]) {
  const out: Record<string, unknown[]> = {};
  for (const r of rows) (out[r.collection] ??= []).push(r.data);
  return out;
}

// deno-lint-ignore no-explicit-any
async function loadState(q: any, { audit = false } = {}) {
  const rows: Row[] = await q`select collection, id, data from app.records where collection <> 'audit' order by seq desc`;
  const state = group(rows);
  if (audit) state.audit = (await q`select data from app.records where collection = 'audit' order by seq desc limit ${AUDIT_LIMIT}`).map((r: Row) => r.data);
  return state;
}

const db = {
  loadState: (opts: { audit?: boolean }) => loadState(sql, opts),
  // deno-lint-ignore no-explicit-any
  write: (fn: (tx: any) => Promise<unknown>) =>
    sql.begin(async (q) => {
      await q`select pg_advisory_xact_lock(724001)`; // one change at a time: no duplicate bill numbers
      return fn({
        loadState: () => loadState(q),
        save: async (changes: Change[], photos: { id: string; data: string }[]) => {
          for (const p of photos) await q`insert into app.photos (id, data) values (${p.id}, ${p.data})`;
          for (const c of changes) {
            if (c.row) {
              await q`insert into app.records (collection, id, data) values (${c.collection}, ${c.id}, ${q.json(c.row)})
                      on conflict (collection, id) do update set data = excluded.data, updated_at = now()`;
            } else {
              await q`delete from app.records where collection = ${c.collection} and id = ${c.id}`;
            }
          }
        },
      });
    }),
  photos: async (ids: string[]) => {
    const rows = await sql`select id, data from app.photos where id = any(${ids})`;
    return Object.fromEntries(rows.map((r) => [r.id, r.data]));
  },
  failures: async (username: string, since: string) =>
    Number((await sql`select count(*)::int as n from app.login_failures where username = ${username} and at > ${since}`)[0].n),
  addFailure: async (username: string) => {
    await sql`insert into app.login_failures (username) values (${username})`;
  },
  clearFailures: async (username: string) => {
    await sql`delete from app.login_failures where username = ${username}`;
  },
};

function cors(origin: string | null) {
  const allowed = origin && (ORIGINS.includes(origin) || ORIGINS.includes('*')) ? origin : ORIGINS[0] ?? '';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

// Keys like __proto__ are dropped from incoming JSON.
const safeParse = (text: string) => JSON.parse(text, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v));

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  const headers = { ...cors(origin), 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Not found.' }), { status: 404, headers });
  if (origin && !ORIGINS.includes(origin) && !ORIGINS.includes('*')) {
    return new Response(JSON.stringify({ error: 'This website is not allowed to use the server.' }), { status: 403, headers });
  }
  const text = await req.text();
  if (text.length > MAX_BODY) return new Response(JSON.stringify({ error: 'Too much data in one go. Remove a few photos.' }), { status: 413, headers });
  let body;
  try {
    body = safeParse(text);
  } catch {
    return new Response(JSON.stringify({ error: 'Bad request.' }), { status: 400, headers });
  }
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const res = await handle(body, token, db, { secret: SECRET });
  return new Response(JSON.stringify(res.body), { status: res.status, headers });
});
