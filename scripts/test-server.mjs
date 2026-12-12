// Security and behaviour checks for the live API, run against an in-memory copy of the demo data.
//   npm run test:server
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const P = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(P + '/supabase/seed-demo.sql')) execFileSync('node', [P + '/scripts/make-seed.mjs', 'demo'], { stdio: 'inherit' });
const { handle, registerView, hiddenBillNos, isGstBill } = await import(pathToFileURL(P + '/supabase/functions/api/core.js').href);

// Load the demo seed SQL into an in-memory "database".
const sql = readFileSync(P + '/supabase/seed-demo.sql', 'utf8');
let seq = 0;
let records = [];
const photos = {};
for (const m of sql.matchAll(/insert into app\.records \(collection, id, data\) values \(\$NG\$(.*?)\$NG\$, \$NG\$(.*?)\$NG\$, \$NG\$(.*?)\$NG\$::jsonb\);/g)) records.push({ collection: m[1], id: m[2], data: JSON.parse(m[3]), seq: ++seq });
for (const m of sql.matchAll(/insert into app\.photos \(id, data\) values \(\$NG\$(.*?)\$NG\$, \$NG\$(.*?)\$NG\$\);/g)) photos[m[1]] = m[2];
let failures = [];
const clone = (x) => structuredClone(x);
function state(rs, audit) {
  const out = {};
  for (const r of [...rs].sort((a, b) => b.seq - a.seq)) if (r.collection !== 'audit' || audit) (out[r.collection] ??= []).push(clone(r.data));
  return out;
}
let lock = Promise.resolve();
const db = {
  loadState: async ({ audit } = {}) => state(records, audit),
  write: (fn) => {
    const run = lock.then(async () => {
      const staged = records.map((r) => ({ ...r }));
      const stagedPhotos = {};
      const res = await fn({
        loadState: async () => state(staged, false),
        save: async (changes, ph) => {
          for (const p of ph) stagedPhotos[p.id] = p.data;
          for (const c of changes) {
            const i = staged.findIndex((r) => r.collection === c.collection && r.id === c.id);
            if (!c.row) { if (i >= 0) staged.splice(i, 1); }
            else if (i >= 0) staged[i] = { ...staged[i], data: clone(c.row) };
            else staged.push({ collection: c.collection, id: c.id, data: clone(c.row), seq: ++seq });
          }
        },
      });
      records = staged; Object.assign(photos, stagedPhotos);
      return res;
    });
    lock = run.catch(() => {});
    return run;
  },
  photos: async (ids) => Object.fromEntries(ids.filter((i) => photos[i]).map((i) => [i, photos[i]])),
  failures: async (u, since) => failures.filter((f) => f.u === u && f.at > since).length,
  addFailure: async (u) => { failures.push({ u, at: new Date().toISOString() }); },
  clearFailures: async (u) => { failures = failures.filter((f) => f.u !== u); },
};
const SECRET = 'x'.repeat(40);
const api = (body, token) => handle(clone(body), token, db, { secret: SECRET });
let pass = 0, failN = 0;
const ok = (cond, msg, extra) => { if (cond) pass++; else { failN++; console.log('FAIL:', msg, extra ?? ''); } };

async function login(u, p) { const r = await api({ action: 'login', username: u, password: p }); ok(r.status === 200, `login ${u}`, r.body); return r.body.token; }
const SUP = await login('naishitha', 'admin123');
const GST = await login('admin', 'admin123');
const MGR = await login('pendurthi', 'demo123');
const MGR2 = await login('gajuwaka', 'demo123');
ok(!records.find((r) => r.collection === 'users' && r.id === 'u-admin').data.password, 'plaintext dropped on login');

// Wrong passwords lock the username.
for (let i = 0; i < 5; i++) await api({ action: 'login', username: 'suresh', password: 'nope' });
let r = await api({ action: 'login', username: 'suresh', password: 'demo123' });
ok(r.status === 429, 'lockout after 5 misses', r.status);

// Tokens
r = await api({ action: 'list', names: ['branches'] }, SUP.slice(0, -2) + 'AA');
ok(r.status === 401, 'tampered token rejected');
r = await api({ action: 'list', names: ['branches'] });
ok(r.status === 401, 'no token rejected');
r = await api({ action: 'list', names: ['nope'] }, SUP);
ok(r.status === 400, 'unknown collection rejected');

const ALL = ['branches','users','customers','estimates','transactions','visits','leads','enquiries','renewals','recoveries','registers','cash','attendance','messages','rates','sales','ornaments','settings','dispatches'];
const full = state(records, true);
const S = (await api({ action: 'list', names: [...ALL, 'audit'] }, SUP)).body.collections;
ok(S.transactions.length === full.transactions.length, 'super sees all bills');
ok(!JSON.stringify(S).includes('passwordHash'), 'super gets no hashes');

const G = (await api({ action: 'list', names: [...ALL, 'audit'] }, GST)).body.collections;
const Gs = JSON.stringify(G);
ok(G.transactions.length > 0 && G.transactions.every(isGstBill), 'gst sees only GST bills', G.transactions.length);
ok(!Gs.includes('passwordHash') && !Gs.includes('"naishitha"') && !Gs.includes('Head Office Admin'), 'gst never sees super admin name/hashes');
ok(G.users.find((u) => u.id === 'u-admin')?.hidden === true, 'super masked for gst');
ok(G.dispatches.length === 0, 'gst no dispatches');
const hidden = hiddenBillNos(full.transactions, true);
ok(G.cash.every((e) => !(hidden.has(e.ref) && e.category.startsWith('payout'))), 'gst cash has no hidden payouts');
let regOk = true;
for (const reg of G.registers) {
  const want = registerView(full.registers, full.cash, reg.branchId, reg.date, hidden);
  const got = registerView(G.registers, G.cash, reg.branchId, reg.date, new Set());
  if (Math.abs(want.balance - got.balance) > 0.001 || want.register.opening !== got.register.opening || want.register.closingCounted !== got.register.closingCounted) regOk = false;
}
ok(regOk, 'gst register figures match the old in-browser view');

const M = (await api({ action: 'list', names: ALL }, MGR)).body.collections;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
ok(['transactions','estimates','sales','visits','registers','cash','attendance','enquiries','recoveries'].every((n) => M[n].every((x) => x.branchId === 'br-1')), 'manager only own branch');
ok(M.transactions.every((t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(t.createdAt)) === today), 'manager bills today only', M.transactions.length);
ok(M.cash.every((e) => e.date === today), 'manager cash today only');
ok(M.users.filter((u) => u.branchId !== 'br-1' && u.role !== 'admin').every((u) => u.monthlySalary === undefined && u.phone === undefined), 'other branch staff trimmed');
ok(!JSON.stringify(M).includes('Head Office Admin'), 'manager never sees super admin name');
ok(M.customers.length < full.customers.length, 'manager customers limited', `${M.customers.length}/${full.customers.length}`);
r = await api({ action: 'list', names: ['audit'] }, MGR);
ok(r.status === 403, 'manager cannot read audit');

// Writes and permissions
const svc = (token, name, ...args) => api({ action: 'service', name, args }, token);
r = await svc(MGR, 'setRateForDate', { date: today, cash: 1, imps: 1, silver: 1 }, { id: 'u-admin', role: 'admin', username: 'x' });
ok(r.status === 400 && /permission/.test(r.body.error), 'manager cannot set rate even with spoofed user', r.body);
r = await svc(MGR, 'addManualCash', { branchId: 'br-2', category: 'expense', amount: 10, note: 'x' }, {});
ok(r.status === 400 && /own branch/.test(r.body.error), 'manager cannot touch another branch', r.body);
r = await svc(SUP, 'resetDemoData', {});
ok(r.status === 400, 'reset blocked');
r = await svc(SUP, 'constructor');
ok(r.status === 400, 'unknown op blocked');
r = await api({ action: 'service', name: 'createUser', args: [{ name: 'Ev', username: 'evil', password: 'secret12', role: 'admin' }, {}] }, GST);
ok(r.status === 400, 'gst admin cannot create super admin', r.body);

// Photos: a new sale by the manager
const cust = M.customers[0] ?? full.customers.find((c) => c.branchId === 'br-1');
const jpeg = 'data:image/jpeg;base64,' + Buffer.from('fakejpeg'.repeat(50)).toString('base64');
r = await svc(MGR, 'createSale', { branchId: 'br-1', customerId: cust.id, txnModel: 'physical', gross: 5, pcs: 1, photos: [jpeg], payoutMode: 'cash' }, {});
ok(r.status === 200, 'manager creates sale', r.body);
const ref = r.body.result?.photos?.[0];
ok(typeof ref === 'string' && ref.startsWith('photo:'), 'photo stored separately', ref);
const stored = records.find((x) => x.collection === 'sales' && x.id === r.body.result?.id);
ok(stored && !JSON.stringify(stored.data).includes('data:image'), 'no picture inside the record');
r = await api({ action: 'photos', ids: [ref.slice(6)] }, MGR);
ok(r.body.photos?.[ref.slice(6)] === jpeg, 'owner branch can load photo');
r = await api({ action: 'photos', ids: [ref.slice(6)] }, MGR2);
ok(!r.body.photos?.[ref.slice(6)], 'other branch cannot load photo');
r = await svc(MGR, 'createSale', { branchId: 'br-1', customerId: cust.id, txnModel: 'physical', gross: 5, pcs: 1, photos: ['data:image/svg+xml;utf8,<svg onload=alert(1)>'], payoutMode: 'cash' }, {});
ok(r.status === 400, 'svg upload refused', r.body);

// GST admin edits today's opening in their view → stored as real cash
const br = 'br-1';
const realBefore = registerView(full.registers, full.cash, br, today, hidden);
if (realBefore.register && !realBefore.register.closedAt) {
  const viewOpen = realBefore.register.opening + realBefore.hiddenBefore; // as GST admin sees it
  r = await svc(GST, 'updateOpening', br, viewOpen + 1000, {});
  ok(r.status === 200, 'gst updateOpening', r.body);
  const after = state(records).registers.find((x) => x.branchId === br && x.date === today);
  ok(Math.abs(after.opening - (realBefore.register.opening + 1000)) < 0.01, 'gst opening converted to real cash', [after.opening, realBefore.register.opening]);
} else console.log('skip: no open register today for', br);

// Gold in pledge: balance entered at the re-check, release + balance on the bill
const plStage = (id) => state(records).sales.find((x) => x.id === id);
const pl = state(records).sales.find((x) => x.txnModel === 'pledge_release' && x.branchId === 'br-1' && ['pending', 'approved'].includes(x.status));
if (pl) {
  if (pl.status === 'pending') {
    r = await svc(SUP, 'decideSale', pl.id, { approve: true, amount: pl.totals?.offer, note: '' }, {});
    ok(r.status === 200, 'super approves pledge', r.body);
  }
  while (['approved', 'wired'].includes(plStage(pl.id).pledgeStage)) {
    r = await svc(MGR, 'advancePledgeStage', pl.id, {});
    ok(r.status === 200, `manager marks pledge step after ${plStage(pl.id).pledgeStage}`, r.body);
    if (r.status !== 200) break;
  }
  const release = plStage(pl.id).approvedAmount;
  r = await svc(MGR, 'advancePledgeStage', pl.id, {});
  ok(r.status === 400 && /balance/i.test(r.body.error), 're-check needs the balance', r.body);
  r = await svc(MGR, 'advancePledgeStage', pl.id, {}, { balance: -5 });
  ok(r.status === 400, 'negative balance refused', r.body);
  r = await svc(MGR, 'advancePledgeStage', pl.id, {}, { balance: 50000, balanceNote: 'weights match' });
  ok(r.status === 200 && plStage(pl.id).pledgeStage === 'rechecked' && plStage(pl.id).pledge.balance === 50000, 'manager enters balance at re-check', r.body);
  r = await svc(MGR, 'advancePledgeStage', pl.id, {});
  ok(r.status === 400, 'manager cannot close the pledge', r.body);
  r = await svc(SUP, 'advancePledgeStage', pl.id, {});
  ok(r.status === 200 && plStage(pl.id).status === 'billed', 'head office closes pledge in one step', r.body);
  const bill = state(records).transactions.find((t) => t.id === plStage(pl.id).transactionId);
  ok(
    bill && bill.releaseAmount === release && bill.balanceAmount === 50000 && Math.abs(bill.amount - (release + 50000)) < 0.01 && Math.abs(bill.accountAmount - (release + 50000)) < 0.01 && bill.cashAmount === 0,
    'pledge bill has release + balance',
    bill && { releaseAmount: bill.releaseAmount, balanceAmount: bill.balanceAmount, amount: bill.amount, accountAmount: bill.accountAmount },
  );
} else console.log('skip: no open demo pledge in br-1');

// Password changes end old sessions
r = await svc(SUP, 'updateUser', 'u-2', { ...full.users.find((u) => u.id === 'u-2'), role: 'manager', password: 'newpass99' }, {});
ok(r.status === 200, 'super resets manager password', r.body);
ok(!JSON.stringify(r.body).includes('newpass99') && !JSON.stringify(records).includes('newpass99'), 'new password never stored or returned in plain text');
r = await api({ action: 'list', names: ['branches'] }, MGR2);
ok(r.status === 401, 'old session of that manager ended');
ok((await api({ action: 'login', username: 'gajuwaka', password: 'newpass99' })).status === 200, 'new password works');
r = await api({ action: 'changePassword', current: 'admin123', next: 'Str0ngPass!' }, GST);
ok(r.status === 200 && r.body.token, 'gst admin changes own password', r.body);
ok((await api({ action: 'list', names: ['branches'] }, GST)).status === 401, 'old token dead after own change');
ok((await api({ action: 'list', names: ['branches'] }, r.body.token)).status === 200, 'new token works');

// Deactivated user
await svc(SUP, 'setUserActive', 'u-1', false, {});
ok((await api({ action: 'list', names: ['branches'] }, MGR)).status === 401, 'deactivated user signed out');

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
