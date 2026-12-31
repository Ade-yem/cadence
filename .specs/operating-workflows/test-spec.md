# TDD Test Specification

## Module: Week 1 Close-Out and Week 2 Operating Workflows

### Cadence: `apps/app` client admin and staff workspace, `apps/api` operational ledgers, `packages/shared` contracts

---

## 1. Strategy

Tests are written first, presented to the user at each **[TDD Gate]** in `tasks.md`, and must pass in full before implementation moves on.

- **Unit (API, Vitest).** Pure posting rules: decimal maths, UOM quantity rules, tender settlement, ceiling policy, yield variance, state transitions and DTO redaction. Services are tested with the existing mocked-tx patterns.
- **Integration and E2E (API, `vitest.config.e2e.ts`, real PostgreSQL as `cadence_app`).** Transactions, row locks, idempotent replay, RLS and append-only enforcement, concurrency (two parallel requests through `Promise.all` on separate connections), and the full operating scenario.
- **Client (Vitest + Testing Library, `apps/app`).** Contract parsers against real API response fixtures (the envelopes captured from E2E), page states, invite and settings flows, staff-workspace submit, error and offline states, and accessibility (roles, labels, focus).
- **Property (fast-check, where `tenant-admin-api-readiness` added it).** Over random sequences of postings, every balance equals the sum of its movements and never goes negative.

Shared fixtures: `apps/api/test/operating/fixtures.ts` seeds a tenant with Store, Production, Dispatch and Reception departments, one membership per starter role, raw items (Flour, `KILOGRAM`; Sugar, `KILOGRAM`), finished items (Family Loaf, `EACH`, ₦1,200.0000), a supplier and a customer (ceiling ₦5,000.0000).

## 2. Proposed Test Locations

```text
apps/app/src/
├── features/api/__tests__/pagination-contracts.test.ts          # OPW-01 parsers (offset + keyset)
├── features/api/__tests__/reference-data-pages.test.ts          # OPW-01.7
├── features/client-admin/__tests__/client-admin-api.test.ts     # updated: envelopes, invite, subscription
├── features/client-admin/__tests__/staff-invite.test.tsx        # OPW-01.4, OPW-02.4
├── features/client-admin/__tests__/profile-settings.test.tsx    # OPW-02.1–2
├── features/client-admin/__tests__/branch-edit.test.tsx         # OPW-02.3
├── features/client-admin/__tests__/module-gating.test.tsx       # OPW-02.7
├── pages/__tests__/InvitationAccept.test.tsx                    # OPW-02.5
└── features/staff-workspace/**/__tests__/*-live.test.tsx        # OPW-15 per department

apps/api/src/
├── inventory/inventory-ledger.service.spec.ts                   # OPW-04
├── inventory/quantity.spec.ts                                   # UOM rules
├── procurement/procurement.service.spec.ts                      # OPW-05
├── expenses/expenses.service.spec.ts                            # OPW-06
├── production/production.service.spec.ts                        # OPW-07
├── transfers/transfers.service.spec.ts                          # OPW-08
├── orders/order-settlement.spec.ts                              # OPW-09 pure settlement
├── orders/orders.service.spec.ts                                # OPW-09, OPW-11
├── customers/customer-ledger.service.spec.ts                    # OPW-10
├── incidents/incidents.service.spec.ts                          # OPW-13
└── access-control/operational-redaction.spec.ts                 # OPW-14 DTO key scan

apps/api/test/operating/
├── fixtures.ts
├── ledger-integrity.e2e-spec.ts       # append-only, RLS, rebuild, property
├── procurement-expenses.e2e-spec.ts
├── production-transfers.e2e-spec.ts
├── orders-payments.e2e-spec.ts
├── fulfillment.e2e-spec.ts
├── concurrency.e2e-spec.ts
├── boundaries.e2e-spec.ts
└── operating-scenario.e2e-spec.ts     # OPW-16
```

## 3. Test Suites and Scenarios

### 3.1 Part A: Week 1 Close-Out (client)

- **TEST-OPW-CA-001: Offset envelope parsing.** `fetchBranches`, `fetchDepartments`, `fetchStaff` and `fetchRoles` accept `{ data, page }` and return rows plus page meta. A bare array or a missing `page` throws `INVALID_RESPONSE`.
- **TEST-OPW-CA-002: Audit keyset parsing.** `{ data, page: { limit, nextCursor } }` is parsed. "Load more" requests `?cursor=` and appends rows. With `nextCursor: null` the button is hidden.
- **TEST-OPW-CA-003: Server-driven list controls.** Changing search, status or page on Branches sends `page`, `pageSize`, `search` and `status`. Totals come from `page.totalRecords`.
- **TEST-OPW-CA-004: Staff invite payload.** Submitting the modal sends `{ email, displayName, roleKey, branchIds, departmentIds }`. `userId` and `authUserId` are absent. An invalid email is blocked on the client.
- **TEST-OPW-CA-005: Subscription status mapping.** `SUSPENDED → suspended`, `PAST_DUE → past_due`, `FOO → unknown`, never `active`. Limits come from `entitlements` and `usage`. A missing entitlements object renders "Plan details unavailable", not invented numbers.
- **TEST-OPW-CA-006: Workspace bootstrap pagination.** The `choices()` fallback and `reference-data.ts` follow pages until `page === totalPages` (fixture with 30 items over 2 pages yields 30 rows).
- **TEST-OPW-CA-007: Profile edit.** Loads `GET /tenants/current`, saves via `PATCH`. Currency is read-only. `http:` and `javascript:` logo URLs are rejected inline. A `409` name conflict shows a plain message.
- **TEST-OPW-CA-008: Settings version conflict.** A save sends `expectedVersion`. A `409 STALE_SETTINGS` reloads the values and shows a conflict banner. Users without `settings:manage` see read-only fields.
- **TEST-OPW-CA-009: Branch edit and status.** Edits call `PATCH /branches/:id`. Deactivating the last active branch shows the API's message. `PLAN_LIMIT_REACHED` on reactivation shows an upgrade link only for `subscription:read` holders.
- **TEST-OPW-CA-010: Invitations panel.** Lists pending and expired invitations. Resend and revoke call their endpoints and refresh. Rate-limited resend (`RATE_LIMITED`) shows a wait message.
- **TEST-OPW-CA-011: Invitation accept page.** Shows the preview with a masked email, the sign-in handoff, accept success, and distinct mismatch, expired, revoked and `ALREADY_MEMBER` states. Focus moves to the heading, and the outcome is announced with `role="status"`.
- **TEST-OPW-CA-012: Module gating.** With `enabledModules: ['orders']`, the navigation hides the procurement and production entries, and visiting a gated route renders the not-available state.
- **TEST-OPW-CA-013: Week 1 green baseline.** The full `apps/app` suite passes (the previously failing logo and copy tests are updated). The API E2E suite, including `test/admin-readiness/*`, passes as `cadence_app`.

### 3.2 Ledger Foundation (OPW-04)

- **TEST-OPW-LED-001: Posting.** `post(tx, [+10 Flour @ Store])` inserts one movement and creates the balance row at 10.
- **TEST-OPW-LED-002: Negative guard.** With 3 in stock, posting `−5` throws `STOCK_INSUFFICIENT` with item IDs only. No movement row is written and the balance is unchanged.
- **TEST-OPW-LED-003: Source uniqueness.** Posting the same `(source_type, source_line_id, movement_type)` twice violates the unique constraint, which surfaces as `CONFLICT`.
- **TEST-OPW-LED-004: Rebuild equality.** After a mixed fixture, `SELECT` the balances joined to `SUM(movements)` grouped by location and item: there are zero mismatches.
- **TEST-OPW-LED-005: Append-only.** `UPDATE`, `DELETE` and `TRUNCATE` on `inventory_movements`, `payments` and `customer_ledger_entries` as `cadence_app` fail. `tenant-db-rls.spec.ts` lists every new table as protected.
- **TEST-OPW-LED-006: RLS isolation.** Tenant B cannot read tenant A's movements or balances, and cannot post against tenant A's department or item IDs (`404`/`403`).
- **TEST-OPW-LED-007: Quantity rules.** `EACH` with `2.5` → `400`. `0`, negatives where a positive is expected, more than 4 decimals, and non-numeric strings → `400`. `KILOGRAM 12.3456` is accepted.
- **TEST-OPW-LED-008: Location validation.** Receipt into a PRODUCTION department, an inactive department, a department in another branch, or a department outside the actor's scopes → `422 LOCATION_INVALID` or `403`.
- **TEST-OPW-LED-009: Lock order.** Two concurrent multi-item postings touching the same balances in opposite input order both complete without deadlock.
- **TEST-OPW-LED-010: Property.** Random sequences of receipts, consumptions, accepts and fulfilments (at least 300 runs) never leave a negative balance and always satisfy LED-004.
- **TEST-OPW-LED-012: Availability.** A Receptionist sees finished quantities for the branch's Dispatch departments only: no raw items, other branches or value fields. A Production supervisor → `403`.
- **TEST-OPW-LED-011: Balance reads.** A Production supervisor sees raw balances only. A Dispatch officer sees finished balances only for their department. Neither DTO carries value fields.

### 3.3 Procurement and Expenses (OPW-05, OPW-06)

- **TEST-OPW-PRC-001: Receipt happy path.** 2 lines → receipt, lines, 2 movements, balances up, number `RCV-000001`, audit event. The total is computed server-side (client `total` is rejected by whitelist).
- **TEST-OPW-PRC-002: Receipt validation.** Inactive supplier, finished item, duplicate item, non-STORE destination, or a `unitCost` with more than 4 decimals → `400`/`422`, and nothing is written.
- **TEST-OPW-PRC-003: Idempotent replay.** The same key and body returns the same receipt ID with `replayed`, and balances are unchanged. The same key with a different body → `409 IDEMPOTENCY_KEY_REUSED`. A missing key → `400 IDEMPOTENCY_KEY_REQUIRED`.
- **TEST-OPW-PRC-004: Reversal.** Reversal creates linked negative movements and marks the original `REVERSED`. Reversing again, or reversing the reversal → `409`. Reversal after the stock was consumed → `409 STOCK_INSUFFICIENT`.
- **TEST-OPW-PRC-005: Read access.** A Dispatch officer gets `403` on `GET /procurement/receipts`. A Receptionist gets `403`.
- **TEST-OPW-EXP-001: Threshold.** With threshold `500.0000`, an expense of `400` is created `APPROVED` and one of `600` is `PENDING_APPROVAL`. With threshold `0`, every expense is `PENDING_APPROVAL`.
- **TEST-OPW-EXP-002: Decisions.** A manager approves or rejects with an audit event. The creator approving their own expense → `403`. Deciding a non-pending expense → `409`. A stale `expectedVersion` → `409 STALE_RECORD`.
- **TEST-OPW-EXP-003: Reversal.** Reversing an approved expense creates a linked reversing record. Reversing a pending one → `409`.
- **TEST-OPW-EXP-004: Visibility.** Production and Dispatch roles get `403` on `GET /expenses`.

### 3.4 Production and Transfers (OPW-07, OPW-08)

- **TEST-OPW-PRD-001: Batch posting.** Consume 25 kg Flour and 2 kg Sugar; output 48 loaves (expected 50); waste 0.5 kg Flour (SPOILED) and 2 loaves (BURNT). The result: consumption and waste movements at Store, no finished movement, one `PENDING` transfer with 48 loaves, yield variance `−2` / `−4.0000%`, and an audit event.
- **TEST-OPW-PRD-002: Insufficient raw.** Consuming more flour than is in stock → `409 STOCK_INSUFFICIENT`. No batch or transfer row exists afterwards.
- **TEST-OPW-PRD-003: Location and type rules.** A source that is not a STORE, a destination that is not a DISPATCH, a destination in a different branch, a raw item as output, or a finished item as material → `400`/`422`.
- **TEST-OPW-PRD-004: Batch DTO redaction.** Batch responses contain no `unitCost`, `price`, `amount` or `total` keys.
- **TEST-OPW-PRD-005: Batch reversal.** Reversal while the transfer is pending returns materials (positive movements) and cancels the transfer. After acceptance → `409 INVALID_STATUS_TRANSITION`.
- **TEST-OPW-TRF-001: Pending list.** A Dispatch officer at the destination sees the transfer. A Dispatch officer in another dispatch department sees nothing. With blind count on, `submittedQuantity` is absent.
- **TEST-OPW-TRF-002: Exact accept.** Accepting 48 of 48 posts `TRANSFER_ACCEPTED +48` at Dispatch, sets status `ACCEPTED`, and creates no incident.
- **TEST-OPW-TRF-003: Discrepancy accept.** Accepting 47 with a reason gives `ACCEPTED_WITH_DISCREPANCY` with discrepancy `−1`. With `transferDisputeQty = 0`, one `TRANSFER_DISCREPANCY` incident is written in the same transaction. A missing reason → `400`.
- **TEST-OPW-TRF-004: Threshold suppresses the incident.** With `transferDisputeQty = 2`, a discrepancy of `−1` is recorded with no incident.
- **TEST-OPW-TRF-005: Lines must match.** A missing line, an extra item or a negative count → `400`.
- **TEST-OPW-TRF-006: Concurrent accept.** Two parallel accepts with different keys: exactly one succeeds, the other gets `409`, and the balance increases once.

### 3.5 Orders, Payments and Credit (OPW-09, OPW-10)

- **TEST-OPW-ORD-001: Server pricing.** 3 loaves at ₦1,200 gives total `3600.0000`. A client `unitPrice` or `total` → `400` (whitelist). An item with no price or a currency mismatch → `400`.
- **TEST-OPW-ORD-002: Settlement derivation (pure).**
  - cash 3600 → `PAID` / `PAID_PENDING_DISPATCH`
  - cash 1000 + transfer 2600 → same
  - cash 1000 → `PARTIALLY_PAID` / `PENDING_SETTLEMENT`
  - cash 600 + debt 3000 → `CREDIT_OUTSTANDING` / `CREDIT_APPROVED_PENDING_DISPATCH`
  - 0 tenders → `UNPAID`
- **TEST-OPW-ORD-003: Tender rules.** A transfer without a reference → `400`. Debt without a customer → `400`. Tenders exceeding the total → `422 TENDER_EXCEEDS_TOTAL`, with no rows written.
- **TEST-OPW-ORD-004: Incremental payments.** Create unpaid, then `POST /orders/:id/payments` twice until settled. The status recomputes each time. Paying a pushed order → `409`.
- **TEST-OPW-ORD-005: Cancel.** Cancelling before push writes reversing payment and ledger rows, and the customer balance returns to its prior value. Cancelling after push → `409`.
- **TEST-OPW-CRD-001: Debt charge.** A debt tender of 3000 writes one `DEBT_CHARGE` of 3000. `GET /customers/:id/ledger` shows a running balance of 3000 in the 0–7 day bucket.
- **TEST-OPW-CRD-002: Ceiling, blocking.** With ceiling 5000 and balance 3000, a further debt of 2500 → `422 CREDIT_CEILING_EXCEEDED` and nothing is written.
- **TEST-OPW-CRD-003: Ceiling, allowing.** With `blockSalesOverCeiling = false`, the same debt is accepted and one `DEBT_CEILING_BREACH` incident is created.
- **TEST-OPW-CRD-004: Repayment.** A cash repayment of 1000 writes a `payments` row (`DEBT_REPAYMENT`, `CASH`) and a `REPAYMENT −1000` entry, leaving balance 2000. Repaying more than the balance → `422 REPAYMENT_EXCEEDS_BALANCE`. A transfer repayment without a reference → `400`.
- **TEST-OPW-CRD-005: Aging.** With entries back-dated through the fixture, the buckets 0–7, 8–14, 15–30 and over 30 sum to the open balance, with the oldest charges settled first for bucketing.
- **TEST-OPW-CRD-006: Concurrent debt.** Two parallel debt tenders, each within the ceiling alone but over it together: exactly one succeeds (customer row lock).

### 3.6 Push and Fulfilment (OPW-11)

- **TEST-OPW-FUL-001: Unpushed orders are invisible.** Settled but unpushed orders are absent from `GET /fulfillment/queue`.
- **TEST-OPW-FUL-002: Push.** Pushing a settled order makes it appear in the chosen Dispatch department's queue only. Pushing a `PENDING_SETTLEMENT` order → `409`. Pushing to a non-DISPATCH or inactive department → `422`. When there are two dispatch departments, omitting `dispatchDepartmentId` → `400`.
- **TEST-OPW-FUL-003: Queue DTO.** Queue and fulfil responses have no money or contact keys (key scan). The customer display name is present.
- **TEST-OPW-FUL-004: Fulfil.** `FULFILLMENT −3` at Dispatch, status `FULFILLED`, `fulfilledBy`, `fulfilledAt` and `deviceId` are stored, and an audit event is written.
- **TEST-OPW-FUL-005: Insufficient stock.** Fulfilment beyond the available balance → `409 STOCK_INSUFFICIENT`, and the order stays `PUSHED`.
- **TEST-OPW-FUL-006: Double fulfil.** A retry with the same key → replay. A different key → `409`. Two parallel requests → exactly one decrement.
- **TEST-OPW-FUL-007: Wrong department.** A Dispatch officer in another dispatch department → `403`.

### 3.7 Counts, Adjustments and Incidents (OPW-12, OPW-13)

- **TEST-OPW-CNT-001: Count snapshot.** Counting 45 against an expected 47 stores variance `−2` and posts no movement.
- **TEST-OPW-CNT-002: Adjustment.** A manager adjustment of `−2` linked to the count posts an `ADJUSTMENT` movement. A Dispatch officer → `403`. An adjustment that goes negative → `409`.
- **TEST-OPW-INC-001: Incident read.** A manager lists the incidents from TRF-003 and CRD-003. A Production supervisor or Dispatch officer → `403`. No `PATCH` or `DELETE` route exists (`404`).
- **TEST-OPW-INC-002: Atomicity.** A forced failure after the incident insert (injected in the test) rolls back the incident together with the transfer acceptance.

### 3.8 Boundaries (OPW-14)

- **TEST-OPW-SEC-001: Route matrix.** For each starter role × each Week 2 endpoint, expect `2xx`/`403` according to the default-grants table in `design.md`.
- **TEST-OPW-SEC-002: Header spoofing.** An `x-department-id` for a department outside the actor's scopes → `403`. A `departmentId` in the body that differs from the validated scope → `403`/`422`.
- **TEST-OPW-SEC-003: Redaction key scan.** Every JSON response for Production and Dispatch actors in the operating scenario has no key matching `/amount|price|cost|total|tender|currency|balanceAmount/i`.
- **TEST-OPW-SEC-004: Custom roles.** A custom role cloned from `DISPATCH_OFFICER` before the migration lacks the new keys (documented behaviour). After the owner grants them, access works. Grants above the ceiling are rejected.
- **TEST-OPW-SEC-005: Module gating.** With `orders` disabled in the plan, `POST /orders` → `403`, and `/me` omits the order permissions.

### 3.9 Staff Workspace (OPW-15)

- **TEST-OPW-UI-001: Procurement receipt.** The form submits a decimal-string payload with an `Idempotency-Key`. A confirmation shows `RCV-…`. A retry after a network error reuses the key. Offline disables submit and keeps the draft.
- **TEST-OPW-UI-002: Production batch.** `EACH` outputs accept integers only. Expected quantity is optional. The UI shows no prices or costs.
- **TEST-OPW-UI-003: Disbursement intake.** The count table requires a reason when any line differs. Submitting refreshes the pending list. Under blind count the submitted values are not rendered.
- **TEST-OPW-UI-004: Fulfilment board.** Renders pushed orders without money. "Mark fulfilled" needs confirmation. Stock errors show inline.
- **TEST-OPW-UI-005: Reception order and tenders.** Totals come from the server response. A transfer tender requires a reference and a debt tender requires a customer. A ceiling rejection appears inline. Push is enabled only for settled orders.
- **TEST-OPW-UI-006: Accessibility.** Each new form has labelled inputs with units and `aria-describedby` errors, is keyboard-submittable, and moves focus to the confirmation heading.

### 3.10 End-to-End Scenario (OPW-16)

- **TEST-OPW-E2E-001: Operating loop.** Receipt (Flour 50 kg, Sugar 5 kg) → batch (25 kg, 2 kg → 48 loaves) → accept 47 (incident) → order 3 loaves: cash 600 + transfer 1200 (with reference) + debt 1800 → push → fulfil.
  - Expected balances: Store Flour 25, Sugar 3; Dispatch loaves 44.
  - Customer balance 1800.
  - Incidents: 1.
  - Every balance passes LED-004.
- **TEST-OPW-E2E-002: Full replay.** Re-sending every mutation from E2E-001 with its original key returns identical bodies and leaves every count and sum unchanged.
- **TEST-OPW-E2E-003: Role views.** During the loop, the Production, Dispatch and Reception actors' reads obey SEC-003 and the PRD restrictions (Reception cannot list batches or raw balances).
