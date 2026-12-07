# Test Specification: Department & Operational Foundation Solidification

## 1. Strategy

Following the project's strict TDD workflow (`.agents/rules/guide.md` §13), all unit, integration, and component tests below must be written and confirmed with the user **before** modifying implementation code.

- **API Tests (Vitest):** Validate `DEPARTMENT_TYPES` DTO validation, `DepartmentsService` rejection of missing/invalid types, `ROLE_CEILINGS` isolation invariants, and `TenantScopeGuard` rejection of inactive departments.
- **App Component & Routing Tests (Vitest / Testing Library):** Validate `DepartmentModal` `type` selection, `WorkspaceRoute` / `LiveWorkspace` routing by `departmentId`, capability rendering by `departmentType`, and alignment with shared `PERMISSION_KEYS`.

---

## 2. Proposed Test Locations

- `apps/api/src/departments/departments.service.spec.ts` (extend)
- `apps/api/src/departments/dto/department.dto.spec.ts` (new)
- `apps/api/src/access-control/permission-ceilings.spec.ts` (extend)
- `apps/api/src/auth/guards/tenant-scope.guard.spec.ts` (extend)
- `apps/app/src/features/client-admin/departments/__tests__/DepartmentModal.test.tsx` (new)
- `apps/app/src/features/staff-workspace/__tests__/workspace-routing.test.tsx` (new)

---

## 3. Numbered Test Scenarios

### API — Department Type Validation & Service
- **`TEST-DOF-API-001`:** `CreateDepartmentDto` accepts each value in `DEPARTMENT_TYPES` (`RECEPTION`, `PRODUCTION`, `DISPATCH`, `STORE`).
- **`TEST-DOF-API-002`:** `CreateDepartmentDto` rejects missing `type` or arbitrary string (e.g., `'BAKERY_CUSTOM'`) with validation failure (`400 VALIDATION_FAILED`).
- **`TEST-DOF-API-003`:** `UpdateDepartmentDto` allows omitting `type` (partial update), accepts valid `DEPARTMENT_TYPES`, and rejects invalid `type`.
- **`TEST-DOF-API-004`:** `DepartmentsService.create` allows creating multiple `PRODUCTION` departments (e.g., *Bread Kitchen*, *Pastry Kitchen*) in the same branch with distinct `name` and `code`.

### API — Role Ceilings & Tenant Scope Isolation
- **`TEST-DOF-SEC-001`:** `ROLE_CEILINGS` rejects assigning `orders:*`, `payments:*`, `items:price:read`, or `procurement:*` to `PRODUCTION_SUPERVISOR`.
- **`TEST-DOF-SEC-002`:** `ROLE_CEILINGS` rejects assigning `production:*`, `inventory:raw:read`, or `fulfillment:*` to `RECEPTIONIST`.
- **`TEST-DOF-SEC-003`:** `ROLE_CEILINGS` rejects assigning `payments:*`, `expenses:*`, `items:price:read`, or `procurement:*` to `DISPATCH_OFFICER`.
- **`TEST-DOF-SEC-004`:** `TenantScopeGuard` rejects requests whose `x-department-id` belongs to an `INACTIVE` department with `403 SCOPE_FORBIDDEN`.

### App — Department Modal & ID-Based Workspace Routing
- **`TEST-DOF-UI-001`:** `DepartmentModal` renders all 4 `DEPARTMENT_TYPES`, requires selection on create, and includes `type` in `onSave` payload.
- **`TEST-DOF-UI-002`:** `DepartmentModal` pre-populates `department.type` when editing an existing department.
- **`TEST-DOF-UI-003`:** `WorkspaceRoute` redirects `/workspace` to `/workspace/${session.departmentId}` and renders `session.departmentName` in the shell.
- **`TEST-DOF-UI-004`:** Two sessions with `departmentType: 'PRODUCTION'` and different `departmentId`/`departmentName` (*Bread Kitchen* vs. *Pastry Kitchen*) render isolated routes `/workspace/:id-1` and `/workspace/:id-2` with production capabilities.
- **`TEST-DOF-UI-005`:** Navigating to `/workspace/:otherDepartmentId` when `session.departmentId` differs renders Access Denied with a link back to `/workspace/${session.departmentId}`.
- **`TEST-DOF-UI-006`:** A renamed `RECEPTION` department (*Front Counter*) and a `Packaging` department typed as `DISPATCH` render their respective `RECEPTION` and `DISPATCH` workspace capabilities.
