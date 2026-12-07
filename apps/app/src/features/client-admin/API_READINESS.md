# Client Admin API Readiness & Integration Status

This document tracks what has been connected to the real backend API in `apps/app/src/features/client-admin`, what runtime mock data has been cleaned up, and what remains to be cleaned up or connected.

---

## 1. Connected to Real API

All connected Client Admin calls go through [client-admin-api.ts](./services/client-admin-api.ts) using `ApiClient` (`features/api/http.ts`), `contracts.ts` runtime schema validation, and session-scoped `tenantId` (`x-tenant-id`) from `useAuth()` ([TenantContext.tsx](./context/TenantContext.tsx)).

| Module / Feature | Page / Component | Connected Endpoint(s) | Status & Notes |
| :--- | :--- | :--- | :--- |
| **Session & Tenant Scope** | [TenantContext.tsx](./context/TenantContext.tsx), [BusinessAdminRoutes.tsx](./BusinessAdminRoutes.tsx) | `GET /api/v1/me` (via `AuthProvider`) | **Connected.** Resolves `tenantId`, `tenantName`, `userId`, `role`, and `permissions` strictly from authenticated session. Removed hardcoded `TEN-001`/`TEN-003` switching and client-side permission overrides. |
| **Branches** | [BranchManagementPage.tsx](./branches/BranchManagementPage.tsx), [BranchModal.tsx](./branches/components/BranchModal.tsx) | `GET /api/v1/branches`, `POST /api/v1/branches` | **Partially Connected.** Listing and creation work against the real API. Edit/status toggle and extra fields (`address`, `contactEmail`, `contactPhone`, `managerName`) are not yet on the backend. |
| **Departments** | [DepartmentBuilderPage.tsx](./departments/DepartmentBuilderPage.tsx), [DepartmentModal.tsx](./departments/components/DepartmentModal.tsx) | `GET /api/v1/departments`, `POST /api/v1/departments`, `PATCH /api/v1/departments/:departmentId` | **Partially Connected.** Listing, creation, editing (`name`, `code`, `description`), and active/inactive status toggle are connected. `DELETE` and `staffCount`/`managerName` are not on the backend. |
| **Staff Memberships** | [StaffManagementPage.tsx](./staff/StaffManagementPage.tsx), [StaffModal.tsx](./staff/components/StaffModal.tsx) | `GET /api/v1/staff`, `POST /api/v1/staff`, `PUT /api/v1/staff/:membershipId/access`, `PATCH /api/v1/staff/:membershipId/status`, `DELETE /api/v1/staff/:membershipId` | **Connected.** Full membership lifecycle connected. Note: `POST /api/v1/staff` requires an existing `userId` UUID (no email invite endpoint yet). |
| **Roles & Permissions** | [RolesPermissionsPage.tsx](./roles/RolesPermissionsPage.tsx), [RoleModal.tsx](./roles/components/RoleModal.tsx), [permissions.ts](./permissions.ts) | `GET /api/v1/permissions`, `GET /api/v1/roles`, `POST /api/v1/roles`, `PATCH /api/v1/roles/:roleId`, `DELETE /api/v1/roles/:roleId` | **Connected.** Uses canonical backend `PERMISSION_KEYS` (`tenant:read`, `branches:read`, `staff:manage`, etc.) with `BACKEND_PERMISSION_ALIASES` compatibility. |
| **Audit Log & Recent Activity** | [ReportsHistoryPage.tsx](./reports/ReportsHistoryPage.tsx), [RecentActivityFeed.tsx](./overview/components/RecentActivityFeed.tsx), [activity-copy.ts](./overview/activity-copy.ts) | `GET /api/v1/audit-events?limit=50` | **Connected.** The API returns a safe DTO `{ id, action, subjectType, actorName, summary, createdAt }` with a tenant-scoped actor name and an allowlisted summary (`apps/api/src/audit/audit-summary-allowlist.ts`). The UI renders plain-language sentences from `describeActivity`; raw action keys and IDs are never shown. When a new audit action is added, update both the allowlist and `ACTION_COPY`. |
| **Business Identity (name & logo)** | [TenantContext.tsx](./context/TenantContext.tsx), [business-identity.ts](./business-identity.ts) | `GET /api/v1/me` → `activeContext.tenantName`, `activeContext.tenantLogoUrl` | **Connected.** The name comes from `tenants.name`. The logo is read from `tenants.settings.branding.logoUrl`, accepted only as an absolute `https:` URL of at most 2,048 characters; otherwise it is `null` and a monogram is shown. Logo upload belongs to Business Profile editing. |
| **Subscription Summary** | [BusinessProfilePage.tsx](./profile/BusinessProfilePage.tsx), [BusinessAdminSidebar.tsx](./layout/BusinessAdminSidebar.tsx), [BusinessAdminTopbar.tsx](./layout/BusinessAdminTopbar.tsx) | `GET /api/v1/subscriptions/current` | **Partially Connected.** Reads `planName`, `tier`, `status`, `maxBranches`, `maxStaff`, `currentPeriodEnd`. Handles `404` as `undefined` without fallback mocks. |
| **Overview Structure Metrics** | [BusinessOverviewPage.tsx](./overview/BusinessOverviewPage.tsx) | Derived from live `branches`, `departments`, `staff`, `roles` API responses | **Connected (Structure cards).** Removed hardcoded percentages (`+12%`, `+14.2%`) and fabricated sync banner. |

---

## 2. Cleaned Up & Awaiting Backend API (`UNSUPPORTED`)

All runtime mock arrays, hardcoded charts/alerts, and fake `setTimeout` success notices have been removed from these Client Admin pages. They currently render standardized `EmptyState` notices indicating backend API support is pending:

| Feature / Page | Mock Removed | Missing Backend Endpoint(s) |
| :--- | :--- | :--- |
| **Business Profile Editing** ([BusinessProfilePage.tsx](./profile/BusinessProfilePage.tsx)) | Fake `setTimeout` save & `URL.createObjectURL` logo mock | `GET /api/v1/tenants/current`, `PATCH /api/v1/tenants/current` |
| **Overview Sales Trend** ([SalesTrendCard.tsx](./overview/components/SalesTrendCard.tsx)) | Hardcoded `TREND_DATA` & `"Average Daily Sales: ₦731,500"` | Sales & revenue analytics endpoint |
| **Overview Stock Alerts** ([StockAlertsCard.tsx](./overview/components/StockAlertsCard.tsx)) | Hardcoded `ALERTS` (Flour, Yeast, Pouches) | Inventory stock-level & low-stock alerts endpoint |
| **Department Duties & Config** ([DepartmentConfigPage.tsx](./departments/DepartmentConfigPage.tsx)) | Hardcoded `RECORD_OPTIONS` & fake `setTimeout` save | Department duties & allowed record-types endpoints |
| **Shift Scheduling** ([ShiftSchedulingPage.tsx](./shifts/ShiftSchedulingPage.tsx)) | In-memory `MOCK_SHIFTS` CRUD | Shift roster, schedule, conflict, & handover endpoints |
| **Operational Modules** ([BusinessOperationsPage.tsx](./operations/BusinessOperationsPage.tsx)) | Hardcoded `MODULE_SPECS` fake rows & `"Real-time Active Ledger"` badge | Transactional ledger endpoints for Inventory, Sales, Orders, Procurement, Production, Payments, & Credits |
| **Reconciliation & Exports** ([ReportsHistoryPage.tsx](./reports/ReportsHistoryPage.tsx)) | Duplicate log rendering & fake `setTimeout` CSV export notice | Shift reconciliation summary & CSV/PDF export endpoints |
| **Business Settings** ([BusinessSettingsPage.tsx](./settings/BusinessSettingsPage.tsx)) | In-memory `MOCK_SETTINGS` & fake `setTimeout` save | `GET / PATCH /api/v1/tenants/current/settings` |

---

## 3. What Is Left to Clean Up & Connect

### A. Backend API Work Required (`apps/api`)
1. **Tenant Profile & Settings**: Add `GET/PATCH /api/v1/tenants/current` and `GET/PATCH /api/v1/tenants/current/settings`.
2. **Branch Updates**: Add `PATCH /api/v1/branches/:branchId` (address, contact info, manager, status).
3. **Staff Email Invitations**: Support email-based staff invitation/onboarding on `POST /api/v1/staff` (currently requires existing `userId` UUID).
4. **Server-Side Pagination**: Add `page`, `pageSize`, `totalRecords`, `totalPages` query/response contracts on list endpoints (`branches`, `departments`, `staff`, `roles`, `audit-events`).
5. **Subscription Feature Flags**: Return `enabledModules`, `maxDepartments`, and `isMultiBranchSupported` on `GET /api/v1/subscriptions/current`.
6. **Operational & Analytics Endpoints**: Implement backend endpoints for Overview KPIs, Sales Trend, Stock Alerts, Department Duties, Shift Scheduling, Operational Ledgers (7 modules), and Reports Reconciliation/Export.

### B. Remaining Frontend Work (`apps/app`)
1. **Connect Remaining Client Admin Views**: Wire the 8 awaiting-API Client Admin features listed in Section 2 once their backend endpoints are implemented.
2. **Server-Side Pagination Integration**: Update `client-admin-api.ts` and the 5 list pages (`BranchManagementPage`, `DepartmentBuilderPage`, `StaffManagementPage`, `RolesPermissionsPage`, `ReportsHistoryPage`) to pass `page`/`pageSize`/`search`/`status` to the API once backend pagination is available.
3. **Platform Admin Runtime Cleanup** *(outside this Client Admin task)*: Execute Phase 2 mock data removal and API wiring for `apps/app/src/features/platform-admin/**` per the Platform Admin Phase 1 audit.
4. **Pre-Existing Workspace Build Issues** *(outside `client-admin`)*:
   - Resolve `@repo/ui/component/Logo` and `@repo/ui/styles/variables.css` imports in `apps/app` (`tsconfig` / `vite build`).
   - Fix `<StaffWorkspace preview />` prop mismatch in [AppRoutes.tsx](../../AppRoutes.tsx).
