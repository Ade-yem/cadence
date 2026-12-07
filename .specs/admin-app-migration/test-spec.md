# TDD Test Specification

## Module: Platform Admin App Migration (`apps/app` → `apps/admin`)

### Cadence Multi-Tenant Operations & Administration Platform

---

## 1. Strategy

Follow strict test-first discipline for all migration boundaries: before moving or refactoring routing, session gates, shared UI components, and feature modules, confirm baseline and new boundary tests with the user, ensure tests fail when gates or routes are missing, and verify 100% pass rate across `apps/admin`, `apps/app`, and `@repo/shared` before completing the migration.

## 2. Proposed Test Locations

```text
apps/admin/src/
├── __tests__/
│   └── app-routing.test.tsx                   # /login, /admin/*, 404, AdminSessionGate
├── components/
│   ├── error/__tests__/ErrorBoundary.test.tsx
│   ├── loading/__tests__/RouteSkeleton.test.tsx
│   ├── loading/__tests__/Skeleton.test.tsx
│   └── shared/__tests__/
│       ├── Button.test.tsx
│       ├── EmptyState.test.tsx
│       ├── ErrorState.test.tsx
│       └── Pagination.test.tsx
├── features/
│   └── platform-admin/__tests__/
│       ├── AdminDashboard.test.tsx
│       ├── admin.test.tsx
│       ├── audit-and-activity.test.tsx
│       ├── businesses-management.test.tsx
│       ├── client-admins.test.tsx
│       ├── platform-permissions.test.tsx
│       ├── platform-settings.test.tsx
│       ├── subscription-plans.test.tsx
│       └── subscriptions.test.tsx
├── hooks/__tests__/
│   ├── useAsyncAction.test.ts
│   ├── usePagination.test.ts
│   └── useSearchFilter.test.ts
└── pages/__tests__/NotFound.test.tsx

apps/app/src/
├── __tests__/
│   └── app-routing.test.tsx                   # Verifies /workspace/* uses WorkspaceRoute, /business/* works, & no /admin/* routes leak
└── features/client-admin/__tests__/           # Remains in apps/app
```

## 3. Test Suites and Scenarios

### 3.1 Routing & Boundary Isolation Tests
- **TEST-ADMMIG-ROUTE-001 — Admin App Top-Level Routing:** Navigating to `/login`, `/register`, `/forgot-password`, `/admin/*`, and unknown paths (`*` → `NotFound`) renders the expected portal or 404 page in `apps/admin`.
- **TEST-ADMMIG-ROUTE-002 — Staff & Client Admin App Routing (`apps/app`):** In `apps/app`, `/workspace/*` delegates to `WorkspaceRoute`, `/business/*` delegates to `BusinessAdminRoutes`, and `/admin/*` no longer resolves in `apps/app`.
- **TEST-ADMMIG-ROUTE-003 — Dev Route Gating:** `/dev/skeletons` and `/dev/error` are unreachable in production mode (`import.meta.env.DEV === false`).

### 3.2 Authentication & Session Gate Tests
- **TEST-ADMMIG-AUTH-001 — AdminSessionGate Unauthenticated Denial:** Visiting `/admin/dashboard` without an authenticated session renders an unauthorized/sign-in state instead of `DEFAULT_SUPER_ADMIN`.
- **TEST-ADMMIG-AUTH-002 — AdminSessionGate Authorized Access:** Visiting `/admin/dashboard` with a valid platform-admin actor renders `AdminDashboard` and enforces `PLATFORM_PERMISSIONS` per route.
- **TEST-ADMMIG-AUTH-003 — TenantSessionGate Enforcement:** Visiting `/business/dashboard` without an active tenant session renders `TenantSessionGate` error/sign-in states and never falls back to mock tenants.

### 3.3 Client Admin API & Domain Tests (Migrated)
- **TEST-ADMMIG-CA-001 — Client Admin API Contracts & Tenant Isolation:** `client-admin-api.test.ts`, `permissions.test.ts`, and `tenant-isolation-and-states.test.tsx` verify `/api/v1/*` schema validation, `x-tenant-id` scoping, and `EmptyState` rendering for awaiting-API pages.
- **TEST-ADMMIG-CA-002 — Shift Conflict Detector:** `conflict-detector.test.ts` passes for overlap and assignment conflict checks.

### 3.4 Platform Admin Feature Tests (Migrated)
- **TEST-ADMMIG-PA-001 — Platform Admin Modules & Permissions:** All 9 migrated `platform-admin/__tests__/*.test.tsx` suites pass using explicit test actor fixtures (without relying on a production `DEFAULT_SUPER_ADMIN` default).

### 3.5 Shared UI & Build Verification
- **TEST-ADMMIG-UI-001 — Shared Components & Hooks:** `Button`, `EmptyState`, `ErrorState`, `Pagination`, `Skeleton`, `RouteSkeleton`, `ErrorBoundary`, `NotFound`, `useAsyncAction`, `usePagination`, and `useSearchFilter` unit tests pass inside `apps/admin` (or `@repo/ui`).
- **TEST-ADMMIG-BUILD-001 — Workspace Build & Lint Gate:** `pnpm --filter admin build`, `pnpm --filter @repo/app build`, `pnpm --filter @repo/shared build`, `pnpm --filter admin lint`, and `pnpm --filter @repo/app lint` all exit `0`.
