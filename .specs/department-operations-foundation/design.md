# Design: Department & Operational Foundation Solidification

## 1. Overview

This specification solidifies the boundary between **tenant-configurable department identity** (`id`, `name`, `code`, `status`) and **code-enforced operational behavior** (`type`, `PERMISSION_KEYS`, `ROLE_CEILINGS`) across `packages/shared`, `apps/api`, and `apps/app`.

Completing this foundation ensures that upcoming operational modules (procurement, production, stock transfers, orders/payments, and shift reconciliation) can key all ledger records and routes off `department.id` and `department.type` without hardcoding bakery names or building a P2 workflow engine.

---

## 2. Current Architecture and Evidence Table

| Concern | Existing Implementation | Design Implication |
|---|---|---|
| Department DB Schema | `apps/api/src/database/schema/tenancy.schema.ts` (L86–122): `departments` table with `id`, `tenantId`, `branchId`, `name`, `code`, `type`, `status`. | Schema already supports multiple departments per branch; no migration needed for `departments` columns. |
| Department DTO & Service | `apps/api/src/departments/dto/department.dto.ts` (L36–44) accepts any `string` for `type`; `departments.service.ts` (L105) defaults missing `type` to `'PRODUCTION'`. | Must constrain `type` to `DEPARTMENT_TYPES` via `@IsIn(DEPARTMENT_TYPES)` and require `type` on creation. |
| Admin Department UI | `apps/app/src/features/client-admin/departments/components/DepartmentModal.tsx` (L11–55) omits `type` from form state and submit payload. | Must add a `type` selector backed by `DEPARTMENT_TYPES` from `@repo/shared`. |
| Staff Session & Auth | `apps/app/src/features/integration/auth.ts` (L4–30) defines `Department = 'production' \| 'reception' \| 'disbursement' \| 'procurement'` and optional `departmentId`. | Must include required `departmentId` and `departmentType: DepartmentType` on `StaffSession` and `WorkspaceChoice.departments`. |
| Staff Workspace Routing | `apps/app/src/features/staff-workspace/WorkspaceRoute.tsx` (L88–115) & `apps/app/src/features/api/LiveWorkspace.tsx` (L16–86) route by `/workspace/${session.department}` slug. | Must route by `/workspace/${session.departmentId}` and switch workspace views by `session.departmentType` (`STORE`, `PRODUCTION`, `DISPATCH`, `RECEPTION`). |
| Permission Vocabulary | `apps/api/src/access-control/permissions.ts` (L1–76) defines foundation keys; `apps/app/src/components/layout/role-nav-configs.ts` uses ad-hoc `'owner:*'` / `'manager:*'` strings. | Must move `PERMISSION_KEYS` to `@repo/shared`, add v1 operational keys with `ROLE_CEILINGS`, and align `apps/app` nav/gates. |

---

## 3. Architecture Diagram

```text
+-------------------------------------------------------------------+
|                        packages/shared                            |
|  DEPARTMENT_TYPES = ['RECEPTION','PRODUCTION','DISPATCH','STORE'] |
|  PERMISSION_KEYS (foundation + v1 operational keys)               |
|  CreateDepartmentDto / UpdateDepartmentDto / DepartmentDto        |
+-------------------------+-----------------------+-----------------+
                          |                       |
                          v                       v
+-------------------------------+   +-------------------------------+
|           apps/api            |   |           apps/app            |
|                               |   |                               |
| DepartmentsController/Service |   | Client Admin:                 |
|  - @IsIn(DEPARTMENT_TYPES)    |   |  - DepartmentModal (type pick)|
|  - Tenant- & branch-scoped    |   |  - Role permissions (shared)  |
|                               |   |                               |
| TenantScopeGuard              |   | Staff Workspace:              |
|  - Validates x-department-id  |   |  - Route: /workspace/:deptId  |
|  - Rejects INACTIVE depts     |   |  - Views keyed by dept.type   |
|                               |   |  - Labels from dept.name      |
| Permissions & ROLE_CEILINGS   |   |  - Gates via PERMISSION_KEYS  |
+-------------------------------+   +-------------------------------+
```

---

## 4. Data & Identity Contracts

### 4.1 Shared Constants (`packages/shared/src/index.ts`)

```ts
export const DEPARTMENT_TYPES = [
  'RECEPTION',
  'PRODUCTION',
  'DISPATCH',
  'STORE',
] as const;

export type DepartmentType = (typeof DEPARTMENT_TYPES)[number];
```

- `CreateDepartmentDto.type` becomes required (`type: DepartmentType`).
- `UpdateDepartmentDto.type` remains optional (`type?: DepartmentType`).
- `DepartmentDto.type` is typed as `DepartmentType`.

### 4.2 Operational Permission Additions (`packages/shared` + `apps/api`)

Add v1 operational permission keys to `PERMISSION_KEYS`:
- Procurement / Store: `procurement:read`, `procurement:create`, `inventory:raw:read`
- Production: `production:read`, `production:create`
- Transfers / Dispatch: `transfer:create`, `transfer:accept`, `fulfillment:read`, `fulfillment:complete`
- Orders / Payments / Reception: `orders:read`, `orders:create`, `payments:create`, `expenses:create`
- Shifts & Reconciliation: `shifts:read`, `shifts:open`, `shifts:seal`, `reconciliation:read`

`ROLE_CEILINGS` in `apps/api/src/access-control/permissions.ts` must strictly preserve PRD role isolation:
- `PRODUCTION_SUPERVISOR`: allowed `production:*`, `transfer:create`, `inventory:raw:read`, `shifts:read`, `shifts:open`, `shifts:seal`; **blocked** from `orders:*`, `payments:*`, `items:price:read`, `customers:contact:read`, `procurement:*`.
- `RECEPTIONIST`: allowed `orders:*`, `payments:create`, `customers:*`, `items:price:read`, `shifts:read`, `shifts:open`, `shifts:seal`; **blocked** from `production:*`, `inventory:raw:read`, `fulfillment:*`, `procurement:*`.
- `DISPATCH_OFFICER`: allowed `transfer:accept`, `fulfillment:*`, `orders:read` (non-monetary queue), `shifts:read`, `shifts:open`, `shifts:seal`; **blocked** from `payments:*`, `expenses:*`, `items:price:read`, `procurement:*`.

### 4.3 Staff Session Contract (`apps/app/src/features/integration/auth.ts`)

```ts
export interface StaffSession {
  // ...existing fields
  departmentId: string;
  departmentName: string;
  departmentType: DepartmentType;
  /** @deprecated Transitional slug derived from departmentType; do not use for identity/routing. */
  department?: Department;
}
```

Workspace capability mapping from `departmentType`:
- `STORE` → Raw materials & procurement workspace
- `PRODUCTION` → Production batch & yield workspace
- `DISPATCH` → Transfer acceptance & order fulfillment workspace
- `RECEPTION` → Customer orders, payments & handover workspace

---

## 5. API & Security Boundaries

- **DTO Validation:** `CreateDepartmentDto` uses `@IsIn(DEPARTMENT_TYPES)` and `@IsNotEmpty()` on `type`. `UpdateDepartmentDto` uses `@IsIn(DEPARTMENT_TYPES)` and `@IsOptional()`.
- **Header & Scope Enforcement:** `TenantScopeGuard` continues to verify `x-tenant-id`, `x-branch-id`, and `x-department-id` against active database rows, rejecting `INACTIVE` departments with `403 SCOPE_FORBIDDEN`.
- **No Sensitive Leakage:** No internal Drizzle row types or stack traces are exposed; responses use `DepartmentDto`.

---

## 6. UI & Interaction Design

- **Department Modal (`DepartmentModal.tsx`):**
  - Accessible `<select>` or radio group for `type` with clear labels:
    - `RECEPTION` — Orders & Cash Collection
    - `PRODUCTION` — Production & Bakehouse
    - `DISPATCH` — Fulfillment & Staging
    - `STORE` — Raw Materials & Procurement
  - Full keyboard navigation, `aria-required="true"`, and inline validation error display.
- **Staff Workspace Routing (`WorkspaceRoute.tsx`, `LiveWorkspace.tsx`):**
  - Canonical route: `/workspace/:departmentId` (e.g., `/workspace/dept-uuid/records`).
  - Topbar/breadcrumb displays `session.departmentName` (e.g., *Bread Kitchen* or *Front Counter*), never a hardcoded type label.
  - Guard checks `pathname` starts with `/workspace/${session.departmentId}` and redirects `/workspace` to `/workspace/${session.departmentId}`.
