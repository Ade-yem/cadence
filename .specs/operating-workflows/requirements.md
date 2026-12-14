# Requirements: Week 1 Close-Out and Week 2 Operating Workflows

**Module:** Client admin contract repair (Week 1 carry-over); procurement, petty cash, production, inventory ledger, transfers, orders, payments, customer credit and dispatch fulfilment (Week 2)
**Spec Prefix:** `OPW`
**Related Docs:**
- `docs/Product Requirements Document_ Shift-Based Invento....md` (§3, §4.1)
- `docs/tallybakery_software_design_document.md` (Modules 3–7, §5 Domain model, §6.1–6.2 Workflows, §8 API, §12 Week 2)
- `docs/tasks.md` (Week 1 Module 2; Week 2 Modules 3–7)
- `docs/client-admin-review.md` (Week 1 client-admin findings, 2026-12-13)
- `.specs/tenant-admin-api-readiness/` (builds on its resolver, entitlements, pagination, idempotency and RLS)

---

## 1. Existing Capabilities and Boundaries

### Week 1 status (reviewed 2026-12-13)

Week 1 is **not finished**. The backend foundation is in place: tenancy, roles, RLS, idempotency, audit, master data with update and deactivate, pagination, entitlements, tenant profile and settings, and invitations. The following are still open:

1. **Client admin regressions.** List endpoints now return `OffsetPage<T>`, but `client-admin-api.ts`, `reference-data.ts` and the `auth-client.ts` fallback still parse bare arrays. Staff creation sends `userId`, which the API rejects. Subscription parsing maps `SUSPENDED` to active and makes up limits (`docs/client-admin-review.md`, findings 1–3).
2. **Client wiring for endpoints that already exist.** Tenant profile and settings, branch update, invitations, and the public invitation accept page.
3. **Verification and documentation.** Admin-readiness E2E suites not yet run against the DB, 13 failing `apps/app` tests, unticked spec checklists, stale `API_READINESS.md`, `docs/tasks.md` and `docs/api/endpoints.md`.

### Existing Codebase Anchors

- `apps/api/src/database/schema/master-data.schema.ts`: `catalog_items` (tenant-wide; `item_type`, `sku`, `uom`, `selling_price numeric(19,4)`, `currency`, `status`), `suppliers`, `customers` (`credit_ceiling numeric(19,4)`, `currency`), `audit_events` (append-only), `idempotency_records`.
- `apps/api/src/database/schema/tenancy.schema.ts`: `tenants.default_currency`, `branches`, `departments` (`type` ∈ `RECEPTION | PRODUCTION | DISPATCH | STORE`), memberships and scopes.
- `apps/api/src/common/idempotency/idempotency.service.ts`: Mode A `runInIdempotentTx` (tenant transaction + actor-scoped replay).
- `apps/api/src/database/tenant-db.service.ts`: `withTenantTransaction` (RLS session), plus `cadence_protect_tenant_table(table, append_only)` from the SEC migrations.
- `apps/api/src/tenants/tenant-settings.service.ts`: versioned `thresholds` (`transferDisputeQty`, `expenseApprovalAmount`, `stockVariancePercent`…) and `credit` (`defaultCustomerCreditCeiling`, `maxCustomerCreditCeiling`, `blockSalesOverCeiling`).
- `packages/shared/src/index.ts`: `PERMISSION_KEYS` already includes operational keys (`procurement:*`, `production:*`, `transfer:*`, `fulfillment:*`, `orders:*`, `payments:create`, `expenses:create`, `inventory:raw:read`); `MODULE_PERMISSIONS`; `UOM_KEYS`; `ERROR_CODES`.
- `apps/app/src/features/staff-workspace/`: Procurement, Production, Disbursement (Dispatch) and Reception workspaces with client-side validation, drafts, split tenders, push-to-dispatch and repayments. Every canonical page shows an "unavailable" state because no operational endpoints exist. `departmentKind` maps `STORE → procurement` and `DISPATCH → disbursement`.

### Decisions confirmed with the user (2026-12-13)

| Decision | Choice |
|---|---|
| Shift link before shifts exist | Nullable `shift_id` on Week 2 records; Week 3 adds the `shifts` table, the FK and "requires open shift" enforcement |
| Stock location | Per department. Receipts post into a `STORE` department, production draws raw materials from a chosen `STORE` department, accepted transfers land in a `DISPATCH` department, and fulfilment deducts from that `DISPATCH` department |
| Incidents | A minimal `incidents` table written in the same transaction; inbox, acknowledge, resolve and notifications come in Week 3 |
| Week 1 carry-over | Regressions, wiring of existing endpoints, verification and docs |

### Out of Scope (Deferred)

- Shifts, handover, seals and cash and stock reconciliation (Week 3, Module 8). Week 2 stores only the evidence those calculations need.
- Offline outbox and `/sync/*` (Week 3, Module 10). Week 2 mutations are online and idempotent. Long forms keep their existing local drafts.
- The incident inbox, acknowledge and resolve, and notifications (Week 3, Module 9).
- Purchase orders (the frontend preview has them; the PRD and SDD do not). Receipts may carry a free-text supplier invoice reference.
- Recipes and bills of materials, unit conversions, stock valuation and costing (FIFO or average), discounts, refunds after fulfilment, partial fulfilment, payment-provider integration and bank-transfer verification.
- Negative stock exceptions. Week 2 rejects any movement that would take a balance below zero.

---

## 2. Glossary

- **Stock location:** A department (`departments.id`) that holds inventory. Raw materials are held in `STORE` departments. Finished goods become available only in `DISPATCH` departments.
- **Inventory movement:** An append-only, signed quantity change of one item at one stock location, caused by one source line (receipt line, batch material line, transfer line, order line, adjustment or reversal).
- **Inventory balance:** A cached `SUM(quantity_delta)` per `(stock location, item)`, updated in the same transaction as its movements, and always rebuildable from the movements.
- **Pending transfer:** Finished-goods output submitted by Production for a `DISPATCH` department. It is not available stock until accepted.
- **Discrepancy:** `accepted quantity − submitted quantity` on a transfer line.
- **Tender:** One payment component of an order: `CASH`, `TRANSFER` (requires a bank reference) or `DEBT` (requires a customer; it is a receivable, not money received).
- **Settled order:** An order whose tenders add up exactly to its total: `PAID_PENDING_DISPATCH` when no debt is involved, or `CREDIT_APPROVED_PENDING_DISPATCH` when debt is involved and the credit policy allows it.
- **Push:** Reception's explicit action that makes a settled order visible in a `DISPATCH` department's fulfilment queue.
- **Reversal:** A new linked record that negates a posted record's ledger effect. The original is never edited or deleted.
- **Document number:** A human-readable, per-branch, gap-tolerant sequence (for example `RCV-000123`, `ORD-000456`) shown in the UI alongside the UUID.

---

## 3. Requirements

### Part A — Week 1 Close-Out

### Requirement 1: Client Admin Contract Repair (OPW-01)

**User Story:** As a tenant owner, I want the admin pages to load and save against the current API so that I can manage branches, departments, staff, roles and activity again.

**Acceptance Criteria:**
1. WHEN the client fetches `/branches`, `/departments`, `/staff`, `/roles`, `/items`, `/suppliers` or `/customers`, THE System SHALL parse the `OffsetPage<T>` envelope with `parseOffsetPage` and SHALL reject malformed envelopes with `INVALID_RESPONSE`.
2. WHEN the client fetches `/audit-events`, THE System SHALL parse `{ data, page: { limit, nextCursor } }` and SHALL offer "Load more" while `nextCursor` is not null.
3. THE client-admin list pages SHALL send `page`, `pageSize`, `search` and `status` to the API and render `totalRecords` and `totalPages` from the response, not from client-side slicing.
4. WHEN an owner adds a staff member, THE System SHALL send `{ email, displayName, roleKey, branchIds?, departmentIds? }` and SHALL NOT send `userId` or `authUserId`.
5. WHEN `GET /subscriptions/current` returns a status, THE client SHALL map `TRIALING`, `ACTIVE`, `PAST_DUE`, `SUSPENDED` and `CANCELED` to distinct states. IF the status is unknown, THEN the client SHALL show it as unknown, not active.
6. THE client SHALL take plan limits and enabled modules from the server's `entitlements` and `usage`, and SHALL NOT derive or default them on the client.
7. THE staff workspace bootstrap (`auth-client.ts`) and reference data (`reference-data.ts`) SHALL parse paginated responses, and SHALL request every page or use `/me` scopes so that no active branch, department or catalogue row is silently dropped.

### Requirement 2: Client Admin Wiring of Existing Endpoints (OPW-02)

**User Story:** As a tenant owner, I want to edit my business profile and settings, manage branches fully and invite staff by email so that I can finish setting up my business without support.

**Acceptance Criteria:**
1. WHEN an owner opens Business Profile, THE System SHALL load `GET /tenants/current` and allow editing through `PATCH /tenants/current`. Currency SHALL be read-only, and the logo SHALL be accepted only as an absolute `https:` URL.
2. WHEN a user with `settings:read` opens Business Settings, THE System SHALL show thresholds and credit settings. Only users with `settings:manage` SHALL edit them. Each save SHALL send `expectedVersion`. IF the API returns `STALE_SETTINGS`, THEN the System SHALL show the latest values and ask the user to re-apply their change.
3. WHEN a manager edits a branch, THE System SHALL call `PATCH /branches/:branchId` for name, contact, manager and status. IF the API returns `PLAN_LIMIT_REACHED` or refuses to deactivate the last active branch, THEN the System SHALL show a plain-language message.
4. THE Staff page SHALL list pending invitations (`GET /staff/invitations`) with resend and revoke actions, and SHALL show expired invitations as expired.
5. THE System SHALL provide a public invitation route that previews the invitation (`GET /invitations/preview`), hands off to sign-in or sign-up, and accepts it (`POST /invitations/accept`). It SHALL show distinct states for email mismatch, expired, revoked and already a member.
6. THE client error mapping SHALL include plain-language messages for `PLAN_LIMIT_REACHED`, `STALE_SETTINGS`, `STALE_RECORD`, `INVITATION_UNAVAILABLE` and `ALREADY_MEMBER`. It SHALL show an upgrade link only to holders of `subscription:read`.
7. THE business-admin navigation and operations pages SHALL be gated by `enabledModules` from `/me` entitlements.

### Requirement 3: Week 1 Verification and Documentation Close-Out (OPW-03)

**User Story:** As a maintainer, I want Week 1 verified and documented so that Week 2 starts from a known-green baseline.

**Acceptance Criteria:**
1. THE `pnpm --filter @repo/api test:e2e` suite (including `test/admin-readiness/*`) SHALL pass against PostgreSQL as `cadence_app`.
2. THE `apps/app` test suite SHALL pass. The 13 failing tests (logo SVG and copy assertions) SHALL be updated to the current branding and copy, or the regressions they reveal SHALL be fixed.
3. THE completed tasks in `.specs/tenant-admin-api-readiness/tasks.md` SHALL be ticked, and its Open Questions answers SHALL be recorded.
4. `docs/tasks.md` (Week 1 Module 2 E2E items), `docs/api/endpoints.md` and `apps/app/src/features/client-admin/API_READINESS.md` SHALL reflect the implemented behaviour.
5. `pnpm lint`, `pnpm format:check` and `pnpm build` SHALL pass, and the `exhaustive-deps` warnings in the client-admin list pages SHALL be resolved.

### Part B — Week 2 Operating Workflows

### Requirement 4: Inventory Ledger Foundation (OPW-04)

**User Story:** As an owner, I want every stock change recorded as an immutable movement at a specific department so that balances can always be explained and rebuilt.

**Acceptance Criteria:**
1. THE System SHALL record every stock change as a row in an append-only `inventory_movements` table. Each row SHALL hold tenant, branch, stock-location department, item, item UOM, signed `quantity_delta`, `movement_type`, source type, source record and source line, actor membership, nullable `shift_id`, nullable `client_timestamp`, and server `created_at`.
2. THE System SHALL reject `UPDATE`, `DELETE` and `TRUNCATE` on `inventory_movements` at the database level.
3. THE System SHALL maintain `inventory_balances` per `(tenant, department, item)` in the same transaction as each movement. A rebuild check SHALL show that every balance equals the sum of its movements.
4. IF a movement would make a balance negative, THEN THE System SHALL reject the whole operation with `409 STOCK_INSUFFICIENT` and SHALL write no partial records.
5. THE System SHALL enforce uniqueness of `(source_type, source_line_id, movement_type)` so that a source line can post a given movement only once.
6. THE System SHALL reject quantities that are zero or negative where a positive quantity is expected, or that have more than 4 decimal places. For items with UOM `EACH`, it SHALL also reject non-integer quantities. Rejections SHALL use `400 VALIDATION_FAILED`.
7. THE System SHALL validate that the stock location is an `ACTIVE` department in the actor's tenant and branch scope, of the type each workflow requires. Otherwise it SHALL return `422 LOCATION_INVALID`.
8. WHEN `GET /inventory/balances` is called, THE System SHALL return paginated balances filtered by department and item type. Holders of `inventory:raw:read` SHALL see `RAW_MATERIAL` balances, and holders of `inventory:read` SHALL see `FINISHED_GOOD` balances.
9. WHEN a holder of `inventory:availability:read` calls `GET /inventory/availability`, THE System SHALL return the finished-goods quantities held in the active `DISPATCH` departments of the actor's branches, with no cost, price or movement data.
10. WHEN `GET /inventory/movements` is called by a holder of `inventory:movements:read`, THE System SHALL return a keyset-paginated movement history filtered by department, item and date range.

### Requirement 5: Procurement Receipts (OPW-05)

**User Story:** As a manager, I want to record raw materials received from a supplier so that the store balance increases and the purchase is auditable.

**Acceptance Criteria:**
1. WHEN a holder of `procurement:create` posts `POST /procurement/receipts` with `Idempotency-Key`, supplier, destination `STORE` department, supplier reference, received date, optional notes and one or more lines (`itemId` of type `RAW_MATERIAL`, quantity, `unitCost` decimal string), THE System SHALL, in one transaction: insert the receipt and its lines, insert one `PROCUREMENT_RECEIPT` movement per line, update balances, assign a document number, and write a `procurement_receipt:create` audit event.
2. THE System SHALL reject inactive suppliers or items, non-raw items, a destination department that is not `STORE`, and duplicate items within one receipt, with `400 VALIDATION_FAILED` or `422 LOCATION_INVALID`.
3. THE System SHALL compute line totals and the receipt total server-side as decimals in the tenant's default currency, and SHALL ignore any client-supplied totals.
4. WHEN a holder of `ledger:reverse` posts `POST /procurement/receipts/:id/reverse` with a reason, THE System SHALL create a linked reversal receipt with negative movements, mark the original `REVERSED`, and audit both. IF the store no longer holds enough stock, THEN it SHALL return `409 STOCK_INSUFFICIENT`.
5. THE System SHALL reject reversing an already-reversed receipt, and reversing a reversal, with `409 INVALID_STATUS_TRANSITION`.
6. `GET /procurement/receipts` and `GET /procurement/receipts/:id` SHALL require `procurement:read`, and SHALL be paginated and filterable by supplier, department and date.

### Requirement 6: Petty-Cash Expenses (OPW-06)

**User Story:** As a manager, I want small cash outflows logged with a reason and approved above a threshold so that the drawer can be reconciled later.

**Acceptance Criteria:**
1. WHEN a holder of `expenses:create` posts `POST /expenses` with `Idempotency-Key`, category, amount (positive decimal string), reason, optional payee and reference, and department, THE System SHALL record the expense in the tenant currency, with nullable `shift_id`, and audit it.
2. IF the amount is less than or equal to `settings.thresholds.expenseApprovalAmount` and the threshold is greater than zero, THEN THE System SHALL record the expense as `APPROVED`. Otherwise it SHALL record it as `PENDING_APPROVAL`.
3. WHEN a holder of `expenses:approve` approves or rejects a `PENDING_APPROVAL` expense, THE System SHALL record the decision, the approver and the time, and audit it. THE System SHALL reject approval by the expense's own creator with `403 SCOPE_FORBIDDEN`.
4. WHEN a holder of `ledger:reverse` reverses an `APPROVED` expense with a reason, THE System SHALL create a linked reversing expense, mark the original `REVERSED`, and audit both.
5. THE System SHALL NOT return expenses to Production or Dispatch roles, which do not hold `expenses:read`.

### Requirement 7: Production Batches (OPW-07)

**User Story:** As a production supervisor, I want to log the materials I used, the products I made and the waste, so that raw stock is drawn down and output is sent to Dispatch for counting.

**Acceptance Criteria:**
1. WHEN a holder of `production:create`, scoped to a `PRODUCTION` department, posts `POST /production/batches` with `Idempotency-Key`, source `STORE` department, destination `DISPATCH` department (same branch), material lines (raw item, quantity), output lines (finished item, quantity, optional `expectedQuantity`), optional waste lines (item, quantity, reason) and notes, THE System SHALL, in one transaction:
   - insert the batch and its lines;
   - post `PRODUCTION_CONSUMPTION` movements (negative) at the source store;
   - post `PRODUCTION_WASTE` movements (negative) at the source store for raw-material waste;
   - create one `PENDING` stock transfer with one line per output;
   - write a `production_batch:create` audit event.
2. THE System SHALL NOT post any finished-goods movement when a batch is created. Output becomes stock only when its transfer is accepted.
3. Finished-goods waste lines SHALL be recorded for yield reporting only and SHALL NOT post movements.
4. WHERE an output line has `expectedQuantity`, THE System SHALL store `yieldVariance = quantity − expectedQuantity` and `yieldVariancePercent`. A variance SHALL NOT block the batch.
5. IF any source balance is insufficient, THEN THE System SHALL reject the batch with `409 STOCK_INSUFFICIENT`, reporting the item IDs only, and SHALL write nothing.
6. THE batch DTO SHALL NOT include unit costs, prices, or any sales or cash data.
7. Batches SHALL be immutable once posted. Corrections SHALL use `POST /production/batches/:id/reverse` (holder of `ledger:reverse`), which is allowed only while the transfer is still `PENDING`. A reversal SHALL return the consumed raw materials with positive movements and cancel the transfer.

### Requirement 8: Transfer Acceptance (OPW-08)

**User Story:** As a dispatch officer, I want to count what Production sent me and accept it into available stock, with any difference recorded, so that intake losses are visible.

**Acceptance Criteria:**
1. WHEN a holder of `transfer:read`, scoped to the destination `DISPATCH` department, calls `GET /transfers/pending`, THE System SHALL list `PENDING` transfers for that department with item names and UOM. It SHALL show submitted quantities according to the blind-count setting (design Open Question 1).
2. WHEN a holder of `transfer:accept` posts `POST /transfers/:id/accept` with `Idempotency-Key` and an accepted quantity (≥ 0) for every line, THE System SHALL, in one transaction:
   - lock the transfer;
   - require status `PENDING`;
   - post `TRANSFER_ACCEPTED` movements (positive) at the destination for every non-zero accepted quantity;
   - store the discrepancy per line;
   - set status `ACCEPTED` or `ACCEPTED_WITH_DISCREPANCY`;
   - write an audit event.
3. IF any line's discrepancy is not zero, THEN THE System SHALL require a reason, locking the first submitted count so it cannot be altered to match (design, blind count). WHERE the absolute discrepancy of any line exceeds `settings.thresholds.transferDisputeQty`, THE System SHALL create a `TRANSFER_DISCREPANCY` incident in the same transaction.
4. WHEN two devices accept the same transfer concurrently, THE System SHALL apply exactly one acceptance. The other SHALL receive `409 INVALID_STATUS_TRANSITION`, or an idempotent replay when it reuses the same key.
5. THE System SHALL reject acceptance by an actor not scoped to the destination department with `403 SCOPE_FORBIDDEN`, and SHALL reject lines that do not match the transfer's lines with `400 VALIDATION_FAILED`.

### Requirement 9: Orders and Split Tenders (OPW-09)

**User Story:** As a cashier, I want to create an order and take payment across cash, transfer and credit so that every sale is captured with proof of how it was paid.

**Acceptance Criteria:**
1. WHEN a holder of `orders:create`, scoped to a `RECEPTION` department, posts `POST /orders` with `Idempotency-Key`, lines (active `FINISHED_GOOD` item, quantity), optional `customerId` and optional tenders, THE System SHALL price each line from the item's current `sellingPrice` (snapshotting the unit price), compute the total server-side, assign a document number, and record the order with nullable `shift_id`.
2. THE System SHALL reject client-supplied prices or totals, items without a selling price, and items priced in a currency other than the tenant's default currency, with `400 VALIDATION_FAILED`.
3. WHEN tenders are posted (at creation, or with `POST /orders/:id/payments`, requiring `payments:create`), THE System SHALL insert one `payments` row per tender. A `TRANSFER` tender SHALL require a non-empty bank reference. A `DEBT` tender SHALL require the order's customer.
4. IF the existing tenders plus the new tenders would exceed the order total, THEN THE System SHALL reject the request with `422 TENDER_EXCEEDS_TOTAL`.
5. THE System SHALL derive `paymentStatus` (`UNPAID`, `PARTIALLY_PAID`, `PAID`, `CREDIT_OUTSTANDING`) and order status (`PENDING_SETTLEMENT`, `PAID_PENDING_DISPATCH`, `CREDIT_APPROVED_PENDING_DISPATCH`) from the tender rows in the same transaction.
6. THE System SHALL treat `DEBT` tenders as receivables only. They SHALL NOT be counted as money received.
7. WHEN a holder of `orders:cancel` cancels an order that has not been pushed, giving a reason, THE System SHALL insert reversing payment rows and reversing customer-ledger entries, set status `CANCELLED`, and audit the cancellation. Cancelling a pushed or fulfilled order SHALL return `409 INVALID_STATUS_TRANSITION`.

### Requirement 10: Customer Credit Ledger and Repayments (OPW-10)

**User Story:** As a cashier, I want debt to be tracked per customer against a ceiling, and repayments to be recorded, so that receivables are always known.

**Acceptance Criteria:**
1. WHEN a `DEBT` tender is posted, THE System SHALL insert a `DEBT_CHARGE` row in the append-only `customer_ledger_entries` table in the same transaction.
2. THE System SHALL compute the customer's outstanding balance as the sum of their ledger entries, locking the customer row while doing so.
3. IF a `DEBT` tender would take the balance above the customer's `creditCeiling` and `settings.credit.blockSalesOverCeiling` is true, THEN THE System SHALL reject the tender with `422 CREDIT_CEILING_EXCEEDED`. IF the setting is false, THEN THE System SHALL accept the tender and create a `DEBT_CEILING_BREACH` incident in the same transaction.
4. WHEN a holder of `repayments:create` posts `POST /customers/:id/repayments` with `Idempotency-Key`, an amount and a `CASH` or `TRANSFER` tender (transfer requires a reference), THE System SHALL insert a `payments` row with purpose `DEBT_REPAYMENT` and a `REPAYMENT` ledger entry. IF the amount exceeds the outstanding balance, THEN THE System SHALL reject it with `422 REPAYMENT_EXCEEDS_BALANCE`.
5. `GET /customers/:id/ledger` SHALL require `customers:ledger:read`, return entries keyset-paginated with the running balance, and include aging buckets (0–7, 8–14, 15–30 and over 30 days) for the open balance.

### Requirement 11: Push to Dispatch and Fulfilment (OPW-11)

**User Story:** As a dispatch officer, I want to see only orders Reception has pushed to me, and to mark them fulfilled so that stock goes down exactly once.

**Acceptance Criteria:**
1. WHEN a holder of `orders:push` pushes an order in `PAID_PENDING_DISPATCH` or `CREDIT_APPROVED_PENDING_DISPATCH` to an `ACTIVE` `DISPATCH` department in the same branch, THE System SHALL set status `PUSHED`, record the destination department, the actor and the time, and audit the push. Pushing from any other status SHALL return `409 INVALID_STATUS_TRANSITION`.
2. `GET /fulfillment/queue` (requires `fulfillment:read`) SHALL return only `PUSHED` orders for the actor's dispatch department, oldest first.
3. THE fulfilment DTO SHALL contain only the order number, line items, quantities, UOM, customer display name, pushed time and status. It SHALL contain no prices, totals, tenders, balances or customer contact details.
4. WHEN a holder of `fulfillment:complete` posts `POST /orders/:id/fulfill` with `Idempotency-Key`, THE System SHALL, in one transaction:
   - lock the order;
   - require status `PUSHED` and the actor's department to match the push destination;
   - post `FULFILLMENT` movements (negative) for every line at that department;
   - set status `FULFILLED`, recording the fulfiller, the time and an optional device ID;
   - write an audit event.
5. IF finished stock is insufficient, THEN THE System SHALL reject fulfilment with `409 STOCK_INSUFFICIENT`. Partial fulfilment is not supported.
6. WHEN the same order is fulfilled twice, concurrently or by retry, THE System SHALL deduct stock exactly once. The second request SHALL receive an idempotent replay when it reuses the same key, or `409 INVALID_STATUS_TRANSITION` otherwise.

### Requirement 12: Stock Counts and Adjustments (OPW-12)

**User Story:** As a dispatch officer or manager, I want to record physical counts against expected balances, and managers to correct stock with an approved adjustment, so that differences are visible and fixed explicitly.

**Acceptance Criteria:**
1. WHEN a holder of `inventory:count` posts `POST /inventory/counts` for their department with counted quantities per item, THE System SHALL store each count with a snapshot of the expected balance and the variance, with nullable `shift_id`. A count SHALL NOT post any movement.
2. WHEN a holder of `inventory:adjust` posts `POST /inventory/adjustments` with department, item, signed quantity, reason and optional `countId`, THE System SHALL post an `ADJUSTMENT` movement and audit it. A negative adjustment SHALL be subject to the non-negative rule.
3. A count visible to dispatch roles SHALL show quantities only, with no item cost or value.

### Requirement 13: Minimal Incidents (OPW-13)

**User Story:** As a manager, I want discrepancies and credit breaches recorded as incidents at the moment they happen so that the Week 3 inbox has a complete history.

**Acceptance Criteria:**
1. THE System SHALL create incidents only inside the transaction of the operation that triggers them, with type (`TRANSFER_DISCREPANCY` or `DEBT_CEILING_BREACH`), severity, branch, department, subject type and ID, a safe summary of values, and status `OPEN`.
2. `GET /incidents` SHALL require `incidents:read` (manager and owner by default) and return a paginated, read-only list. A `DEBT_CEILING_BREACH` summary SHALL NOT be returned to roles without `customers:read`.
3. Week 2 SHALL expose no endpoint that updates or deletes incidents.

### Requirement 14: Role Boundaries and Field-Level Redaction (OPW-14)

**User Story:** As an owner, I want each department to see only what its role allows so that the isolation promised in the PRD holds on every new endpoint.

**Acceptance Criteria:**
1. THE System SHALL authorize every Week 2 endpoint on the server with `@RequirePermission` and department-scope checks. It SHALL never trust tenant, branch or department IDs in the request body that are not also validated against the actor's scopes.
2. Production roles SHALL NOT receive sales, cash, customer or procurement-cost data from any endpoint.
3. Dispatch roles SHALL NOT receive monetary values, procurement records or raw-material balances from any endpoint.
4. Reception roles SHALL NOT receive production batches, raw-material balances or fulfilment controls. They MAY see the finished stock available in Dispatch (OPW-04.9).
5. THE new permission keys SHALL be added to `PERMISSION_KEYS`, role ceilings, starter defaults and `MODULE_PERMISSIONS`. Existing customized roles SHALL NOT gain the keys automatically, and this SHALL be documented in the rollout notes.
6. Every new tenant table SHALL be protected by `cadence_protect_tenant_table`. Ledger tables (`inventory_movements`, `customer_ledger_entries`, `payments`) SHALL be append-only.

### Requirement 15: Staff Workspace Integration (OPW-15)

**User Story:** As a staff member, I want my department workspace to post real records to the server so that my work counts.

**Acceptance Criteria:**
1. THE Procurement (STORE), Production, Disbursement (DISPATCH) and Reception workspaces SHALL replace their "unavailable" states with API-backed pages for the Week 2 endpoints their role permits.
2. Each mutation SHALL send a stable `Idempotency-Key` generated when the user submits, and reuse it on retry. The UI SHALL show "Saving…", then the server's confirmation (document number) or a plain-language error. It SHALL never show a simulated success.
3. WHILE the device is offline, THE System SHALL keep long-form drafts locally (existing `draft.ts`) and SHALL disable submit with an explanation. The queued outbox is Week 3.
4. Money SHALL be entered and shown with decimal-safe helpers (integer minor units on the client, decimal strings on the wire). Quantity inputs SHALL respect the item's UOM, with integers for `EACH`.
5. The Reception payment form SHALL require a bank reference for transfer tenders and a customer for debt tenders, and SHALL show a server-side credit-ceiling rejection inline.

### Requirement 16: Seeded End-to-End Operating Scenario (OPW-16)

**User Story:** As a maintainer, I want one automated scenario that runs from receipt through fulfilment so that ledger correctness is proven on every change.

**Acceptance Criteria:**
1. THE E2E suite SHALL run, as `cadence_app`: receipt of flour and sugar into Store → batch consuming them and outputting loaves to a pending transfer → Dispatch accepting with a one-loaf discrepancy (incident created) → order paid with cash, transfer and debt → push → fulfilment.
2. At the end of the scenario, every balance SHALL equal the sum of its movements, the customer's balance SHALL equal the debt tender, and exactly one incident of each triggered type SHALL exist.
3. Retrying every mutation with the same `Idempotency-Key` SHALL change no balance, ledger or incident count.
4. An order that has not been pushed SHALL never appear in `GET /fulfillment/queue`.
5. Calling every Week 2 read endpoint as Production and Dispatch actors SHALL return no monetary fields, as verified by a schema-level key scan.
