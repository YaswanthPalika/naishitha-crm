---
description: Run every check this project has (lint, server security tests, production build)
---

Run these in order from the project root and report the results:

1. `npm run lint` — only new **errors** matter; existing warnings (set-state-in-effect, only-export-components) are known.
2. `npm run test:server` — must end with `N passed, 0 failed`. A `skip:` line is fine.
3. `npm run build` — must finish with `✓ built`. The chunk-size warning is known.

If something fails, show the failing output, find the cause, and propose (or make, if it's clearly from
the current change) the fix. Finish with a one-line summary per step.
