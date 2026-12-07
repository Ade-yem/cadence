# Tasks: Platform Admin App Migration (`apps/app` → `apps/admin`)

## Module Overview

Migrate all Platform Admin (`/admin/*`) pages, components, permissions, layouts, and test suites from PR #66 (`apps/app`) into the dedicated `apps/admin` application, keep Client Admin (`/business/*`) in `apps/app`, enforce session gates and monorepo package boundaries, and restore `apps/app` to a clean, compiling application.

- Requirements: [requirements.md](./requirements.md)
- Design: [design.md](./design.md)
- Test Spec: [test-spec.md](./test-spec.md)
- Repository Rules: [AGENTS.md](../../AGENTS.md), [monorepo-development SKILL.md](../../.agents/skills/monorepo-development/SKILL.md)

> Under the test-first protocol, tests must be written/migrated and confirmed before implementation changes begin. Every step must be verified passing before progressing.

## Task List

### 1. Baseline Pull & Package Hygiene

- [ ] 1.1 Pull PR #66 (`origin/platform-admin`) into the working integration branch and resolve merge conflicts without dropping `WorkspaceRoute` or `ProcurementPreviewWorkspace` decisions.
- [ ] 1.2 Revert `"jsx": "react-jsx"` in `packages/shared/tsconfig.json` and remove unnecessary `paths` overrides in `apps/app/tsconfig.app.json`.
- [ ] 1.3 Add `react-router`, `lucide-react`, `@repo/shared` (`workspace:*`), `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, and `jsdom` to `apps/admin/package.json`; add `"test": "vitest run"` script and run `pnpm install` so `pnpm-lock.yaml` is clean.
- [ ] 1.4 Configure `apps/admin/vite.config.ts` with the `/api` proxy (`CADENCE_API_ORIGIN` / `API_ORIGIN`) and Vitest test environment (`jsdom` + setup file).

### 2. Test-First Gate & Boundary Tests

- [ ] 2.1 Write `apps/admin/src/__tests__/app-routing.test.tsx` covering `/login`, `/admin/*` (`AdminSessionGate` unauthenticated denial + authorized access), dev-route gating, and `NotFound`.
- [ ] 2.2 Write/update `apps/app/src/__tests__/app-routing.test.tsx` asserting `/workspace/*` uses `WorkspaceRoute`, `/business/*` uses `BusinessAdminRoutes`, and `/admin/*` is absent from `apps/app`.
- [ ] 2.3 Present the boundary & routing test cases to the user for confirmation before moving implementation files.

### 3. Shared UI Primitives, Auth & API Transport Setup

- [ ] 3.1 Evaluate and promote shared UI primitives (`Button`, `EmptyState`, `ErrorState`, `Pagination`, `Skeleton`, `RouteSkeleton`, `ErrorBoundary`) to `@repo/ui` (updating `packages/ui/package.json` exports and running `pnpm --filter @repo/ui build`), or place admin-scoped primitives cleanly in `apps/admin/src/components/`.
- [ ] 3.2 Provision `apps/admin/src/api/` (`http.ts`, `contracts.ts`, `auth-client.ts`) and `apps/admin/src/auth/` (`AuthProvider.tsx`, `auth.ts`, `Login.tsx`, `Register.tsx`, `ForgotPassword.tsx`) using `@repo/shared` contracts and shared Tailwind tokens.
- [ ] 3.3 Migrate generic hooks (`useAsyncAction`, `usePagination`, `useSearchFilter`) and `NotFound` + their unit tests to `apps/admin/src/`, fixing `react-hooks/exhaustive-deps` warnings.

### 4. Migrate Platform Admin & Clean Up Client Admin Warnings

- [ ] 4.1 Keep `features/client-admin/**` in `apps/app` and fix `react/set-state-in-effect` and `react/only-export-components` lint warnings in `StaffModal.tsx`, `ShiftModal.tsx`, and `TenantContext.tsx`.
- [ ] 4.2 Move `features/platform-admin/**` (including `AdminRoutes.tsx`, `AdminDashboard.tsx`, all sub-modules, `permissions.ts`, `types.ts`, mock files, and all 9 `__tests__` suites) into `apps/admin/src/features/platform-admin/`.
- [ ] 4.3 Implement `AdminSessionGate` in `apps/admin/src/features/platform-admin/AdminRoutes.tsx` backed by `useAuth()` (removing the production `DEFAULT_SUPER_ADMIN` default and passing explicit test actors in unit tests).
- [ ] 4.4 Replace remaining `TallyBakery` / `tallybakery.app` references with `Cadence` across migrated files.

### 5. Wire `apps/admin` Routing & Restore `apps/app`

- [ ] 5.1 Implement `apps/admin/src/AppRoutes.tsx`, `apps/admin/src/App.tsx`, and `apps/admin/src/main.tsx` wrapping `AuthProvider`, `BrowserRouter`, `ErrorBoundary`, and lazy-loaded `/admin/*` routes (gating `/dev/*` behind `import.meta.env.DEV`).
- [ ] 5.2 Remove `features/platform-admin/**` from `apps/app`, and clean up `apps/app/src/AppRoutes.tsx` / `App.tsx` to keep `/business/*` (`BusinessAdminRoutes`) and restore `<WorkspaceRoute adapter={workspaceAdapter} api={api} />` (removing `<StaffWorkspace preview />` and `/admin/*`).
- [ ] 5.3 Update `apps/admin/vercel.json` (if deployed independently on Vercel) with SPA and `/api` rewrites matching `apps/app/vercel.json`.

### 6. End-to-End Verification & Documentation

- [ ] 6.1 Run `pnpm --filter @repo/shared build && pnpm --filter @repo/shared lint`.
- [ ] 6.2 Run `pnpm --filter admin lint`, `pnpm --filter admin test`, and `pnpm --filter admin build` — verify 0 errors and 100% test pass.
- [ ] 6.3 Run `pnpm --filter @repo/app lint`, `pnpm --filter @repo/app test -- --run`, and `pnpm --filter @repo/app build` — verify 0 errors and 100% test pass.
- [ ] 6.4 Update `apps/admin/README.md` and `apps/admin/src/features/client-admin/API_READINESS.md` paths/notes to reflect the new `apps/admin` location.

## Acceptance Gate

The migration is complete only when:
1. All Platform Admin routes run exclusively in `apps/admin` behind `AdminSessionGate` using Cadence shared styles (`@repo/ui` + Tailwind v4).
2. `apps/app` no longer contains `platform-admin` code, keeps `client-admin` (`/business/*` behind `TenantSessionGate`), and routes `/workspace/*` cleanly via `WorkspaceRoute`.
3. `admin`, `@repo/app`, `@repo/ui`, and `@repo/shared` all pass lint, unit/integration tests, and `tsc -b && vite build` with zero errors.
