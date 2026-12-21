# Client Admin Review: Status and Remaining Work

**Date:** 2026-12-13
**Branch reviewed:** `cd/fix-issues-with-week-1-implementations` (head `7c736de`)
**Scope:** The tenant (client) admin UI in `apps/app/src/features/client-admin`, and the API endpoints it depends on (`.specs/tenant-admin-api-readiness`).

## Status update (2026-12-21)

Findings 1–3 are fixed and to-do items A1–A5, B1–B8 and D1–D4 are done. The page-by-page table below describes the state **before** those changes. Still open: B9 (master-data pages, needs a product decision), C1 (sales trend), C2, C3, C5 and D6.

## Summary

The API side of the tenant-admin readiness spec has largely landed. It covers the shared access-context resolver, entitlements, tenant profile and settings, branch update, email invitations, pagination and master-data updates. The client admin has not been updated to match. Three changes break the admin pages that worked before:

1. **Every list page fails to load.** The list endpoints now return a paginated envelope (`{ data, page }`), but the client still expects a bare array.
2. **Adding a staff member fails.** The client sends `userId`. The API's global `ValidationPipe` rejects unknown fields and now requires `displayName`.
3. **The staff workspace bootstrap and reference data are affected by the same list-shape change.** This only applies when `/me` does not return branches and departments.

Beyond these, eight pages still render a "pending backend" empty state. For four of them the backend endpoint now exists and only client wiring is missing (profile, settings, branch edit and email invite). The other four need operational modules that have not been built (Weeks 2–4 of `docs/tasks.md`).

## Verification run

| Check                                             | Result                                                                                                                                                                                                                                                                                                                                                                |
| :------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm --filter @repo/shared build`                | Pass                                                                                                                                                                                                                                                                                                                                                                  |
| `apps/app` type-check (`tsc -b`) and `vite build` | Pass                                                                                                                                                                                                                                                                                                                                                                  |
| `pnpm --filter @repo/app lint`                    | Pass, with `exhaustive-deps` warnings on 4 client-admin list pages (missing `pagination` dependency)                                                                                                                                                                                                                                                                  |
| `pnpm --filter @repo/app test`                    | **13 failing / 408 passing.** None of the failures are in client-admin: 11 in `staff-workspace/reception/__tests__/workspace.test.tsx` (logo SVG assertion `M4 15C4 10.5`), 1 in `auth-forms.test.tsx` ("e-Mail Address" copy), 1 in `authenticated-layout.test.tsx` ("Department Tasks" copy). These look like stale assertions after the branding and copy updates. |
| `pnpm --filter @repo/api test`                    | Pass (152 tests)                                                                                                                                                                                                                                                                                                                                                      |
| `pnpm --filter @repo/api test:e2e`                | Not run: it needs the PostgreSQL test database                                                                                                                                                                                                                                                                                                                        |

The client-admin unit tests pass because they mock API responses as bare arrays, so they do not catch the contract break described below.

## Blocking findings

### 1. List pages cannot parse paginated responses

- **Client:** `fetchBranches`, `fetchDepartments`, `fetchStaff`, `fetchRoles` and `fetchAuditEvents` in `apps/app/src/features/client-admin/services/client-admin-api.ts` call `rows(response, …)`. That function (`apps/app/src/features/api/contracts.ts:29`) throws `INVALID_RESPONSE` unless the value is an array.
- **API:** `GET /branches`, `/departments`, `/staff`, `/roles`, `/items`, `/suppliers` and `/customers` return `OffsetPage<T>` = `{ data, page: { page, pageSize, totalRecords, totalPages } }`, through `apps/api/src/common/pagination/paginate.ts`. `GET /audit-events` returns `{ data, page: { limit, nextCursor } }`.
- **Effect:** The Branches, Departments, Staff, Roles, Reports and Overview pages, plus the recent-activity feed, show "The service response could not be verified." The same failure hits `apps/app/src/features/api/reference-data.ts`, which loads items, suppliers and customers for the staff workspace. It also hits the fallback path in `auth-client.ts` `choices()`.
- **Fix:** Use the existing `parseOffsetPage` (already in `contracts.ts`, but unused). Add a keyset-cursor parser for audit events. Pages currently paginate on the client after fetching everything; with a server default `pageSize` of 25, they would silently show only the first 25 records. Either pass `page`, `pageSize`, `search` and `status` to the API (preferred, see task C2), or page through all results until a real server-driven table exists.
- **Tests:** Update the client-admin fixtures and mocks to return the envelope, so this contract is covered.

### 2. "Add staff" is rejected by the API

- **Client:** `CreateStaffInput` is `{ userId, roleKey, branchIds?, departmentIds? }` and is sent as-is (`client-admin-api.ts:51`, `StaffModal.tsx`).
- **API:** `CreateStaffDto` (`apps/api/src/staff/dto/staff.dto.ts`) takes `authUserId` (deprecated) or `email`, and requires `displayName`. The global pipe uses `forbidNonWhitelisted: true` (`apps/api/src/app.config.ts:86`).
- **Effect:** Adding a staff member always returns `400 VALIDATION_FAILED`.
- **Fix:** Switch `StaffModal` to the email invitation flow: `email`, `displayName`, `roleKey`, and scopes. Spec task 6.3 and ADM-06.11 cover this.

### 3. Subscription parsing misreports status and limits

In `fetchSubscription` (`client-admin-api.ts`, around line 510):

- `SUSPENDED` (and any unknown status) is mapped to `'active'`, so a suspended tenant sees an active plan.
- `maxDepartments` is invented as `maxBranches * 4`, every module is enabled (`ALL_OPERATIONAL_MODULES`), and the defaults (`maxBranches` 1, `maxStaff` 5) are made up when a field is missing.
- The API now returns `entitlements` and `usage` on `GET /subscriptions/current`, and `/me` also returns entitlements. The client should read these with the existing `parseEntitlements`, and add a `suspended` state.

## Page-by-page status

| Page                                                            | Status                                                     | Backend available?                                                                          | What's left                                                                                                                                                                                                                                             |
| :-------------------------------------------------------------- | :--------------------------------------------------------- | :------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Session and tenant scope (`TenantContext`, `TenantSessionGate`) | Connected through `/me`                                    | Yes                                                                                         | Use `activeContext` entitlements; handle `selectorErrors`                                                                                                                                                                                               |
| Overview, structure cards                                       | Connected                                                  | Yes                                                                                         | Breaks with finding 1; use `page.totalRecords` for counts                                                                                                                                                                                               |
| Overview: sales trend and stock alerts                          | Empty state                                                | **No** (needs Week 2 ledgers and Week 4 analytics)                                          | Wait for the backend                                                                                                                                                                                                                                    |
| Business Profile                                                | Read-only subscription card; edit shows "awaiting backend" | **Yes:** `GET/PATCH /tenants/current`                                                       | Build the profile form (name, contact, address, logo URL as `https:` only, currency read-only); handle name-conflict and validation errors                                                                                                              |
| Business Settings                                               | Empty state                                                | **Yes:** `GET/PATCH /tenants/current/settings`                                              | Build the settings form with `expectedVersion` and `STALE_*` conflict handling; owner edits, manager reads; show the `customersAboveCeiling` warning                                                                                                    |
| Branches                                                        | List and create                                            | **Yes:** `PATCH /branches/:id` with contact and manager fields                              | Fix finding 1; add edit, deactivate and reactivate (never the last active branch); show `PLAN_LIMIT_REACHED`; send contact fields on create                                                                                                             |
| Departments                                                     | List, create, edit, toggle                                 | Yes                                                                                         | Fix finding 1; handle `PLAN_LIMIT_REACHED` on create and reactivate; drop the `staffCount`/`managerName` placeholders or derive them                                                                                                                    |
| Department config and duties                                    | Empty state                                                | **No**                                                                                      | Needs a duties/record-types API (not yet specified)                                                                                                                                                                                                     |
| Staff                                                           | List, access, status, remove; create broken                | **Yes:** invitations (`POST /staff` with `email`, `GET /staff/invitations`, resend, revoke) | Fix findings 1 and 2; add a pending-invitations list with resend and revoke; seat-limit messaging                                                                                                                                                       |
| Invitation acceptance (public route)                            | **Missing**                                                | **Yes:** `GET /invitations/preview`, `POST /invitations/accept`                             | New route and page: preview, sign-in or sign-up handoff, email-mismatch and expired or revoked (`410`) states (spec 7.2)                                                                                                                                |
| Roles and permissions                                           | Connected                                                  | Yes                                                                                         | Fix finding 1; check that new keys (`settings:read`, `settings:manage`, `customers:credit:manage`) appear in `permissions.ts` labels and groups; the API also exposes `POST /roles/clone` and `PUT /roles/:roleKey/permissions`, which are not used yet |
| Shift scheduling                                                | Empty state                                                | **No** (Week 3, Module 8)                                                                   | Wait for the backend                                                                                                                                                                                                                                    |
| Operations modules (7)                                          | Empty state                                                | **No** (Weeks 2–3)                                                                          | Wait for the backend; gate by `enabledModules`                                                                                                                                                                                                          |
| Reports and history                                             | Audit log connected; reconciliation and export empty       | Audit yes; reconciliation and export no                                                     | Fix finding 1 (cursor envelope); add "Load more" through `nextCursor`                                                                                                                                                                                   |
| Master data (items, suppliers, customers)                       | **No admin pages**                                         | **Yes:** `GET/PATCH /items/:id`, `/suppliers/:id`, `/customers/:id`                         | Decide whether the client admin owns master-data maintenance. If it does, add list and edit pages (price and credit-ceiling permissions, `expectedUpdatedAt` conflicts)                                                                                 |

## To-do list

### A. Fix before merge (regressions)

- [x] **A1.** Switch client list fetches to `parseOffsetPage` (branches, departments, staff, roles) and add a cursor parser for audit events (finding 1).
- [x] **A2.** Apply the same change to `features/api/reference-data.ts` (items, suppliers, customers) and to the `auth-client.ts` `choices()` fallback.
- [x] **A3.** Replace `userId` staff creation with an email invitation (`email`, `displayName`, `roleKey`, scopes) in `StaffModal` and `CreateStaffInput` (finding 2).
- [x] **A4.** Update client-admin test fixtures to the real response envelopes, and add a contract test per list endpoint.
- [x] **A5.** Fix `fetchSubscription` status mapping (`SUSPENDED`) and read the server's `entitlements` and `usage` instead of made-up limits and modules (finding 3).

### B. Wire up endpoints that now exist

- [x] **B1.** Business Profile edit form backed by `GET/PATCH /tenants/current`.
- [x] **B2.** Business Settings form backed by `GET/PATCH /tenants/current/settings`, with version-conflict handling.
- [x] **B3.** Branch edit, deactivate and reactivate through `PATCH /branches/:branchId`, including contact and manager fields.
- [x] **B4.** Pending invitations panel on Staff: list, resend and revoke, with the expired state.
- [x] **B5.** Public invitation accept page and route (spec 7.2).
- [x] **B6.** Error mapping for `PLAN_LIMIT_REACHED`, `STALE_*` and `INVITATION_UNAVAILABLE`, in plain language, with an upgrade link only for `subscription:read` holders (spec 7.1).
- [x] **B7.** Gate navigation and operations pages on `enabledModules` from `/me` entitlements, not a hard-coded list.
- [x] **B8.** Server-driven pagination, search and status filters on the five list pages; fix the `exhaustive-deps` warnings.
- [ ] **B9.** Decide on master-data admin pages (items, suppliers, customers) and build them if they are in scope.

### C. Operational views and scheduled work

- [x] **C1.** Overview stock alerts now show zero balances and recent incidents.
- [ ] **C1.** Sales trend is scheduled with owner analytics in Week 4.
- [ ] **C2.** Department duties and allowed record types (needs a spec).
- [ ] **C3.** Shift scheduling and handover (Week 3, Module 8).
- [x] **C4.** Read-only operational views for inventory, sales, orders, procurement, production, payments and credits.
- [ ] **C5.** Reconciliation summaries and CSV/PDF export.

### D. Housekeeping

- [x] **D1.** Bring `apps/app/src/features/client-admin/API_READINESS.md` up to date. Sections 2 and 3A list endpoints as missing that now exist. It also refers to `features/platform-admin/**`, which has moved to `apps/admin`.
- [x] **D2.** Tick the completed items in `.specs/tenant-admin-api-readiness/tasks.md` (none are ticked) and record the Open Questions answers (task 1.1).
- [x] **D3.** Update `docs/tasks.md` Module 2 E2E items, now covered by `apps/api/test/admin-readiness/*`, and `docs/api/endpoints.md` (spec 8.2).
- [x] **D4.** Fix the 13 failing `apps/app` tests outside client-admin (stale logo and copy assertions).
- [x] **D5.** Run `pnpm --filter @repo/api test:e2e` against the database and the remaining checks in spec 8.1 (`pnpm lint`, `pnpm format:check`, `pnpm build`).
- [ ] **D6.** Plan removal of deprecated paths in the following release: `POST /staff { authUserId }`, `activeContext.role` and the `ROLE_KEYS` alias (spec 8.3).

## Suggested order

A1–A5 in one PR, so the admin works again. Then B1–B6 (profile, settings, branches, invitations), then B7–B8. C items follow the Week 2–4 backend roadmap.
