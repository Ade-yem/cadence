# Tasks: Week 1 Close-Out and Week 2 Operating Workflows

## Module Overview

This task list closes the unfinished part of Week 1 and then delivers the Week 2 operating workflows.

- **Week 1 close-out:** client-admin contract repair, wiring the client admin to tenant-admin endpoints that already exist, and verification.
- **Week 2:** transactional inventory, payment and credit ledgers covering procurement, petty cash, production, transfer acceptance, orders, push-to-dispatch and fulfilment, wired into the staff workspace.

- Requirements: [requirements.md](./requirements.md)
- Design: [design.md](./design.md) (resolve the **Open Questions** in Phase 1)
- Test Spec: [test-spec.md](./test-spec.md)
- Background: `docs/client-admin-review.md`, `docs/tasks.md` (Weeks 1–2), SDD §5–§8 and §12
- Guidelines: `AGENTS.md`, `apps/api/AGENTS.md` (new-table RLS checklist, rollout notes), `.agents/skills/monorepo-development/SKILL.md`
- Builds on: `.specs/tenant-admin-api-readiness/` (resolver, entitlements, `OffsetPage`, Mode A idempotency, `ValidationPipe`)

> Under the test-first protocol, tests are written and confirmed with the user before implementation begins. Every task must be verified passing before later steps start. Tasks marked **[TDD Gate]** stop for user confirmation.

**Delivery order.** Phase 0 is one PR and must merge first: it restores the broken admin. Phases 1–2 set the ledger foundation. Phases 3–6 each ship as one PR (API and client together), so `main` stays green and each workflow can be demonstrated on its own. Phase 7 proves the whole loop.

## Task List

> Progress is ticked as work lands. The user asked (2026-12-13) for tests to be written first but not reviewed one gate at a time, so **[TDD Gate]** tasks are ticked once the tests were written and seen to fail before implementation.

### 0. Week 1 Close-Out (carry-over)

#### 0A. Regressions (one PR; merge first)

- [x] 0.1 **[TDD Gate]** Write `TEST-OPW-CA-001..006` using response fixtures captured from the API E2E suites (not hand-written arrays). Confirm with the user.
- [x] 0.2 Switch `client-admin-api.ts` list fetches to `parseOffsetPage`. Add `parseKeysetPage` to `contracts.ts` and use it for `fetchAuditEvents` with "Load more". *(OPW-01.1–2)*
- [x] 0.3 Make the list pages server-driven: pass `page`, `pageSize`, `search` and `status`; render server totals; fix the 4 `exhaustive-deps` warnings. *(OPW-01.3, OPW-03.5)*
- [x] 0.4 Rewrite `StaffModal` and `CreateStaffInput` as an email invite (`email`, `displayName`, `roleKey`, scopes). *(OPW-01.4)*
- [x] 0.5 Rewrite `fetchSubscription` around `parseEntitlements` and `usage`; add `suspended` and `unknown` states; remove the invented limits and `ALL_OPERATIONAL_MODULES`. *(OPW-01.5–6)*
- [x] 0.6 Make `reference-data.ts` and the `auth-client.ts` `choices()` fallback page-aware. *(OPW-01.7)*

#### 0B. Wire existing endpoints

- [x] 0.7 **[TDD Gate]** Write `TEST-OPW-CA-007..012`. Confirm with the user.
- [x] 0.8 Business Profile edit form (`GET/PATCH /tenants/current`). *(OPW-02.1)*
- [x] 0.9 Business Settings form with `expectedVersion` conflict handling and read-only mode. *(OPW-02.2)*
- [x] 0.10 Branch edit, deactivate and reactivate via `PATCH /branches/:branchId`, plus contact fields on create. *(OPW-02.3)*
- [x] 0.11 Pending invitations panel with resend and revoke. *(OPW-02.4)*
- [x] 0.12 Public invitation accept route and page. *(OPW-02.5; tenant-admin spec 7.2)*
- [x] 0.13 Error-code copy for `PLAN_LIMIT_REACHED`, `STALE_*`, `INVITATION_UNAVAILABLE`, `ALREADY_MEMBER` and `RATE_LIMITED`; module gating from `/me` entitlements. *(OPW-02.6–7)*

#### 0C. Verify and document

- [x] 0.14 Run `pnpm --filter @repo/api test:e2e` (including `test/admin-readiness/*`) as `cadence_app` and fix any failures. *(OPW-03.1)*
- [x] 0.15 Fix the 13 failing `apps/app` tests (logo SVG and copy assertions), or the regressions they reveal. *(OPW-03.2)*
- [x] 0.16 Tick completed items in `.specs/tenant-admin-api-readiness/tasks.md` and record its Open Questions answers. Update `docs/tasks.md` Week 1 Module 2, `docs/api/endpoints.md` and `API_READINESS.md`. Mark `docs/client-admin-review.md` items as done. *(OPW-03.3–4)*
- [ ] 0.17 Run `pnpm --filter @repo/shared build`, `pnpm lint`, `pnpm format:check` and `pnpm build`. Week 1 is complete when this phase is green. *(OPW-03.5)*
  - Shared build, root build and all app and API tests pass. Root `lint` (43 errors) and `format:check` (357 files) fail on files that predate this work; needs a decision on a repo-wide cleanup.

### 1. Baseline and Architecture Decisions

- [x] 1.1 Record answers to design Open Questions 1–6 (blind count, expense threshold semantics, multiple dispatch departments, catalog currency, Reception stock visibility, numbering scope) in `design.md`.
- [x] 1.2 Confirm the fixture data set (`apps/api/test/operating/fixtures.ts`) and the default-grants table with the user.
  - Confirmation waived by the user's request to review at the end.
- [x] 1.3 Add characterization tests for the current `departments.type`, `catalog_items.uom` and `currency` behaviour that Week 2 relies on.

### 2. Contracts, Data Models and Ledger Core

- [x] 2.1 **[TDD Gate]** Write `TEST-OPW-LED-001..011` and `TEST-OPW-SEC-005` (contract parts). Confirm with the user.
- [x] 2.2 Add to `packages/shared`:
  - the new `PERMISSION_KEYS`, `MODULE_PERMISSIONS` entries and new `ERROR_CODES`;
  - enums: `MovementType`, `OrderStatus`, `PaymentStatus`, `TenderType`, `ExpenseStatus`, `TransferStatus`, `IncidentType`;
  - request and response DTOs per audience (`FulfillmentOrderDto`, `ProductionBatchDto`, `TransferForDispatchDto`, `InventoryBalanceDto`…);
  - `KeysetPage<T>`.

  Then build and type-check `apps/api`, `apps/app` and `apps/admin`.
- [x] 2.3 Update `permissions.ts` ceilings and starter defaults for the new keys, and update `audit-summary-allowlist.ts` with the new actions and safe keys. *(OPW-14.5)*
- [x] 2.4 Migration E: drop the `catalog_items.currency` default; `POST /items` sets currency from the tenant; produce a mismatch report query.
- [x] 2.5 Migration F: `inventory_movements` (append-only), `inventory_balances`, `document_sequences`, each with `cadence_protect_tenant_table`.
- [x] 2.6 `common/quantity.ts` (decimal and UOM validation) and `common/money.ts` (decimal-string arithmetic, no floats).
  - Implemented together in `apps/api/src/ledger/money.ts`.
- [x] 2.7 `InventoryLedgerService.post(tx, movements[])` (ordered balance locks, negative guard, insert and upsert) and `DocumentNumberService.next(tx, branchId, kind)`.
- [x] 2.8 `assertLocation(actor, departmentId, expectedType)` helper, backed by the access-context resolver. Require the `Idempotency-Key` header on ledger-writing routes. Run the 2.1 tests to 100%.

### 3. Procurement and Petty Cash (API + Store workspace)

- [x] 3.1 **[TDD Gate]** Write `TEST-OPW-PRC-001..005`, `TEST-OPW-EXP-001..004` and `TEST-OPW-UI-001`. Confirm with the user.
- [x] 3.2 Migration G: `procurement_receipts`, `procurement_receipt_lines`, `cash_expenses` (with protection).
- [x] 3.3 `ProcurementService` and controller: create, list, get, reverse. *(OPW-05)*
- [x] 3.4 `ExpensesService` and controller: create (threshold), approve and reject (not the creator, `expectedVersion`), reverse, list. *(OPW-06)*
- [x] 3.5 Store (procurement) workspace: receipt form and ledger wired to the API, with kobo ⇄ decimal-string conversion and an `Idempotency-Key` per submit; expense entry for managers. *(OPW-15)*

### 4. Production and Transfer Acceptance (API + Production and Disbursement workspaces)

- [x] 4.1 **[TDD Gate]** Write `TEST-OPW-PRD-001..005`, `TEST-OPW-TRF-001..006`, `TEST-OPW-INC-001..002`, `TEST-OPW-UI-002..003`. Confirm with the user.
- [x] 4.2 Migration H: batch tables, `stock_transfers` and lines. Migration J (part): `incidents`.
- [x] 4.3 `IncidentService.raise(tx, …)` and read-only `GET /incidents`. *(OPW-13)*
- [x] 4.4 `ProductionService` and controller: create (consumption, waste, outputs, yield variance, pending transfer), list, get, reverse. *(OPW-07)*
- [x] 4.5 `TransfersService` and controller: pending list (blind-count rule), accept (lock, discrepancy, threshold incident). *(OPW-08)*
- [x] 4.6 Production workspace batch form and history; Disbursement intake table. *(OPW-15)*

### 5. Orders, Payments and Customer Credit (API + Reception workspace)

- [x] 5.1 **[TDD Gate]** Write `TEST-OPW-ORD-001..005`, `TEST-OPW-CRD-001..006` and `TEST-OPW-UI-005`. Confirm with the user.
- [x] 5.2 Migration I: `orders`, `order_items`, `payments` (append-only, CHECKs), `customer_ledger_entries` (append-only).
- [x] 5.3 A pure `settleOrder(total, tenders)` module, then `PaymentLedgerService.post(tx, …)` with the customer lock, the ceiling policy and the `DEBT_CEILING_BREACH` incident. *(OPW-09.5, OPW-10.3)*
- [x] 5.4 `OrdersService` and controller: create (server pricing), payments, cancel (reversing rows). *(OPW-09)*
- [x] 5.5 Customer ledger: `GET /customers/:id/ledger` (keyset + aging), `POST /customers/:id/repayments`. *(OPW-10)*
- [x] 5.6 Reception workspace: order entry, tenders, settlement display, credit and repayments wired to the API. *(OPW-15)*

### 6. Push, Fulfilment, Counts and Adjustments (API + Disbursement and Reception)

- [x] 6.1 **[TDD Gate]** Write `TEST-OPW-FUL-001..007`, `TEST-OPW-CNT-001..002` and `TEST-OPW-UI-004`. Confirm with the user.
- [x] 6.2 Migration J (rest): `stock_counts`, `stock_count_lines`, `inventory_adjustments`.
- [x] 6.3 `POST /orders/:id/push` (dispatch department rule) and `GET /fulfillment/queue` with `FulfillmentOrderDto`. *(OPW-11.1–3)*
- [x] 6.4 `POST /orders/:id/fulfill` (lock, department match, movements, status). *(OPW-11.4–6)*
- [x] 6.5 `GET /inventory/balances`, `GET /inventory/movements`, `POST/GET /inventory/counts`, `POST /inventory/adjustments`. *(OPW-04.8–9, OPW-12)*
- [x] 6.6 Reception push action; Disbursement fulfilment board and counts. *(OPW-15)*

### 7. End-to-End Verification and Documentation

- [x] 7.1 **[TDD Gate]** Write `TEST-OPW-SEC-001..004` and `TEST-OPW-E2E-001..003`. Confirm with the user.
- [x] 7.2 Make the boundary matrix, redaction key scan, concurrency suite and operating scenario pass as `cadence_app`. Run the property test (LED-010).
- [x] 7.3 Seed script: `pnpm --filter @repo/api db:seed` gains an optional operating-demo data set that mirrors the E2E fixtures, for manual demos.
- [ ] 7.4 Run `pnpm --filter @repo/shared build`, `pnpm --filter @repo/api test`, `pnpm --filter @repo/api test:e2e`, `pnpm --filter @repo/app test`, `pnpm lint`, `pnpm format:check` and `pnpm build`.
  - All builds and test suites pass. Root `lint` and `format:check` still fail on files that predate this work (see 0.17).
- [x] 7.5 Update the docs:
  - `docs/api/endpoints.md` (every new route, error code and permission) and the Swagger decorators;
  - `docs/tasks.md` Week 2 checkboxes; mark "Department closing physical stock count" as evidence-only until Week 3 links counts to shifts;
  - `apps/api/AGENTS.md` rollout notes (migrations E–J order; customized roles do not receive the new keys automatically);
  - the staff-workspace READMEs.

## Acceptance Gate

The module is complete only when all of the following are verified:

```text
Week 1 close-out
[ ] Client admin lists, audit log, staff invite, subscription and module gating work against the
    real API; profile, settings, branch edit, invitations and the accept page are live
[ ] Admin-readiness E2E, apps/app tests, lint, format and build all green; spec and docs ticked

Week 2
[ ] Receipt → batch → transfer accept → order (cash + transfer + debt) → push → fulfil runs as
    cadence_app; every balance equals SUM(movements); no balance is ever negative
[ ] Every ledger mutation is atomic and idempotent: replays change nothing; concurrent accept,
    fulfil and debt postings apply exactly once
[ ] Unpushed orders never reach the fulfilment queue; Dispatch and Production responses contain
    no monetary fields; Reception cannot read batches or raw balances
[ ] Transfer discrepancies and debt-ceiling breaches create incidents in the same transaction
[ ] Reversals, cancellations and adjustments are linked compensating records; ledgers reject
    UPDATE/DELETE
[ ] Store, Production, Disbursement and Reception workspaces post real records with idempotency
    keys, show server confirmations and keep drafts offline
[ ] Docs, Swagger, rollout notes and docs/tasks.md updated
```
