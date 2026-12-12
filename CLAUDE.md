# Naishitha Gold CRM

Branch operations CRM for a gold-buying business (Andhra Pradesh, India): walk-ins, gold purchases ("sales"),
estimates, bills/invoices, leads, enquiries, renewals (gold in pledge), recovery, cash register, attendance,
inter-branch mailbox, and a head-office view across all branches.

React 19 + Vite 8 (plain JavaScript, no TypeScript in `src/`), Mantine 9, TanStack Query 5, React Router 7, dayjs,
Recharts. Backend: one Supabase edge function (Deno) over Postgres.

## Commands

```bash
npm run dev           # http://localhost:5173 (demo mode unless .env.development.local sets VITE_API_URL)
npm run build         # production build → dist/
npm run lint          # oxlint src (warnings exist already; don't add errors)
npm run test:server   # bundles the API, then ~43 security/behaviour checks against the demo seed
npm run build:server  # only bundle server → supabase/functions/api/core.js
npm run deploy:api    # bundle + deploy edge function to Supabase (LIVE — ask before running)
npm run seed:demo     # writes supabase/seed-demo.sql (demo passwords; testing only)
npm run seed:start    # writes supabase/seed-start.sql (asks for real passwords)
```

There is no front-end test suite. Verify changes with `npm run lint`, `npm run build`, and `npm run test:server`
whenever anything under `src/data/`, `src/lib/`, `src/config.js` or `server/` changes.

## Two modes (key concept)

- **Demo mode** (no `VITE_API_URL`): data lives in browser localStorage (`src/data/db.js`, keys prefixed `ngcrm:`).
  Business rules in `src/data/serviceImpl.js` run in the browser. Bump `SEED_VERSION` in `db.js` to force every
  browser to re-seed after changing seed shapes.
- **Live mode** (`VITE_API_URL` set, in `.env.production.local` / `.env.development.local`): every service call goes
  to the Supabase function `api`, which runs **the same `serviceImpl.js`** on the server.

## Architecture / data flow

```
pages/*.jsx ──useData('customers', …)──▶ data/hooks.js ─▶ data/api.js list() ─▶ localStorage | remote.js listRemote()
pages/*.jsx ──useAction(services.x)────▶ data/services.js ─▶ serviceImpl.js (demo) | remote.js call('service', …) (live)

Live server: supabase/functions/api/index.ts (Deno, Postgres adapter, CORS)
             └─ core.js  ← bundled by scripts/build-server.mjs from server/core.js + src/data/serviceImpl.js + src/lib + src/config.js
                 • src/data/api.js → server/store.js (in-memory per request, changes saved in one transaction)
                 • src/data/db.js  → server/db-stub.js
                 • dayjs           → server/dayjs-ist.js (IST timezone)
```

- **`src/data/serviceImpl.js`** — every business operation. Validates input, enforces rules, writes via
  `api.js` (`all/find/insert/update/remove`), writes audit lines with `audit(...)`. Errors go through
  `fail(message, field)`, which sets `userFacing = true`; only such messages reach the browser on the live server.
- **`src/data/services.js`** — the list of operations screens may call (`pick(name)` = local impl or remote call).
  Adding an operation means: export it from `serviceImpl.js` **with a parameter literally named `user`**
  (the build script `scripts/build-server.mjs` parses parameter names to generate `server/userArgs.generated.js`;
  the server injects the signed-in user there), then add `export const x = pick('x')` in `services.js`.
  See `/new-operation`.
- **`server/core.js`** — auth (HMAC session tokens, 12h, PBKDF2 passwords, 5-miss lockout), `viewFor()` which
  filters what each role receives, photo extraction (`photo:<id>` refs stored in `app.photos`), and GST-admin
  amount adjustments. `BLOCKED` lists operations never callable from the browser.
- **`supabase/schema.sql`** — single generic table `app.records (collection, id, data jsonb)` + unique indexes
  (bill no, username, branch code/short code, one register per branch/day, one rate per day), history trigger
  into `app.records_history`, RLS on and all public rights revoked. Collections are listed in
  `src/data/collections.js` (add new ones there).
- **`src/data/selectors.js`, `src/lib/*`** — pure helpers shared by screens and server (register balance, rates,
  GST visibility, sale maths in `saleCalc.js`, estimate maths in `calc.js`, formatting in `format.js`).
- **`src/config.js`** — brand/company details printed on invoices, dropdown options, status labels/colours,
  bill series, thresholds (`PAN_THRESHOLD`, `GST_PCT`), pledge stages, KYC docs.

## Roles and visibility

- `admin` (super admin, `naishitha`): everything, all branches. Its identity is hidden from everyone else —
  shown as "Head office" (masking in `data/hooks.js` client-side and `viewFor` server-side).
- `admin` + `gstOnly: true` (GST admin, `admin`): same powers but sees only GST bills; cash/register figures are
  shifted so books stay continuous (`registerView` in `selectors.js`). Never reveal that non-GST bills exist to them.
- `manager` (branch): own branch only; today's bills/estimates/cash. `staff` is legacy and equals `manager`.
- All role checks in the UI go through `can(user, perm)` / `canOpenPath` in `src/auth/permissions.js`.
  Server-side checks are in `serviceImpl.js` (`requireRole`, `requireBranchAccess`) — **always enforce rules on
  the server side, not only in the UI**.

Demo logins: `naishitha`/`admin123` (super admin), `admin`/`admin123` (GST admin), `pendurthi`, `gajuwaka`,
`srikakulam`, `suresh`, `lakshmi` / `demo123` (managers). Seed in `src/data/seed.js`, demo sales in `demoSales.js`.

## Business rules worth knowing

- Customers are looked up by mobile across all branches before registering (no duplicates).
- Bill numbers: `{series}/{branchShortCode}{yy}/{nn}` — GST series `NSG`, non-GST `NSG01` (e.g. `NSG/PND26/01`),
  counted separately per branch and financial year (`billPrefix` in `config.js`). Estimates `EST/{code}/0001`,
  renewals `RN/{code}/0001`. (The README's older `FY/CODE/0001` format is out of date.)
- PAN required above ₹2,00,000; customer photo is a required KYC doc; rates are set daily by head office and
  locked once used.
- Cash payouts need today's register open with enough cash; payouts/renewals/recoveries/cancellations post to the
  register automatically (`CASH_CATEGORIES`).
- Sale workflow: draft → pending → approved/rejected → billed; pledge sales go through `PLEDGE_STAGES`.
- Gold in pledge: purchase price = release (principal + interest, approved by head office) + balance to the
  customer (entered by the branch at "Gold re-checked"). Head office closes in one click, which generates the
  bill with two "Particulars" rows (release / balance). The pledge's payout mode covers both: cash → two cash-out
  lines in the branch register (Funds); account → register untouched. Withheld GST comes out of the balance.
  Maths in `saleSummary` (`src/lib/saleCalc.js`), rules in `advancePledgeStage` / `billSale`.
- Mobile inputs use `mobileDigits()` (strips autofilled leading 0 / +91); don't put `maxLength={10}` on them.
- GST is intra-state: split 50/50 into CGST/SGST (`COMPANY.gstSplit`).

## Conventions

- UI: Mantine components; shared pieces in `src/components/ui.jsx` (`PageHeader`, `SectionCard`, `StatCard`,
  `StatusBadge`, `Empty`, `InfoRow`, `FormModal`), pickers in `pickers.jsx`, tables in `DataTable.jsx`.
  Mobile-first layout. Theme in `src/theme.js`.
- Pages: one file per screen in `src/pages/` (`admin/` for head-office screens), lazy-loaded in `src/App.jsx`.
  New head-office-only routes must also be added to `HEAD_OFFICE_PATHS` in `permissions.js`.
- Formatting: use `inr`, `grams`, `fmtDate`, `todayKey`, `round2/round3` from `src/lib/format.js`; validators
  in `src/lib/validators.js`. Indian number formatting and IST dates throughout.
- User-facing text is plain English, short, written for branch staff (no jargon). Error messages are shown
  as-is to users.
- Code style: 2-space indent, single quotes, semicolons, wide lines are fine. Short comments explaining *why*.
- Commit messages: short sentence describing the user-visible change (see `git log`).

## Secrets and files to never touch / commit

- `.env*.local` (contains `VITE_API_URL`), `supabase/seed-*.sql` (password hashes), `supabase/.temp/`,
  `supabase/functions/api/core.js` and `server/userArgs.generated.js` (generated — edit the sources instead).
- Never put `APP_SECRET`, the Supabase `service_role` key or DB password in code or git.
- Untracked local reference material (screenshots, sample PDFs) lives in `naishitha/`, `pics/`, `samples/`,
  `superadmin pics/`, `untitled folder/`, `Naishitha admin/` — not part of the app.

## After changing business rules

Changes in `serviceImpl.js`, `selectors.js`, `src/lib/*` or `config.js` affect the live server too: run
`npm run test:server`, then the API must be redeployed (`npm run deploy:api`, only with the user's go-ahead)
in addition to rebuilding/redeploying the front end (Amplify). See `supabase/README.md` for full setup.
