# Requirements Document

## Module: Platform Admin App Migration (`apps/app` → `apps/admin`)

### Cadence Multi-Tenant Operations & Administration Platform

---

## Introduction

Following the merge/pull of PR #66 (`platform-admin`), administrative features for both **Platform Administration** (`platform-admin`, `/admin/*`) and **Client Business Administration** (`client-admin`, `/business/*`) currently reside inside `apps/app`, which is intended to serve exclusively as the offline-first operational staff PWA. Meanwhile, `apps/admin` has been initialized as a dedicated Vite + React 19 application configured with Tailwind CSS v4, `Figtree` typography, and `@repo/ui` design tokens.

This specification defines the requirements for migrating **Platform Admin** (`features/platform-admin/**`, `/admin/*`) and its supporting admin-only components, layouts, and tests from `apps/app` into `apps/admin`, while **keeping Client Admin (`features/client-admin/**`, `/business/*`) inside `apps/app`** alongside the operational staff PWA (`/workspace/*`), and restoring `apps/app` to a clean, compiling, auth-protected state.

## Existing Capabilities and Boundaries

- **Existing `apps/admin` Shell:** Configured with React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), `Figtree` fonts (`apps/admin/public/fonts`), `@repo/ui/styles/variables.css`, and `@repo/ui/component/Logo` (`apps/admin/src/styles/global.css`, `apps/admin/src/App.tsx`).
- **Source Admin Modules (from PR #66 in `apps/app`):**
  - `apps/app/src/features/platform-admin/**` (Dashboard, Businesses, Client Admins, Plans, Subscriptions, Audit, Settings, Permissions, Mock Data, 9 test suites).
  - **Keep in `apps/app`:** `apps/app/src/features/client-admin/**` (`/business/*` for tenant business owners/admins), `apps/app/src/features/staff-workspace/**` (`/workspace/*`), and `apps/app/src/features/sync/**`.
  - **Migrate to `apps/admin`:** `apps/app/src/features/platform-admin/**` (`/admin/*` for SaaS platform operators).
  - Shared UI primitives introduced in PR #66 (`ErrorBoundary`, `Skeleton`, `RouteSkeleton`, `EmptyState`, `ErrorState`, `Pagination`, `NotFound`, `Button`, `useAsyncAction`, `usePagination`, `useSearchFilter`, `components/layout/*`).
- **Out of Scope for This Migration:**
  - Implementing new backend NestJS endpoints for Platform Admin or awaiting-API Client Admin modules (Platform Admin remains explicitly flagged as mock/prototype pending backend endpoints; Client Admin keeps its existing live `/api/v1/*` integrations and `EmptyState` placeholders).
  - Rewriting operational staff workspace workflows (`apps/app/src/features/staff-workspace/**`, `apps/app/src/features/sync/**`).

## Glossary

- **Platform Admin:** SaaS operator portal (`/admin/*`) managing tenants/businesses, client admin accounts, subscription plans, subscriptions, platform audit logs, and platform settings.
- **Client Admin (Business Admin):** Tenant-scoped business owner/administrator portal (`/business/*`) managing branches, departments, staff, roles/permissions, shifts, and business reports.
- **Operational & Business App (`apps/app`):** The tenant-facing application hosting both the staff offline-first PWA (`/workspace/*` via `WorkspaceRoute`) and the Client Admin portal (`/business/*` via `BusinessAdminRoutes`).
- **Platform Admin App (`apps/admin`):** Dedicated deployable Vite React application hosting the SaaS operator Platform Admin portal (`/admin/*`).
- **Shared UI Package (`@repo/ui`):** Workspace package (`packages/ui`) exporting design tokens, `Logo`, and reusable React UI components shared across `apps/app`, `apps/admin`, and `apps/marketing`.
- **Shared Contracts Package (`@repo/shared`):** Runtime-neutral TypeScript DTOs, error codes, and enums (`packages/shared`).

## Requirements

### Requirement 1: Migrate Platform Admin Module to `apps/admin` (ADM-MIG-01)

**User Story:** As a platform engineer, I want all Platform Admin pages, components, permissions, layouts, and tests moved into `apps/admin` while keeping Client Admin in `apps/app`, so that `apps/admin` owns the SaaS operator portal as an independently deployable app.

#### Acceptance Criteria

1. WHEN PR #66 is pulled, THE System SHALL migrate all files under `features/platform-admin/**` from `apps/app` into `apps/admin/src/features/platform-admin/`.
2. THE System SHALL keep `features/client-admin/**` (`/business/*`) in `apps/app` and SHALL remove `features/platform-admin/**` (along with `/admin/*` routes) from `apps/app` once migrated and verified in `apps/admin`.
3. THE System SHALL configure `apps/admin` routing in `apps/admin/src/AppRoutes.tsx` to serve `/login`, `/register`, `/forgot-password`, `/admin/*`, and a fallback `NotFound` (`*`) route.
4. WHEN a user navigates to `/` in `apps/admin`, THE System SHALL redirect to `/login` (or the authenticated portal home based on verified session context).
5. THE System SHALL configure `apps/admin/vite.config.ts` with the `/api` proxy (`CADENCE_API_ORIGIN` / `API_ORIGIN`) so cookie-authenticated API calls work identically to `apps/app`.

### Requirement 2: Shared UI Primitives & Monorepo Package Boundaries (ADM-MIG-02)

**User Story:** As a frontend developer, I want shared UI primitives and design assets organized cleanly in workspace packages so that `apps/admin` and `apps/app` do not duplicate general UI components or violate deployable boundaries.

#### Acceptance Criteria

1. THE System SHALL preserve strict monorepo dependency direction: `apps/admin` and `apps/app` MAY depend on `@repo/ui` and `@repo/shared`, and SHALL NOT import from each other's `src/` directories.
2. THE System SHALL keep `packages/shared` runtime-neutral by removing `"jsx": "react-jsx"` from `packages/shared/tsconfig.json`.
3. WHEN UI primitives (`Button`, `EmptyState`, `ErrorState`, `Pagination`, `Skeleton`, `RouteSkeleton`, `ErrorBoundary`, `NotFound`) or generic hooks (`useAsyncAction`, `usePagination`, `useSearchFilter`) are needed by both `apps/app` and `apps/admin`, THE System SHALL either promote them to `@repo/ui` (with explicit package exports) or maintain clean app-local copies with zero cross-app imports.
4. THE System SHALL ensure all migrated components in `apps/admin` use the established Tailwind CSS v4 tokens (`flour`, `oven-black`, `verdigris`, `verdigris-lift`, `copper`, `ledger`, `rule`, `status-*`) and `Figtree` font without stale `TallyBakery` branding.
5. THE System SHALL update `pnpm-lock.yaml` via `pnpm install` whenever `package.json` dependencies change in `apps/admin`, `apps/app`, or `packages/ui`.

### Requirement 3: Authentication, Session Gates, and Authorization Boundaries (ADM-MIG-03)

**User Story:** As a security engineer, I want Platform Admin routes in `apps/admin` and Client Admin / Staff routes in `apps/app` enforced behind real session gates so that unauthenticated visitors cannot access protected screens.

#### Acceptance Criteria

1. WHILE a user visits `/business/*` in `apps/app`, THE System SHALL enforce `TenantSessionGate` via `useAuth()` and `TenantProvider`, resolving `tenantId`, `userId`, and permissions strictly from the server-verified `/api/v1/me` session.
2. WHILE a user visits `/admin/*` in `apps/admin`, THE System SHALL enforce an `AdminSessionGate` via `useAuth()` rather than defaulting `AdminRoutes` to `DEFAULT_SUPER_ADMIN` in production builds.
3. IF an unauthenticated or unauthorized user visits `/admin/*` in `apps/admin` or `/business/*` in `apps/app`, THEN THE System SHALL render an unauthorized/access-restricted state with a link to `/login` and SHALL NOT render mock administrative data or mutation controls.
4. WHEN `apps/app` is restored after extracting admin modules, THE System SHALL route `/workspace/*` through `WorkspaceRoute` (preserving session verification, subscription checks, department isolation, and `LiveWorkspace` integration).
5. THE System SHALL gate any development-only preview routes (`/dev/*`, `/workspace-preview/*`) behind `import.meta.env.DEV` so they are excluded from production bundles.

### Requirement 4: Restore Build, Lint, and Test Quality Gates (ADM-MIG-04)

**User Story:** As a release engineer, I want both `apps/admin` and `apps/app` to pass TypeScript compilation, linting, Vite production builds, and automated tests cleanly so CI/CD deployments succeed.

#### Acceptance Criteria

1. WHEN `pnpm --filter admin build` (`tsc -b && vite build`) runs, THE System SHALL complete with exit code `0` and zero TypeScript errors.
2. WHEN `pnpm --filter @repo/app build` (`tsc -b && vite build`) runs, THE System SHALL complete with exit code `0` (resolving the `<StaffWorkspace preview />` TS2322 error from PR #66).
3. WHEN `pnpm --filter admin test` runs, THE System SHALL execute all migrated `platform-admin` and shared component/hook tests in `apps/admin` with 100% pass rate, AND `pnpm --filter @repo/app test -- --run` SHALL pass all `client-admin`, `staff-workspace`, and shared tests in `apps/app`.
4. WHEN `pnpm --filter admin lint` and `pnpm --filter @repo/app lint` run, THE System SHALL complete with zero errors and resolve existing `react-hooks/exhaustive-deps` and `react/set-state-in-effect` warnings in migrated files.
5. WHEN `pnpm --filter @repo/shared build` and `pnpm --filter @repo/shared lint` run, THE System SHALL pass cleanly.
