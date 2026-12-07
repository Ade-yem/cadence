# Tasks: Department & Operational Foundation Solidification

## Phase 1: Baseline & Test Confirmation Gate
- [ ] Review `requirements.md`, `design.md`, and `test-spec.md` with the user.
- [ ] Write failing unit/component tests for `TEST-DOF-API-001..004`, `TEST-DOF-SEC-001..004`, and `TEST-DOF-UI-001..006`.
- [ ] **User Gate:** Present the written test suite to the user for confirmation before implementing production changes.

## Phase 2: Shared Contracts (`packages/shared`)
- [ ] Export `DEPARTMENT_TYPES` and `DepartmentType` from `packages/shared/src/index.ts`.
- [ ] Tighten `CreateDepartmentDto`, `UpdateDepartmentDto`, and `DepartmentDto` to use `DepartmentType` (making `type` required on create).
- [ ] Export unified `PERMISSION_KEYS` and `PermissionKey` (foundation + v1 operational permissions) from `packages/shared/src/index.ts`.
- [ ] Run `pnpm --filter @repo/shared build` and `pnpm --filter @repo/shared lint`.

## Phase 3: API Validation & Access Control (`apps/api`)
- [ ] Update `apps/api/src/departments/dto/department.dto.ts` to validate `type` with `@IsIn(DEPARTMENT_TYPES)` and remove `'CUSTOM'` default.
- [ ] Update `DepartmentsService.create` to require `input.type` instead of defaulting to `'PRODUCTION'`, and ensure JSDoc tags are complete.
- [ ] Update `apps/api/src/access-control/permissions.ts` to re-export/consume shared `PERMISSION_KEYS` and enforce v1 operational `ROLE_CEILINGS` and `DEFAULT_ROLE_PERMISSIONS`.
- [ ] Verify `TenantScopeGuard` rejects `INACTIVE` departments and `departments.service.spec.ts`, `department.dto.spec.ts`, `permission-ceilings.spec.ts`, and `tenant-scope.guard.spec.ts` pass 100%.

## Phase 4: Client-Admin & Staff Workspace Routing (`apps/app`)
- [ ] Add `type` selector to `DepartmentModal.tsx` and update `DepartmentModalSubmitPayload` and `TenantContext` mutations.
- [ ] Update `StaffSession` and `WorkspaceChoice` in `apps/app/src/features/integration/auth.ts` to carry `departmentId`, `departmentName`, and `departmentType`.
- [ ] Refactor `WorkspaceRoute.tsx` and `LiveWorkspace.tsx` to route by `/workspace/:departmentId`, key capabilities off `departmentType`, and display `departmentName`.
- [ ] Align `apps/app/src/components/layout/role-nav-configs.ts` and `apps/app/src/features/client-admin/permissions.ts` to shared `PERMISSION_KEYS`.
- [ ] Verify `DepartmentModal.test.tsx` and `workspace-routing.test.tsx` pass 100%.

## Phase 5: Cross-Workspace Verification
- [ ] Run `pnpm --filter @repo/shared build`
- [ ] Run `pnpm --filter @repo/api test` and `pnpm --filter @repo/api lint`
- [ ] Run `pnpm --filter @repo/app lint` and app tests
- [ ] Run `pnpm build` and `pnpm format:check`

---

## Acceptance Gate

```text
Shared Contracts Built & Linted (@repo/shared)
  │
  ▼
API DTOs, Ceilings & Guards Verified (100% Vitest pass)
  │
  ▼
App DepartmentModal + ID-Based Workspace Routing Verified
  │
  ▼
Ready to Implement Operational Ledger Modules (Inventory -> Workflows -> Shifts)
```
