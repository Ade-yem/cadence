# Design Document

## Module: Platform Admin App Migration (`apps/app` → `apps/admin`)

### Cadence Multi-Tenant Operations & Administration Platform

---

## Overview

This migration decouples Cadence's internal SaaS operator portal (`platform-admin`) introduced in PR #66 from `apps/app`, relocating it into the newly initialized `apps/admin` Vite + React 19 application. **Client Admin (`client-admin`, `/business/*`) remains in `apps/app`** alongside the staff operational PWA (`/workspace/*`), as both serve tenant organizations. The migration enforces clean monorepo boundaries (`apps/*` → `@repo/ui` + `@repo/shared`), replaces the unauthenticated `DEFAULT_SUPER_ADMIN` fallback with `AdminSessionGate`, fixes the `tsc -b` build regression in `apps/app`, and establishes a Vitest + Testing Library test suite inside `apps/admin`.

## Current Architecture and Evidence

| Concern | Existing Implementation | Design Implication |
|---|---|---|
| **Admin Target App** | `apps/admin` exists with React 19, Vite 8, Tailwind CSS v4, `@repo/ui`, `Figtree` fonts, and `src/styles/global.css`. Lacks `react-router`, `lucide-react`, `vitest`, and `/api` proxy. | Add routing, icon, API transport, and test dependencies to `apps/admin/package.json`; configure `/api` proxy in `apps/admin/vite.config.ts`. |
| **Platform Admin Feature** | `apps/app/src/features/platform-admin/**` (PR #66) implements 7 modules using `mock-*.ts` data and defaults `AdminRoutes` `actor = DEFAULT_SUPER_ADMIN` without a session gate. | Move to `apps/admin/src/features/platform-admin/**`; replace `DEFAULT_SUPER_ADMIN` runtime default with `AdminSessionGate` reading `useAuth()` (keep mock actor in `__tests__` only). |
| **Client Admin Feature** | `apps/app/src/features/client-admin/**` (PR #66) connects branches, departments, staff, roles, audit, and subscription summary to `/api/v1/*` via `ApiClient` + `TenantSessionGate` and documents gaps in `API_READINESS.md`. | **Keep in `apps/app`** (`/business/*`); preserve `TenantSessionGate` and `client-admin-api.ts` integration. |
| **Auth & HTTP Transport** | `apps/app/src/features/api/{http,auth-client,contracts}.ts` and `features/integration/{AuthProvider,auth}.ts` implement Better Auth cookie auth and runtime schema guards. | Provide an equivalent `api/` and `auth/` integration layer in `apps/admin` (or extract pure transport helpers into a shared package if justified; never import from `apps/app/src`). |
| **Shared UI Primitives** | PR #66 added `ErrorBoundary`, `Skeleton`, `RouteSkeleton`, `EmptyState`, `ErrorState`, `Pagination`, `NotFound`, and hooks under `apps/app/src/`. | Move shared UI primitives used by both apps to `packages/ui` (or keep admin-specific layout primitives in `apps/admin` and staff-needed primitives in `apps/app`). |
| **Staff App Regression in PR #66** | `apps/app/src/AppRoutes.tsx:118` renders `<StaffWorkspace preview />` (causing TS2322 build failure) and bypasses `WorkspaceRoute` for `/workspace/*`. | Restore `WorkspaceRoute` in `apps/app/src/App.tsx` / `AppRoutes.tsx`, remove `/admin/*` from `apps/app` (keeping `/business/*`), and gate dev routes under `import.meta.env.DEV`. |
| **Package / Config Hygiene** | PR #66 added `"jsx": "react-jsx"` to `packages/shared/tsconfig.json` and `tailwindcss` to `apps/app/package.json` without updating `pnpm-lock.yaml`. | Revert `packages/shared/tsconfig.json` `jsx` addition and keep `pnpm-lock.yaml` synchronized via `pnpm install`. |

## Architecture

```text
+----------------------------------+      +----------------------------------+
|            apps/app              |      |            apps/admin            |
|  (Tenant Staff & Business App)   |      |     (Platform Operator App)      |
|  - /login, /register, /forgot    |      |  - /login, /register, /forgot    |
|  - /workspace/* (WorkspaceRoute) |      |  - /admin/*  (AdminSessionGate)  |
|  - /business/* (TenantSessionGate|      |  - features/platform-admin/*     |
|  - features/staff-workspace/*    |      +----------------+-----------------+
|  - features/client-admin/*       |                       |
|  - features/sync/*               |                       |
+----------------+-----------------+                       |
                 +--------------------+--------------------+
                                      |
                         +------------v------------+
                         |        @repo/ui         |
                         |  - styles/variables.css |
                         |  - component/Logo       |
                         |  - shared UI primitives |
                         +------------+------------+
                                      |
                         +------------v------------+
                         |      @repo/shared       |
                         |  - DTOs, Enums, Errors  |
                         |  (runtime-neutral TS)   |
                         +------------+------------+
                                      |
                         HTTPS / Cookie Auth (/api/*)
                                      |
                         +------------v------------+
                         |        apps/api         |
                         |   NestJS + Better Auth  |
                         +-------------------------+
```

### Migration Sequence & Dependency Flow

1. **Pull PR #66 (`platform-admin`) cleanly** onto an integration branch (resolving conflicts with `frontend`/`main` without dropping `WorkspaceRoute`).
2. **Stabilize Shared Boundaries First:** Revert `packages/shared/tsconfig.json` `jsx` setting; export shared UI primitives (`Button`, `EmptyState`, `ErrorState`, `Pagination`, `Skeleton`, `RouteSkeleton`, `ErrorBoundary`) from `@repo/ui` if shared across both apps, or keep clean boundary-compliant copies.
3. **Provision `apps/admin` Infrastructure:** Add `react-router`, `lucide-react`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`, and `@repo/shared` to `apps/admin/package.json`; configure `vite.config.ts` `/api` proxy and `vitest` setup; copy/port `api/http.ts`, `api/contracts.ts`, `api/auth-client.ts`, `AuthProvider.tsx`, and auth pages (`Login`, `Register`, `ForgotPassword`).
4. **Migrate Platform Admin Feature:** Move `features/platform-admin/**` (plus its 9 unit/integration test suites) into `apps/admin/src/features/platform-admin/`. Keep `features/client-admin/**` in `apps/app`.
5. **Harden Routing & Auth Gates:** Wire `AdminRoutes` in `apps/admin` behind `AdminSessionGate` (no production `DEFAULT_SUPER_ADMIN` fallback); keep `BusinessAdminRoutes` in `apps/app` behind `TenantSessionGate`; gate dev-only routes with `import.meta.env.DEV`.
6. **Clean Up `apps/app`:** Delete `features/platform-admin` from `apps/app`, restore `WorkspaceRoute` in `apps/app/src/AppRoutes.tsx` / `App.tsx`, and remove `<StaffWorkspace preview />`.

### Data and Identity Contracts

- **Client Admin:** Continues using `@repo/shared` contracts and `apps/admin`'s `contracts.ts` runtime parsers (`parseBranch`, `parseDepartment`, `rows`, `record`, `text`, `optionalText`, `strings`) against `/api/v1/*` with session-scoped `x-tenant-id`.
- **Platform Admin:** Retains its typed interfaces (`types.ts`, `PLATFORM_PERMISSIONS`) and mock datasets strictly labeled as temporary prototype data until `/api/v1/admin/*` endpoints are implemented in `apps/api`.
- **Session Identity:** Both portals resolve caller identity via `AuthProvider` (`GET /api/auth/get-session` + `GET /api/v1/me`) using HTTP-only Better Auth cookies; no credentials are stored in `localStorage`.

### API and Service Boundaries

- `apps/admin` communicates with `apps/api` exclusively through same-origin `/api/*` requests (proxied in dev/preview via `apps/admin/vite.config.ts` and rewritten in production via `apps/admin/vercel.json`).
- `apps/admin` never imports files from `apps/api/src` or `apps/app/src`.
- `AdminSessionGate` denies access by default when `auth.status !== 'ready'` or when the authenticated session lacks platform-admin authorization.

### UI and Interaction Design

- **Design Tokens:** All migrated pages/components inherit `apps/admin/src/styles/global.css` (`@import "tailwindcss"`, `@import "@repo/ui/styles/variables.css"`, `@import "./fonts.css"`, and `@theme` colors `flour`, `oven-black`, `verdigris`, `verdigris-lift`, `copper`, `ledger`, `rule`, `status-*`).
- **Layout Consolidation (Recommended Follow-up inside Migration):** Reuse `AuthenticatedAppLayout` primitives or ensure `AdminLayout` and `BusinessAdminLayout` use `apps/admin`'s `@repo/ui/component/Logo` and shared CSS variables consistently across desktop and mobile drawer viewports.
- **Accessibility & States:** Preserve keyboard navigation, focus rings (`focus-visible:ring-verdigris`), `RouteSkeleton` suspense fallbacks, `ErrorBoundary`, `EmptyState`, and `ErrorState` across all migrated routes.
