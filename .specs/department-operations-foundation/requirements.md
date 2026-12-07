# Requirements: Department & Operational Foundation Solidification

**Module:** Tenancy, Access Control, Shared Contracts & Staff Workspace Routing
**Spec Prefix:** `DOF`
**Related Docs:**
- `docs/Product Requirements Document_ Shift-Based Invento....md` (§4.0)
- `docs/tallybakery_software_design_document.md` (§2.3, §5.2, Module 2 P2 boundary)

---

## 1. Existing Capabilities and Boundaries

### Existing Codebase Anchors
- `apps/api/src/database/schema/tenancy.schema.ts`: Defines `departments` as tenant- and branch-scoped records with `id`, `tenantId`, `branchId`, `name`, `code`, `type`, `description`, and `status`, plus unique constraints on `(tenantId, branchId, code)` and `(tenantId, branchId, name)`.
- `apps/api/src/tenants/tenant-template-seeder.service.ts`: Seeds 4 baseline departments (`Reception`/`RECEPTION`, `Production`/`PRODUCTION`, `Dispatch`/`DISPATCH`, `Store`/`STORE`) and 5 baseline roles (`OWNER`, `MANAGER`, `RECEPTIONIST`, `PRODUCTION_SUPERVISOR`, `DISPATCH_OFFICER`) per new tenant.
- `apps/api/src/departments/`: Provides tenant-scoped `GET /api/v1/departments`, `POST /api/v1/departments`, and `PATCH /api/v1/departments/:id`.
- `apps/api/src/auth/guards/tenant-scope.guard.ts` & `permission.guard.ts`: Enforce active tenant membership, `x-tenant-id` / `x-branch-id` / `x-department-id` header validation, and `PERMISSION_KEYS`.
- `apps/app/src/features/client-admin/departments/`: Provides `DepartmentBuilderPage` and `DepartmentModal` for creating, editing, and activating/deactivating departments.
- `apps/app/src/features/staff-workspace/` & `apps/app/src/features/api/LiveWorkspace.tsx`: Provides staff workspace shell and reference-data views.

### Out of Scope (Deferred)
- Arbitrary custom workflow/permission-builder UI or tenant-invented department types (P2 per SDD Module 2).
- Full implementation of operational ledger tables (`procurement_receipts`, `production_batches`, `stock_transfers`, `inventory_movements`, `orders`, `payments`, `shifts`, `shift_counts`), which build on top of this solidified foundation.
- Replacing single `department.type` with multi-capability flags (future evolution if pilot tenants require hybrid departments).

---

## 2. Glossary

- **Department Record:** A tenant- and branch-scoped row in `departments` identified by a stable UUID (`id`), with tenant-editable `name`, `code`, `description`, and `status`.
- **Department Type (`DepartmentType`):** A fixed operational classification (`RECEPTION`, `PRODUCTION`, `DISPATCH`, `STORE`) shared across `@repo/shared`, API, and UI that governs ledger behavior, workspace capabilities, and information isolation.
- **Department ID Routing:** Resolving staff workspaces, API scopes, and operational records by stable `department.id` rather than mutable `department.name`, `code`, or hardcoded slug strings.
- **Approved Permission Key (`PermissionKey`):** A server-enforced capability key defined in `@repo/shared` and `apps/api/src/access-control/permissions.ts` and bounded by immutable `ROLE_CEILINGS`.

---

## 3. Requirements

### Requirement 1: Fixed Operational `DepartmentType` Contract (DOF-01)
**User Story:** As a platform architect, I want `department.type` to be a strictly validated, shared contract across `@repo/shared`, `apps/api`, and `apps/app` so that tenants can freely customize department names and layouts while ledger and isolation rules remain deterministic.

**Acceptance Criteria:**
1. THE System SHALL define `DEPARTMENT_TYPES` (`RECEPTION`, `PRODUCTION`, `DISPATCH`, `STORE`) and `DepartmentType` in `packages/shared/src/index.ts`.
2. WHEN creating a department via `POST /api/v1/departments`, THE System SHALL require `type` to be one of `DEPARTMENT_TYPES` and SHALL reject unknown values with a `400` `VALIDATION_FAILED` error.
3. WHEN updating a department via `PATCH /api/v1/departments/:id`, THE System SHALL validate any provided `type` against `DEPARTMENT_TYPES` and SHALL reject unknown values with `400` `VALIDATION_FAILED`.
4. THE System SHALL NOT silently default a missing `type` to `'PRODUCTION'` or `'CUSTOM'` in `DepartmentsService.create`.

### Requirement 2: Department Type Selection in Client-Admin UI (DOF-02)
**User Story:** As a tenant owner or branch manager, I want to choose a department's operational `type` when creating or editing departments in the admin UI so that I can model multiple production lines, cold rooms, or packaging stages accurately.

**Acceptance Criteria:**
1. WHEN opening `DepartmentModal` to create a department, THE System SHALL display a required `type` selector listing all `DEPARTMENT_TYPES` with clear operational descriptions.
2. WHEN submitting `DepartmentModal`, THE System SHALL include `type` in the payload sent to `/api/v1/departments` and reflect the saved `type` in `DepartmentBuilderPage`.
3. WHILE editing an existing department in `DepartmentModal`, THE System SHALL pre-populate its current `type` and allow updating it within `DEPARTMENT_TYPES`.

### Requirement 3: ID-Based Staff Workspace Routing & Type-Driven Capabilities (DOF-03)
**User Story:** As a staff member in a branch with renamed departments or multiple departments of the same type, I want my workspace to route by my selected `department.id` and render capabilities based on `department.type` so that renames and multi-line layouts work without code changes.

**Acceptance Criteria:**
1. WHEN an authenticated staff user has an active department assignment, THE System SHALL resolve the workspace route using `departmentId` (`/workspace/:departmentId/...`) rather than hardcoded slug names.
2. WHILE rendering `LiveWorkspace` or `WorkspaceRoute`, THE System SHALL determine available operational views and navigation items from `department.type` (`STORE`, `PRODUCTION`, `DISPATCH`, `RECEPTION`) and `session.permissions`, using `department.name` strictly for display labels.
3. THE System SHALL map frontend workspace capability taxonomy (`STORE` ↔ raw materials/procurement, `PRODUCTION` ↔ production, `DISPATCH` ↔ fulfillment/disbursement, `RECEPTION` ↔ orders/payments) consistently without hardcoded department names or IDs.
4. IF a staff user navigates to `/workspace/:otherDepartmentId` outside their active `session.departmentId`, THEN THE System SHALL deny access and offer a safe link back to `/workspace/${session.departmentId}`.

### Requirement 4: Unified Operational Permission Vocabulary (DOF-04)
**User Story:** As a security engineer, I want a single, shared permission vocabulary covering both foundation and v1 operational capabilities across API and UI so that role ceilings, route guards, and UI gates never drift.

**Acceptance Criteria:**
1. THE System SHALL export `PERMISSION_KEYS` and `PermissionKey` from `packages/shared/src/index.ts`, including v1 operational permissions for procurement, production, stock transfers, orders/payments, and shifts.
2. THE System SHALL enforce `ROLE_CEILINGS` in `apps/api/src/access-control/permissions.ts` such that:
   - `PRODUCTION_SUPERVISOR` cannot be granted sales, cash, customer contact, or procurement cost permissions.
   - `RECEPTIONIST` cannot be granted production, raw-material, or dispatch fulfillment permissions.
   - `DISPATCH_OFFICER` cannot be granted monetary, cash, or procurement cost permissions.
3. THE System SHALL align `apps/app` navigation and component permission gates (`role-nav-configs.ts` and `client-admin/permissions.ts`) to use the shared `PERMISSION_KEYS` rather than divergent ad-hoc strings.

### Requirement 5: Multi-Configuration Readiness Verification (DOF-05)
**User Story:** As a product engineer, I want automated verification proving that both the default 4-department bakery and a multi-line, renamed-department branch work identically under the same code before building operational ledgers.

**Acceptance Criteria:**
1. THE System SHALL pass automated tests verifying a branch with renamed departments (e.g., *Front Counter*), two `PRODUCTION` departments (*Bread Kitchen*, *Pastry Kitchen*), and an intermediate *Packaging* department (`DISPATCH`).
2. WHEN a department is renamed or set to `INACTIVE`, THE System SHALL preserve its `id` and prevent inactive departments from being selected as active `x-department-id` scopes in `TenantScopeGuard`.
