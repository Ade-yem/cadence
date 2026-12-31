# Design Document

## Module: Week 1 Close-Out and Week 2 Operating Workflows

### Cadence: client-admin contract repair; procurement → production → transfer → order → fulfilment ledgers

---

## Overview

The work has two parts.

**Part A (Week 1 close-out)** is mostly client work in `apps/app`. The parsers move to the API's paginated envelopes. Staff creation becomes an email invitation. Subscription and module data come from the server's entitlements. The endpoints that already exist get wired: profile, settings, branch update, invitations and the accept page. Week 1 is then verified against the real database. No new API surface is needed.

**Part B (Week 2)** adds the operational ledgers. One idea underpins it:

> Every stock change is one row in `inventory_movements`, keyed by the source line that caused it, written in the same transaction as that source record, its cached balance, its audit event and any incident it triggers.

Each workflow (receipt, batch, transfer acceptance, fulfilment, adjustment, reversal) is a **posting**: a domain service validates scope and input, then calls a single `InventoryLedgerService.post(tx, movements[])`. That service locks the affected balance rows in a fixed order, checks that no balance goes negative, inserts the movements and updates the balances. Money follows the same pattern through `payments` and `customer_ledger_entries`. Each critical mutation runs inside `IdempotencyService.runInIdempotentTx` (Mode A), so a retry with the same `Idempotency-Key` returns the original result and posts nothing.

Week 3 builds on this without migrating data. `shift_id` is already present (nullable) on every record. Incidents already exist. Payments carry everything the cash formula needs (`purpose`, `tender_type`, sign). Counts store their expected-value snapshot.

## Current Architecture and Evidence

| Concern | Existing implementation | Design implication |
|---|---|---|
| Client list parsing | `client-admin-api.ts`, `reference-data.ts`, `auth-client.ts` call `rows()` (array only); `parseOffsetPage` exists in `contracts.ts` but is unused | Replace with `parseOffsetPage`. Add `parseKeysetPage` for audit and ledger history. Fixtures return real envelopes |
| Client staff create | `CreateStaffInput { userId, … }`; API `CreateStaffDto` takes `email` + required `displayName` with `forbidNonWhitelisted` | Rewrite `StaffModal` as an invite form |
| Subscription in client | `fetchSubscription` maps unknown and `SUSPENDED` to `active`; `maxDepartments = maxBranches * 4`; all modules enabled | Use `parseEntitlements` on `entitlements`/`usage`. Add `suspended` and `unknown` states |
| Catalog | `catalog_items` is tenant-wide, with `uom` and `selling_price numeric(19,4)`; `currency` defaults to `'USD'` | Stock is per department, not per item. Orders price from `selling_price` and reject a currency mismatch against `tenants.default_currency`. Migration E changes the column default (see Open Question 4) |
| Departments | `type` ∈ `RECEPTION/PRODUCTION/DISPATCH/STORE`; `departmentKind`: `STORE → procurement`, `DISPATCH → disbursement` | Stock location = department. Workflows validate the location type (receipt → STORE, consume → STORE, transfer → DISPATCH, fulfil → DISPATCH) |
| Thresholds and credit | `tenant-settings.service.ts`: `transferDisputeQty`, `expenseApprovalAmount`, `blockSalesOverCeiling`, `maxCustomerCreditCeiling` | Read inside the posting transaction. Week 2 adds no new settings |
| Idempotency | `IdempotencyService.runInIdempotentTx(params, fn)`: actor-scoped, 24 h, fingerprinted | Required on every Week 2 `POST` that writes ledger rows. `Idempotency-Key` header is mandatory (`400` if absent) |
| RLS | `withTenantTransaction`; `cadence_protect_tenant_table(table, append_only)`; `tenant-db-rls.spec.ts` enforces coverage | Every new table is protected. Ledgers are `append_only = true` |
| Permissions | Operational keys exist (`procurement:*`, `production:*`, `transfer:create/accept`, `fulfillment:*`, `orders:read/create`, `payments:create`, `expenses:create`, `inventory:raw:read`) | Add `transfer:read`, `inventory:read`, `inventory:movements:read`, `inventory:count`, `inventory:adjust`, `expenses:read`, `expenses:approve`, `ledger:reverse`, `orders:push`, `orders:cancel`, `customers:ledger:read`, `repayments:create`, `incidents:read` |
| Audit | `AuditService` + `audit-summary-allowlist.ts` (client-safe summaries) | New actions are added to the allowlist with safe summary keys (no money in fulfilment or production summaries) |
| Staff workspace | Local models: procurement `ProcurementReceipt` (kobo), reception `Tender` and `OrderStatus` (`PENDING_SETTLEMENT…PUSHED`), disbursement transfer and order projections | Server DTOs mirror the existing client statuses. The client converts kobo ⇄ decimal strings at the boundary |
| Shifts and incidents | None | `shift_id uuid NULL` everywhere (FK added in Week 3). Minimal `incidents` table now |

## Architecture

```text
 apps/app
  ├─ client-admin  (Part A: parsers, invite, profile/settings/branches, entitlements)
  └─ staff-workspace
       procurement(STORE)  production(PRODUCTION)  disbursement(DISPATCH)  reception(RECEPTION)
            │  Idempotency-Key + x-tenant-id / x-branch-id / x-department-id
            ▼
 ┌──────────────────────────────── apps/api ───────────────────────────────────────────────┐
 │ SessionGuard → TenantScopeGuard(AccessContextResolver) → PermissionGuard → Controller   │
 │                                                                                         │
 │  ProcurementController  ExpensesController  ProductionController  TransfersController   │
 │  OrdersController  FulfillmentController  CustomerLedgerController  InventoryController  │
 │  IncidentsController (read-only)                                                         │
 │        │                                                                                │
 │        ▼  IdempotencyService.runInIdempotentTx(tenant tx, RLS)                          │
 │  ┌────────────────────────────── one transaction ───────────────────────────────┐       │
 │  │ Domain service (validate scope/location/type, compute totals server-side)    │       │
 │  │   ├─ DocumentNumberService.next(tx, branch, kind)      (row lock)            │       │
 │  │   ├─ InventoryLedgerService.post(tx, movements[])                            │       │
 │  │   │     lock inventory_balances ORDER BY department_id, item_id FOR UPDATE   │       │
 │  │   │     assert balance + delta ≥ 0  → STOCK_INSUFFICIENT                     │       │
 │  │   │     INSERT inventory_movements; UPSERT inventory_balances                │       │
 │  │   ├─ PaymentLedgerService.post(tx, payments[], ledgerEntries[])              │       │
 │  │   │     lock customers row FOR UPDATE; ceiling policy                        │       │
 │  │   ├─ IncidentService.raise(tx, …)       (TRANSFER_DISCREPANCY, DEBT_CEILING) │       │
 │  │   └─ AuditService.log(tx, …)                                                 │       │
 │  └──────────────────────────────────────────────────────────────────────────────┘       │
 └──────────────────────────────────────────┬──────────────────────────────────────────────┘
                                            ▼
     PostgreSQL (Neon) as cadence_app, RLS by app.tenant_id
     append-only: inventory_movements, payments, customer_ledger_entries, audit_events
```

## Data and Identity Contracts

All tables have `id uuid pk default gen_random_uuid()`, `tenant_id uuid not null` (RLS) and `created_at timestamptz default now()`. Money is `numeric(19,4)` plus `currency char(3)`. Quantities are `numeric(19,4)`. `shift_id uuid null` is present on every operational header (no FK until Week 3). `client_timestamp timestamptz null` is evidence only. `created_by_membership_id uuid not null` references `tenant_memberships`. Composite FKs `(tenant_id, x_id)` are used wherever the referenced table supports them, so that rows cannot cross tenants.

### Ledger core (Migration F)

| Table | Key columns | Constraints |
|---|---|---|
| `inventory_movements` (append-only) | `branch_id`, `department_id` (location), `item_id`, `uom`, `quantity_delta`, `movement_type` (`PROCUREMENT_RECEIPT`, `PROCUREMENT_REVERSAL`, `PRODUCTION_CONSUMPTION`, `PRODUCTION_WASTE`, `PRODUCTION_REVERSAL`, `TRANSFER_ACCEPTED`, `FULFILLMENT`, `ADJUSTMENT`), `source_type`, `source_id`, `source_line_id`, `reverses_movement_id` | `quantity_delta <> 0`; UNIQUE `(tenant_id, source_type, source_line_id, movement_type)`; index `(tenant_id, department_id, item_id, created_at, id)` |
| `inventory_balances` (cache) | `department_id`, `item_id`, `quantity`, `last_movement_id`, `updated_at` | PK `(tenant_id, department_id, item_id)`; CHECK `quantity >= 0`; only `InventoryLedgerService` writes it; rebuild check query `TEST-OPW-LED-004` |
| `document_sequences` | `branch_id`, `kind` (`RCV`, `EXP`, `BAT`, `TRF`, `ORD`, `CNT`, `ADJ`), `next_value` | PK `(tenant_id, branch_id, kind)`; row lock per increment |

### Procurement and expenses (Migration G)

| Table | Key columns | Notes |
|---|---|---|
| `procurement_receipts` | `branch_id`, `department_id` (STORE), `supplier_id`, `number`, `supplier_reference`, `received_on date`, `total_amount`, `currency`, `status` (`POSTED`, `REVERSED`), `reverses_receipt_id`, `reversal_reason`, `notes` | UNIQUE `(tenant_id, branch_id, number)` (numbering is per branch, for every numbered record); reversal rows have status `POSTED` and negative lines |
| `procurement_receipt_lines` | `receipt_id`, `item_id`, `quantity`, `unit_cost`, `line_total` | UNIQUE `(receipt_id, item_id)` |
| `cash_expenses` | `branch_id`, `department_id`, `number`, `category`, `amount`, `currency`, `reason`, `payee`, `reference`, `status` (`PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `REVERSED`), `decided_by_membership_id`, `decided_at`, `decision_note`, `reverses_expense_id`, `shift_id` | Status transitions only through the service; `version int` for decisions |

### Production and transfers (Migration H)

| Table | Key columns | Notes |
|---|---|---|
| `production_batches` | `branch_id`, `department_id` (PRODUCTION), `source_department_id` (STORE), `destination_department_id` (DISPATCH), `number`, `status` (`POSTED`, `REVERSED`), `notes`, `shift_id`, `reversal_reason` | |
| `production_batch_materials` | `batch_id`, `item_id` (RAW), `quantity` | UNIQUE `(batch_id, item_id)` |
| `production_batch_outputs` | `batch_id`, `item_id` (FINISHED), `quantity` (integer if `EACH`), `expected_quantity`, `yield_variance`, `yield_variance_percent numeric(9,4)` | |
| `production_batch_waste` | `batch_id`, `item_id`, `quantity`, `reason` (`BURNT`, `DROPPED`, `SPOILED`, `QUALITY_REJECT`, `OTHER`), `note` | Raw-material waste posts a movement; finished-goods waste does not |
| `stock_transfers` | `branch_id`, `batch_id`, `source_department_id`, `destination_department_id`, `number`, `status` (`PENDING`, `ACCEPTED`, `ACCEPTED_WITH_DISCREPANCY`, `CANCELLED`), `accepted_by_membership_id`, `accepted_at`, `discrepancy_reason`, `version` | Partial index on `(tenant_id, destination_department_id) WHERE status = 'PENDING'` |
| `stock_transfer_lines` | `transfer_id`, `item_id`, `submitted_quantity`, `accepted_quantity`, `discrepancy_quantity` | |

### Orders, payments and credit (Migration I)

| Table | Key columns | Notes |
|---|---|---|
| `orders` | `branch_id`, `department_id` (RECEPTION), `customer_id null`, `number`, `status` (`PENDING_SETTLEMENT`, `PAID_PENDING_DISPATCH`, `CREDIT_APPROVED_PENDING_DISPATCH`, `PUSHED`, `FULFILLED`, `CANCELLED`), `payment_status` (`UNPAID`, `PARTIALLY_PAID`, `PAID`, `CREDIT_OUTSTANDING`), `currency`, `total_amount`, `dispatch_department_id`, `pushed_at/by`, `fulfilled_at/by`, `fulfilled_device_id`, `cancelled_at/by`, `cancel_reason`, `shift_id`, `version` | Index `(tenant_id, dispatch_department_id, status, pushed_at)` for the queue |
| `order_items` | `order_id`, `item_id`, `quantity`, `unit_price`, `line_total` | `unit_price` snapshotted from the catalog |
| `payments` (append-only) | `branch_id`, `department_id`, `order_id null`, `customer_id null`, `purpose` (`ORDER_TENDER`, `DEBT_REPAYMENT`), `tender_type` (`CASH`, `TRANSFER`, `DEBT`), `amount` (signed; negative only when `reverses_payment_id` is set), `currency`, `bank_reference`, `reverses_payment_id`, `shift_id` | CHECK: `TRANSFER ⇒ bank_reference IS NOT NULL`; `DEBT ⇒ customer_id IS NOT NULL AND purpose = 'ORDER_TENDER'`; `DEBT_REPAYMENT ⇒ tender_type IN ('CASH','TRANSFER')` |
| `customer_ledger_entries` (append-only) | `customer_id`, `entry_type` (`DEBT_CHARGE`, `REPAYMENT`, `REVERSAL`), `amount` (signed: charge +, repayment −), `currency`, `payment_id`, `order_id`, `reverses_entry_id` | Index `(tenant_id, customer_id, created_at, id)` |

Week 3 cash formula (stored data only): `expected drawer = opening float + Σ payments.amount WHERE tender_type = 'CASH' − Σ approved cash_expenses.amount` (net of reversals), per shift. Transfers and debt never enter it.

### Counts and incidents (Migration J)

| Table | Key columns | Notes |
|---|---|---|
| `stock_counts` | `branch_id`, `department_id`, `number`, `shift_id`, `note` | |
| `stock_count_lines` | `count_id`, `item_id`, `counted_quantity`, `expected_quantity` (balance snapshot at insert), `variance_quantity` | |
| `inventory_adjustments` | `branch_id`, `department_id`, `item_id`, `quantity_delta`, `reason`, `count_id null`, `number` | Posts one `ADJUSTMENT` movement |
| `incidents` | `branch_id`, `department_id`, `type` (`TRANSFER_DISCREPANCY`, `DEBT_CEILING_BREACH`), `severity` (`LOW`, `MEDIUM`, `HIGH`), `subject_type`, `subject_id`, `summary jsonb` (allowlisted keys), `status` (`OPEN`) | `append_only = false` (Week 3 adds status transitions); Week 2 has no update path |

### Migration E (housekeeping)

`catalog_items.currency` loses its `'USD'` default. `POST /items` sets the currency from `tenants.default_currency` (see Open Question 4).

### State machines

```text
Receipt:   POSTED ──reverse──► REVERSED            (reversal row itself: POSTED, negative lines)
Expense:   PENDING_APPROVAL ──approve──► APPROVED ──reverse──► REVERSED
                           └─reject───► REJECTED
           (≤ threshold and threshold > 0 → created as APPROVED)
Batch:     POSTED ──reverse (transfer still PENDING)──► REVERSED   (transfer → CANCELLED)
Transfer:  PENDING ──accept──► ACCEPTED | ACCEPTED_WITH_DISCREPANCY
                  └─batch reversed──► CANCELLED
Order:     PENDING_SETTLEMENT ──tenders = total──► PAID_PENDING_DISPATCH | CREDIT_APPROVED_PENDING_DISPATCH
           *_PENDING_DISPATCH ──push──► PUSHED ──fulfil──► FULFILLED
           PENDING_SETTLEMENT | *_PENDING_DISPATCH ──cancel──► CANCELLED
```

## API and Security Boundaries

All routes are under `/api/v1`, with the guard chain `SessionGuard → TenantScopeGuard → PermissionGuard`. Every `POST` that writes requires `Idempotency-Key`. DTOs use class-validator under the global `ValidationPipe`. Shared request and response types live in `packages/shared`. Lists use `OffsetPage<T>`; histories use a keyset cursor.

| Endpoint | Permission | Department scope | Notes |
|---|---|---|---|
| `GET /inventory/balances` | `inventory:raw:read` or `inventory:read` (by item type) | raw: actor's branches; finished: actor's departments | Paginated; no cost fields. Raw stock sits in stores, which production roles are not assigned to |
| `GET /inventory/availability` | `inventory:availability:read` | actor's branch | Finished goods in active DISPATCH departments; item, UOM and quantity only |
| `GET /inventory/movements` | `inventory:movements:read` | actor's departments | Keyset cursor |
| `POST /inventory/counts`, `GET /inventory/counts` | `inventory:count` | actor's department | No movement |
| `POST /inventory/adjustments` | `inventory:adjust` | branch | Manager only by default |
| `POST /procurement/receipts`, `GET …`, `GET …/:id` | `procurement:create` / `procurement:read` | STORE department | |
| `POST /procurement/receipts/:id/reverse` | `ledger:reverse` | branch | Reason required |
| `POST /expenses`, `GET /expenses` | `expenses:create` / `expenses:read` | actor's department | |
| `POST /expenses/:id/approve`, `/reject` | `expenses:approve` | branch | Not the creator; `expectedVersion` |
| `POST /expenses/:id/reverse` | `ledger:reverse` | branch | |
| `POST /production/batches`, `GET …`, `GET …/:id` | `production:create` / `production:read` | PRODUCTION department | Source STORE and destination DISPATCH in the same branch |
| `GET /production/options` | `production:create` | PRODUCTION department | Active raw and finished items (no prices) and the branch's STORE and DISPATCH departments |
| `POST /production/batches/:id/reverse` | `ledger:reverse` | branch | Only while the transfer is `PENDING` |
| `GET /transfers/pending` | `transfer:read` | DISPATCH destination | Blind count: no submitted quantities |
| `POST /transfers/:id/accept` | `transfer:accept` | DISPATCH destination | All lines required |
| `POST /orders`, `GET /orders`, `GET /orders/:id` | `orders:create` / `orders:read` | RECEPTION department | Server pricing |
| `POST /orders/:id/payments` | `payments:create` | RECEPTION | |
| `GET /orders/dispatch-departments` | `orders:push` | actor's branches | Active DISPATCH departments to choose from |
| `POST /orders/:id/push` | `orders:push` | RECEPTION | `dispatchDepartmentId` required when the branch has more than one active DISPATCH department |
| `POST /orders/:id/cancel` | `orders:cancel` | RECEPTION / manager | Not after push |
| `GET /fulfillment/queue` | `fulfillment:read` | DISPATCH | `FulfillmentOrderDto` (no money) |
| `POST /orders/:id/fulfill` | `fulfillment:complete` | push-destination DISPATCH | Optional `deviceId` |
| `GET /customers/:id/ledger` | `customers:ledger:read` | branch | Keyset cursor + aging |
| `POST /customers/:id/repayments` | `repayments:create` | RECEPTION | |
| `GET /incidents` | `incidents:read` | branch | Read-only |

**Blind count and the discrepancy reason.** Demanding a reason only when counts differ would reveal that a count is wrong and let it be adjusted until it matches. So the first count is locked: if it differs and has no reason, the count is stored, the transfer stays `PENDING` and the response is `409 DISCREPANCY_REASON_REQUIRED`. The same quantities must then be resubmitted with a reason; different quantities are refused with `409 CONFLICT`.

**Location scope.** `OWNER` may act on any department of the tenant. A `MANAGER`-based role may act on any department in its assigned branches. Every other role may act only on its assigned departments. Out of scope is `403 SCOPE_FORBIDDEN`; an unknown, inactive or wrong-type department is `422 LOCATION_INVALID`.

**Field-level redaction is done with types, not filtering.** Each audience gets its own DTO type and mapper:

- `FulfillmentOrderDto` has no money fields.
- `ProductionBatchDto` has no cost fields.
- `TransferForDispatchDto` has no batch materials and, under blind count, no submitted quantity before acceptance.
- `InventoryBalanceDto` has no value field.

A unit test walks every DTO returned to Production and Dispatch and fails on any key matching `/amount|price|cost|total|tender|balanceAmount|currency/i` (`TEST-OPW-SEC-003`).

**Default grants for new permission keys** (ceilings follow the defaults):

| Key | OWNER | MANAGER | RECEPTIONIST | PRODUCTION_SUPERVISOR | DISPATCH_OFFICER |
|---|---|---|---|---|---|
| `transfer:read` | ✓ | ✓ | | ✓ | ✓ |
| `inventory:read` (finished) | ✓ | ✓ | | | ✓ |
| `inventory:availability:read` | ✓ | ✓ | ✓ | | ✓ |
| `inventory:movements:read` | ✓ | ✓ | | | |
| `inventory:count` | ✓ | ✓ | | | ✓ |
| `inventory:adjust`, `ledger:reverse`, `expenses:approve`, `incidents:read` | ✓ | ✓ | | | |
| `expenses:read` | ✓ | ✓ | | | |
| `orders:push`, `repayments:create`, `customers:ledger:read` | ✓ | ✓ | ✓ | | |
| `orders:cancel` | ✓ | ✓ | ✓ | | |

`MODULE_PERMISSIONS` gains the new keys:

- `inventory`: `inventory:availability:read`, `inventory:read`, `inventory:movements:read`, `inventory:count`, `inventory:adjust`
- `orders`: `orders:push`, `orders:cancel`, `transfer:read`
- `payments`: `expenses:read`, `expenses:approve`
- `credits`: `customers:ledger:read`, `repayments:create`

`ledger:reverse` and `incidents:read` are not module-gated.

**New `ERROR_CODES`:** `STOCK_INSUFFICIENT`, `LOCATION_INVALID`, `TENDER_EXCEEDS_TOTAL`, `CREDIT_CEILING_EXCEEDED`, `REPAYMENT_EXCEEDS_BALANCE`, `IDEMPOTENCY_KEY_REQUIRED`. `details` carries IDs only, never amounts, for Production and Dispatch callers.

**Concurrency:**

- Header rows (`stock_transfers`, `orders`, `cash_expenses`) are locked with `SELECT … FOR UPDATE` and their status is re-checked after the lock.
- Balance rows are locked in `(department_id, item_id)` order to avoid deadlocks.
- Customer rows are locked for ceiling and repayment checks.
- `version` is bumped on every header transition. It is exposed as an optional `expectedVersion` for UI conflict messages (`409 STALE_RECORD`).

**Audit:** new actions are added to the audit allowlist with safe summary keys:

- `procurement_receipt:create`, `procurement_receipt:reverse`
- `expense:create`, `expense:approve`, `expense:reject`, `expense:reverse`
- `production_batch:create`, `production_batch:reverse`
- `transfer:accept`
- `order:create`, `order:payment`, `order:push`, `order:fulfill`, `order:cancel`
- `customer:repayment`
- `inventory:count`, `inventory:adjust`

Summaries for transfer and fulfilment actions carry quantities and numbers only.

## UI and Interaction Design

- **Client admin (Part A).** Reuse the existing `AdminPageHeader`, `SearchFilterBar`, `Pagination`, `EmptyState`, `ErrorState` and `ConfirmDialog`. List pages are driven by the server through `usePagination` with server totals. The settings form shows an inline conflict banner on `STALE_SETTINGS`. The invitation accept page lives outside the authenticated layout, moves focus to its heading, and uses `role="status"` for outcomes.
- **Staff workspace (Part B).** Keep the existing Figtree typography, `sw-*` shell, `StaffTable` and dialogs. Each department page replaces its unavailable state:
  - Procurement: receipt form (multi-line, decimal-safe) and receipt ledger with reversal for managers.
  - Production: batch form (materials, outputs with optional expected quantity, waste) and history.
  - Disbursement: pending transfers (count-entry table, required reason on difference), fulfilment board (no money), counts.
  - Reception: order entry, tender fields (reference required for transfer, customer required for debt), push action with a confirmation dialog, customer credit, repayments.
- **Submit states.** Idle → Saving (button disabled, `aria-busy`) → Confirmed (document number, focus moves to the confirmation) or Error (plain language, inputs kept, same `Idempotency-Key` reused on retry until the input changes).
- **Offline.** Submit is disabled with "You're offline: your draft is saved on this device." Drafts use the existing `draft.ts`.
- **Accessibility.** Tables have header cells. Quantity and amount inputs carry `inputMode="decimal"` (or `numeric` for `EACH`) and visible units. Errors are linked with `aria-describedby`. Every flow is keyboard-only operable.

## Open Questions (answered 2026-12-13)

1. **Blind count at transfer acceptance.** Dispatch does **not** see Production's submitted quantity before counting. A tenant setting can come later.
2. **Expense approval.** With the default `expenseApprovalAmount = 0`, every expense needs approval by a manager or owner, and the decision is audit logged.
3. **Multiple dispatch departments.** Reception chooses one when pushing, only when the branch has more than one active DISPATCH department.
4. **Currency.** The default currency is the naira (`NGN`): new tenants, catalog items and customers default to the tenant's currency. Existing rows in another currency are reported, not rewritten.
5. **Reception stock visibility.** Reception **can** see the finished stock available in Dispatch, as quantities only, through `GET /inventory/availability` (`inventory:availability:read`).
6. **Order numbering.** Per branch (default; not otherwise specified).
