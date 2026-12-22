## Title / Summary

<!-- Use a clear, concise title (e.g., `fix(api): enforce role permission ceilings and tenant RLS`) and summarize the PR in 1-3 sentences. -->

---

## What Is the Issue?

<!-- Describe the bug, gap, or feature requirement this PR addresses. Link any related issue, spec, or PRD/SDD section. -->

- **Problem:**
- **Impact:**
- **Related Spec / Issue:**

---

## What Was Fixed / Changed?

<!-- List the concrete behavioral changes made in this PR. -->

-
-

---

## How Was It Fixed?

<!-- Explain the technical approach, key design decisions, and affected packages/modules. -->

### Key Implementation Details

-

### Affected Workspaces

- [ ] `apps/api` (NestJS API / Drizzle schema & migrations)
- [ ] `apps/app` (Main operational React app)
- [ ] `apps/marketing` (Marketing site)
- [ ] `packages/shared` (Shared contracts & DTOs)
- [ ] `scripts/` or infrastructure (`docker-compose.yml`, `.env.example`, CI)

### Database & Migration Notes

<!-- Check N/A if no schema or data changes were made. -->

- **Migrations added:**
- **Backfill / manual steps required:**
- **RLS / `SECURITY DEFINER` / permission changes:**

---

## Which Tests Were Written / Updated?

<!-- List the unit, integration, and E2E tests added or updated, along with what scenarios they cover. -->

- **Unit tests:**
  -
- **E2E / integration tests:**
  -

---

## Status of Tests & Checks

<!-- Report exact pass/fail counts and scope from running checks after the final edit. -->

| Check                | Command                                      | Status              | Notes / Scope |
| -------------------- | -------------------------------------------- | ------------------- | ------------- |
| API Unit Tests       | `pnpm --filter @repo/api test`               | [ ] Pass / [ ] Fail |               |
| API E2E Tests        | `pnpm --filter @repo/api test:e2e`           | [ ] Pass / [ ] Fail |               |
| API Build            | `pnpm --filter @repo/api build`              | [ ] Pass / [ ] Fail |               |
| Shared Package Build | `pnpm --filter @repo/shared build`           | [ ] Pass / [ ] Fail |               |
| App Build            | `pnpm --filter @repo/app build`              | [ ] Pass / [ ] Fail |               |
| Lint                 | `pnpm --filter @repo/api lint` / `pnpm lint` | [ ] Pass / [ ] Fail |               |

---

## Other Important Details

<!-- Anything reviewers or deployers need to know before merging. -->

- **Environment variables added/changed:**
- **Breaking changes / backwards compatibility:**
- **Security & domain invariants verified:**
  - [ ] Tenant, branch, department, and role boundaries enforced server-side
  - [ ] Financial/stock/audit records remain append-only
  - [ ] External HTTP calls run outside database transactions
  - [ ] No real external emails/payments triggered in automated tests
- **Reviewer notes / follow-ups:**
