---
description: Add a new business operation that works in both demo and live mode
argument-hint: <what the operation should do>
---

Add a business operation: $ARGUMENTS

Follow this project's pattern exactly:

1. **`src/data/serviceImpl.js`** — add `export async function <name>(..., user)`.
   - The signed-in user parameter **must be named `user`** — `scripts/build-server.mjs` parses parameter names
     to tell the server where to inject the real user. Don't destructure it or rename it.
   - Check permissions first (`requireRole(user, ...)`, `requireBranchAccess(user, branchId)`).
   - Validate with `fail('Plain English message.', 'fieldName')` — only `fail` messages reach users on the live server.
   - Read/write only through `all/find/insert/update/remove` from `./api`; never touch `localStorage` here.
   - Write an `audit(user, action, entity, refId, description)` line for anything that changes data.
   - Cash movements go through the register/cash helpers, like the existing operations do.
2. **`src/data/services.js`** — add `export const <name> = pick('<name>');`.
3. New collection? Add it to `src/data/collections.js` and, if needed, to `src/data/seed.js` (bump
   `SEED_VERSION` in `src/data/db.js`). If it needs a uniqueness guarantee, add a partial unique index in
   `supabase/schema.sql`.
4. **Visibility**: if managers or the GST admin must not see some of the new data, update `viewFor()` in
   `server/core.js` (and client masking in `src/data/hooks.js` if relevant) and add a check to
   `scripts/test-server.mjs`.
5. UI: call it with `useAction(services.<name>, { success: '...' })` from `src/data/hooks.js`; gate buttons
   with `can(user, perm)` from `src/auth/permissions.js`.
6. Run `/check`. Remind the user the live API needs `npm run deploy:api` (don't run it without their go-ahead).
