---
description: Check and then deploy the live Supabase API (asks before deploying)
---

Deploy the live API safely:

1. Show `git status` and `git log -1 --oneline` so it's clear what's being deployed. Warn if there are
   uncommitted changes in `src/data/`, `src/lib/`, `src/config.js` or `server/`.
2. Run `npm run test:server`. Stop if anything fails.
3. Ask the user to confirm, then run `npm run deploy:api` (deploys to Supabase project `qmlemrxidxakgnbnemrd`).
4. Report the result. Remind them the front end is deployed separately (`npm run build`, then Amplify).

Never print or read `.env*.local`, `APP_SECRET`, or `supabase/seed-*.sql`.
