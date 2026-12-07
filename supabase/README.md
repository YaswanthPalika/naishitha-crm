# Live database (Supabase)

The app has two modes:

- **Demo mode** (default): data lives in each browser. Nothing to set up.
- **Live mode**: one shared database for all branches and head office. Switched on by setting
  `VITE_API_URL` when building.

## How it fits together

```
Phone / PC (the app)  ──HTTPS──▶  Supabase edge function "api"  ──▶  Postgres (private schema "app")
                                   • checks the sign-in token
                                   • decides what each login may see
                                   • runs the business rules (src/data/serviceImpl.js)
```

- The browser **cannot reach the tables**. They are in a private schema with row level security
  switched on and no rights for the public roles. The only way in is the `api` function.
- **Passwords** are stored as salted PBKDF2 hashes, never as plain text. A wrong password 5 times
  locks that username for 15 minutes.
- **Sign-in sessions** last 12 hours. Changing a password, or switching an account or branch off,
  ends that person's sessions on every device at once.
- **What each login receives:**
  - Super admin: everything.
  - GST admin: GST bills only. Cash and register figures are adjusted exactly like the screens did
    before. The super admin is never named.
  - Managers: their own branch only. Today's bills, estimates and cash; other branches' staff
    reduced to a name.
- The signed-in user is taken from the database, never from what the browser sends. A manager
  can't pretend to be an admin.
- **Bill numbers** are handed out one change at a time, and the database refuses duplicates (bill
  numbers, usernames, branch codes, short names, one register per branch per day).
- **Every edit or delete** keeps the old version in `app.records_history`.
- **Photos** are stored apart from the records and only sent to people who can see the record.

## One-time setup

1. **Create the project.** Sign in at https://supabase.com → New project.
   - Name: `naishitha-crm`
   - Region: **South Asia (Mumbai)**
   - Save the database password somewhere safe; you won't need it for the app.
2. **Create the tables.** In the project open **SQL Editor → New query**, paste all of
   `supabase/schema.sql` and click **Run**.
3. **Add the first data.** On your computer, in this folder:
   - Real start: `npm run seed:start`. It asks for the passwords of `naishitha` and `admin` and
     writes `supabase/seed-start.sql`.
   - For testing with the demo data instead: `npm run seed:demo` writes `supabase/seed-demo.sql`
     (demo passwords such as `admin123`, so never use it for real).
   - Paste that file into the SQL Editor and **Run**. It replaces everything in the database.
4. **Deploy the API.** On your computer:
   ```sh
   npx supabase login                       # opens the browser once
   npx supabase link --project-ref <ref>    # <ref> is in the project URL: https://supabase.com/dashboard/project/<ref>
   npx supabase secrets set APP_SECRET=$(openssl rand -base64 48)
   npx supabase secrets set ALLOWED_ORIGINS=https://<your-amplify-domain>,http://localhost:5173
   npm run deploy:api
   ```
   Keep `APP_SECRET` secret. If it ever leaks, set a new one: everyone just signs in again.
5. **Point the app at it.** Create the file `.env.production.local` in this folder (it is not
   committed):
   ```
   VITE_API_URL=https://<ref>.supabase.co/functions/v1/api
   ```
   Then build and zip as usual (`npm run build`). For local testing against the live database use
   `.env.development.local` with the same line and run `npm run dev`.
6. **On Amplify**, add a rewrite so links like `/print/bill/...` open on refresh:
   App settings → Rewrites and redirects → source `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp)$)([^.]+$)/>`,
   target `/index.html`, type `200 (Rewrite)`.

## Day to day

- **After changing business rules** (`src/data/serviceImpl.js`, `selectors.js`, `lib/…`), run
  `npm run deploy:api` as well as rebuilding the app, so the server runs the same rules.
- **Check the server before deploying:** `npm run test:server` (about 45 checks: who can see and do
  what, passwords, photos, GST view).
- **Backups:** the free plan has no automatic backups. Once a week, run
  `select collection, id, data from app.records` in the SQL Editor and download the result as CSV
  (do the same for `app.photos` once a month). The paid plan (about $25/month) adds daily backups.
- **Free plan limits:**
  - 500 MB database and 1 GB files; years of data at this size.
  - The project pauses after 7 days with no use. Daily use keeps it awake; if it pauses, press
    Restore in the dashboard.
- **Never put in the app or in git:** the `service_role` key, `APP_SECRET`, the database password,
  or the `seed-*.sql` files.
