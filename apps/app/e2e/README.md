# End-to-end tests

Playwright drives the real app against the real API and the seeded `Adeh Labs` tenant. The
Reception suite covers orders, payments, push to Dispatch, credit and repayments, the shift
handover, logs, and role boundaries. The Production suite covers recording a batch, sending it to
Dispatch, Dispatch's blind count, the shift handover and logs. The Dispatch suite covers incoming stock,
fulfilling orders (also from two devices, and when short), stock and its movements, the spot count and
the blind shift handover. The Manager suite covers purchase orders and deliveries, spending, income and
the money drawer, assigning and handing over shifts, and the catalogue, customers, suppliers and incidents.
The `admin` Playwright project signs in as `owner@adehlabs.test` (`OWNER`, seeded by `seed-staff.ts`)
and opens `/business/dashboard`.

## Prerequisites

1. Postgres running: `docker compose up -d` from the repository root.
2. Seed the staff accounts: `cd apps/api && npx tsx scripts/seed-staff.ts`.
3. In Settings as the owner, set the largest credit limit a customer may have to at least ₦20,000. The
   setup gives its customer credit as the manager, which the API refuses above that maximum. New
   businesses start at 0. Seeding with `SEED_OPERATING_DEMO=1` sets the customer's limit directly.
4. Google Chrome installed. Set `E2E_CHANNEL=` (empty) to use Playwright's Chromium after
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
- `data.setup.ts` runs after sign-in. It adds the products, stock and customer the specs need, through
  the API as the manager, and only what is missing or running low.
- Data is never reset. Specs create uniquely named records and tolerate whatever shift state an
  earlier run left behind (`ensureOpenShift`, `ensureOwnShift`).
- Passwords and addresses mirror `apps/api/scripts/seed-staff.ts`; they are development fixtures.
