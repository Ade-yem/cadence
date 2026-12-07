# Tasks: Owner Dashboard Experience

## Module Overview

Turn the client-admin Business Overview into an owner-facing dashboard. The work covers the business name and logo instead of the tenant ID, a 2.5-second welcome splash, a compact quick-action icon rail, and plain-language recent activity. It is backed by an additive `/me` extension and a safe audit DTO.

- Requirements: [requirements.md](./requirements.md)
- Design: [design.md](./design.md)
- Test Spec: [test-spec.md](./test-spec.md)
- Project Guidelines: [`AGENTS.md`](../../AGENTS.md), [`apps/api/AGENTS.md`](../../apps/api/AGENTS.md), [monorepo-development skill](../../.agents/skills/monorepo-development/SKILL.md)

> Under the test-first protocol, tests are written and confirmed with the user before implementation begins. Every task must be verified passing before the next step starts.

## Task List

### 1. Baseline and Architecture Decisions

- [x] 1.1 Confirm the open questions (see [design.md § Decisions](./design.md#decisions-confirmed-2026-12-07)).
- [x] 1.2 Record a baseline: run `pnpm --filter @repo/api test` and `pnpm --filter @repo/app test`, and note any failures that existed before this work.
- [x] 1.3 (Implementation authorised by the user on 2026-12-07.) Write the failing tests from [test-spec.md](./test-spec.md) §3.1–3.6, review the scenario list with the user, and get confirmation before writing production code.

### 2. Contracts and Data Models (`ODX-01`, `ODX-02`, `ODX-05`)

- [x] 2.1 API: add `apps/api/src/tenants/tenant-branding.ts` (`resolveTenantLogoUrl`) and make TEST-ODX-API-BRAND-001 to 003 pass.
- [x] 2.2 API: add `apps/api/src/audit/audit-summary-allowlist.ts` (`AUDIT_SUMMARY_ALLOWLIST`, `toAuditEventDto`, `AuditEventDto`) and make TEST-ODX-API-AUD-001 and 005 to 008 pass.
- [x] 2.3 Client: extend `StaffSession` with `tenantLogoUrl: string | null`, update `validateSession` and `parseIdentity` / `account()` in `auth-client.ts`, and make TEST-ODX-CLI-SES-001 to 003 pass.
- [x] 2.4 Client: reshape `BusinessActivityRecord` in `types.ts` (`action`, `subjectType`, `summary`, `actorName: string | null`) and update `fetchAuditEvents` (TEST-ODX-CLI-API-001 and 002). Fix every compile error from consumers (`RecentActivityFeed`, `ReportsHistoryPage`, fixtures).

### 3. Service Layer and Business Logic (`ODX-01`, `ODX-03`, `ODX-05`)

- [x] 3.1 API: extend `MeController.getMe` to look up `tenants.name` and `settings` for the primary membership and return `tenantName` and `tenantLogoUrl` (TEST-ODX-API-ME-001 to 005).
- [x] 3.2 API: change `AuditService.list` to left-join `tenant_memberships` on `id = actor_membership_id AND tenant_id = audit_events.tenant_id` and map rows through `toAuditEventDto` (TEST-ODX-API-AUD-002 to 004).
- [x] 3.3 Client: implement `overview/activity-copy.ts` (`describeActivity`, `formatRelativeTime`, subject humaniser) and make TEST-ODX-FMT-001 to 007 and TEST-ODX-TIME-001 to 002 pass.
- [x] 3.4 Client: implement identity helpers (`getBusinessDisplayName`, `getMonogram`, `formatRoleLabel`, `getGreeting`) and make TEST-ODX-ID-001 to 004 pass.
- [x] 3.5 Client: implement the `useWelcomeSplash` hook with injected storage, clock and reduced-motion settings, and make TEST-ODX-SPL-001 to 010 pass.
- [x] 3.6 Client: change the `TenantContext` business fallback to `''` (no `Tenant xxxx`) and wire `business.logoUrl` from the session.
- [x] 3.7 Verify a 100% pass rate for the API and client logic suites.

### 4. API and Integration Boundary (`ODX-05`, `ODX-06`)

- [x] 4.1 API: clamp `limit` in `AuditController.list` to `1..100` (default 50) and add Swagger response typing for `AuditEventDto` (TEST-ODX-API-AUD-009 and 010).
- [x] 4.2 Confirm that no guard or permission metadata changed on `/audit-events` or `/me`, and that responses contain no `actorAuthUserId`, `actorMembershipId`, `subjectId` or `requestId`.
- [x] 4.3 Run `pnpm --filter @repo/api lint`, `test` and `build`.

### 5. UI Components and User Flow (`ODX-01`–`ODX-05`)

- [x] 5.1 Write the component tests in TEST-ODX-UI-* (static markup) before building the components.
- [x] 5.2 Add `BusinessMark` (logo with an `onError` fallback to the monogram, at fixed dimensions) (TEST-ODX-UI-LOGO-001 and 002).
- [x] 5.3 Rework the `BusinessOverviewPage` header: `BusinessMark` + `<h1 tabIndex={-1}>` with the business name, a role/plan subtitle, no tenant ID, and a `useDocumentTitle` hook (TEST-ODX-UI-HDR-001 to 004).
- [x] 5.4 Remove `business.id` from the `BusinessAdminSidebar` footer and switch the topbar, sidebar and heading to `getBusinessDisplayName` (TEST-ODX-UI-HDR-002 and 003).
- [x] 5.5 Replace `QuickActionsBar` with `QuickActionRail`: icon-only links, `aria-label`, a CSS tooltip, permission filtering, a sticky vertical layout at `lg` and above, and a horizontal row in the header below `lg` (TEST-ODX-UI-RAIL-001 to 005). Delete `QuickActionsBar.tsx` once it has no remaining references.
- [x] 5.6 Update `RecentActivityFeed` to render `describeActivity` sentences, category icons and `<time>` relative labels, and remove the "Actor:" line and description fallback (TEST-ODX-UI-FEED-001 to 003).
- [x] 5.7 Update `ReportsHistoryPage` to use `describeActivity` and keep actor search working (TEST-ODX-INT-002).
- [x] 5.8 Build `WelcomeSplash`: a portal to `document.body`, the cream backdrop, `BusinessMark` with the greeting and welcome line beneath it, the `transition-opacity duration-500 motion-reduce:transition-none` fade, `role="status"`, and click/Escape to skip. Wire it into the overview with `inert`/`aria-hidden` on the dashboard wrapper and focus on the `<h1>` when done (TEST-ODX-UI-SPL-001 to 007).
- [ ] 5.9 Check by hand in the browser at 1,440 px, 1,024 px and 375 px widths: the splash holds for about 2.5 s, then fades out together with the page to reveal the dashboard; reduced motion swaps instantly; keyboard tab order and tooltips work.

### 6. End-to-End Verification and Documentation

- [x] 6.1 Make TEST-ODX-INT-001 and 003 pass. TEST-ODX-INT-002 (reports page) is covered by the formatter tests and a type check; no markup test yet.
- [x] 6.2 Run `pnpm --filter @repo/app lint`, `test` and `build`, plus `pnpm --filter @repo/api lint`, `test` and `build`, then `pnpm format:check`. Report any check that was not run.
- [x] 6.3 Update `apps/app/src/features/client-admin/API_READINESS.md`: mark the session tenant name and logo as connected, and describe the audit DTO and the activity wording source.
- [x] 6.4 Document `tenants.settings.branding.logoUrl` (https only, 2,048 characters at most) for the Business Profile and logo upload work.

## Acceptance Gate

The module is complete only when all of the following hold:

```text
Owner signs in
  └─► /me returns tenantName (+ tenantLogoUrl)            [ODX-01, ODX-02]
       └─► first dashboard visit this session
            └─► splash: logo/monogram + "Good morning, <name> / Welcome to <Business>"
                 holds 2.5 s, fades out with the page (500 ms; instant if reduced motion) [ODX-03]
                 └─► dashboard revealed, focus on <h1> = business name; tab title = "<Business> · Cadence"
                      ├─► no UUID / "Tenant xxxx" / "Tenant ID" anywhere in header, topbar, sidebar [ODX-01]
                      ├─► quick actions = small permission-filtered icons in a side rail [ODX-04]
                      └─► recent activity = plain sentences + relative time; no raw keys or IDs [ODX-05]
Revisit Overview in same session → no splash               [ODX-03.10]
Audit + /me guards and tenant isolation unchanged; all API & app tests, lint, builds green [ODX-06]
```

## Status (2026-12-07)

- API: 26 files and 111 tests pass; build OK. Lint errors remain only in files outside this module.
- App: 405 of 407 tests pass. The 2 failures (`auth-forms` FE-007 and `authenticated-layout` StaffLayout) existed before this work. Build OK; lint exits 0.
- 5.9 (manual browser check of the splash timing, reduced motion and tooltips) is still open.

