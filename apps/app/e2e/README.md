# End-to-end tests

Playwright drives the real app against the real API and the seeded `Adeh Labs` tenant. The
Reception suite covers orders, payments, push to Dispatch, credit and repayments, the shift
handover, logs, and role boundaries.

## Prerequisites

1. Postgres running: `docker compose up -d` from the repository root.
2. Seed the staff accounts: `cd apps/api && npx tsx scripts/seed-staff.ts`.
3. Google Chrome installed. Set `E2E_CHANNEL=` (empty) to use Playwright's Chromium after
   `pnpm exec playwright install chromium`.

Playwright starts the API (`NODE_ENV=development pnpm --filter @repo/api start:dev`) and the Vite
dev server when they are not already running, and reuses them when they are.

## Run

```bash
pnpm --filter @repo/app test:e2e        # everything
pnpm --filter @repo/app test:e2e:ui     # interactive UI mode
pnpm --filter @repo/app exec playwright test e2e/reception/handover.spec.ts --no-deps
```

`--no-deps` skips the sign-in setup and reuses the saved `e2e/.auth/*.json` sessions.

## Notes

- Specs share one tenant and one shift per department, so they run serially (`workers: 1`).
- Data is never reset. Specs create uniquely named records and tolerate whatever shift state an
  earlier run left behind (`ensureOpenShift`).
- Passwords and addresses mirror `apps/api/scripts/seed-staff.ts`; they are development fixtures.
