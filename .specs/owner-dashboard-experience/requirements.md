# Requirements: Owner Dashboard Experience

**Module:** Business Overview dashboard (`/business/dashboard`): business identity, welcome splash, quick-action rail, plain-language activity feed
**Spec Prefix:** `ODX`
**Related Docs:**
- `docs/Product Requirements Document_ Shift-Based Invento....md` (personas, access boundaries)
- `docs/cadence_software_design_document.md` (API conventions, security)
- `.specs/authentication-flow/requirements.md` (`GET /api/v1/me` session hydration)

---

## Introduction

The Business Overview is the first screen a business owner sees after signing in. Today it reads like a developer console:

- The heading and breadcrumb show `Tenant c5b1e053` instead of the business name, and a `Tenant ID: <uuid>` line sits under the heading.
- Quick actions take up a full-width band of four large cards above the metrics.
- Recent activity shows raw audit keys (`tenant:onboard`, `tenant:onboard on tenant`) and a `Actor: System` line instead of a sentence a person can read.

This module turns the overview into an owner-facing dashboard. It shows the business's own name and logo, opens with a short branded welcome splash, moves quick actions into a compact icon rail on the side, and describes recent activity in plain sentences.

**Success criteria:** an owner who has never seen Cadence can open the dashboard and (a) recognise their business by name and logo, (b) understand every recent-activity row without help, and (c) see no internal identifiers anywhere on the page.

## Existing Capabilities and Boundaries

### Existing Codebase Anchors
- `apps/app/src/features/client-admin/overview/BusinessOverviewPage.tsx`: renders `business.name` as `<h1>` and `Tenant ID: {business.id}` beneath it, then `QuickActionsBar`, metric cards, sales/stock placeholders, and `RecentActivityFeed`.
- `apps/app/src/features/client-admin/context/TenantContext.tsx` (line ~156): builds `business.name` from `auth.session?.tenantName`, falling back to `` `Tenant ${tenantId.slice(0, 8)}` ``. `logoUrl` is never set.
- `apps/app/src/features/api/auth-client.ts` (`account()`): always sets `tenantName: null`, because `GET /api/v1/me` does not return the tenant name. **This is the root cause of the `Tenant c5b1e053` heading.**
- `apps/api/src/me/me.controller.ts`: returns `{ user, memberships[{id, tenantId, role, status}], activeContext{tenantId, membershipId, role, permissions} }`, with no tenant name or branding.
- `apps/api/src/database/schema/tenancy.schema.ts`: `tenants` has `name` and a `settings` jsonb column, but no logo column.
- `apps/api/src/audit/audit.controller.ts` + `audit.service.ts`: `GET /api/v1/audit-events?limit=` returns raw `audit_events` rows (`actorAuthUserId`, `actorMembershipId`, `action`, `subjectType`, `subjectId`, `requestId`, `summary`, `createdAt`). It does not return an actor display name and has no explicit response DTO.
- `apps/app/src/features/client-admin/services/client-admin-api.ts` (`fetchAuditEvents`): maps `title = action` and `description = "${action} on ${entityType} (${entityId})"`, which produces the unreadable rows. It reads `src.entityType`/`src.entityId`, but the API sends `subjectType`/`subjectId`.
- `apps/app/src/features/client-admin/overview/components/QuickActionsBar.tsx`: four large link cards, not filtered by permission.
- `apps/app/src/features/client-admin/layout/BusinessAdminSidebar.tsx` (line ~220): the sidebar footer prints `business.id` in monospace.
- Audit actions emitted today: `tenant:onboard`, `role:create`, `role:update`, `role:deactivate`, `role:permissions:update`, `role:clone`, `catalog:create`, `customers:create`, `suppliers:create`, `TENANT_SUBSCRIPTION_ACTIVATED`, `TENANT_SUBSCRIPTION_CANCELLED_PENDING`.

### In Scope
- Business name and logo in the dashboard heading, browser tab title, topbar and sidebar. No tenant UUID on any owner-facing surface of the client-admin shell.
- A welcome splash before the dashboard is revealed.
- A compact, permission-aware quick-action icon rail.
- Plain-language activity descriptions, plus the server-side data they need (actor display name and a safe, allowlisted summary).
- An additive extension of `GET /api/v1/me` with tenant display name and logo URL.

### Out of Scope
- Uploading or editing a logo (Business Profile editing remains a separate piece of work). This module only *reads* a logo URL if one is configured.
- Database migrations. The logo URL is read from the existing `tenants.settings` jsonb.
- Changes to the sales-trend or stock-alert placeholder cards, or to the metric cards' content.
- Changing the full audit log page (`/business/reports`) beyond keeping it working with the new response shape. It may adopt the same activity wording later.
- Internationalisation of activity copy. All wording is English for now, kept in one module so it can be translated later.

### Security Boundaries
- The tenant name and logo are resolved on the server from the caller's active membership. They are never taken from client input.
- The audit response becomes an explicit DTO. It does not expose `actorAuthUserId`, `actorMembershipId` or `requestId`, and it passes only allowlisted `summary` keys (no monetary amounts, payment references or provider payloads).
- Quick actions are hidden when the actor lacks the matching permission. The server still enforces every permission on the target pages.

## Glossary

- **Owner Dashboard**: the client-admin Business Overview at `/business/dashboard` (index route of `/business`).
- **Business display name**: `tenants.name` for the caller's active tenant, as returned by `GET /api/v1/me`.
- **Business logo**: an absolute `https:` image URL stored at `tenants.settings.branding.logoUrl`. When it is absent or invalid, the business has no logo.
- **Monogram**: the fallback mark shown when no logo is available: up to two initials of the business display name on the brand verdigris tile.
- **Welcome splash**: a full-viewport overlay with the logo or monogram and a welcome message, shown before the dashboard is revealed.
- **Quick-action rail**: a narrow vertical strip of icon-only buttons beside the dashboard content.
- **Activity sentence**: a human-readable description of one audit event, produced by a deterministic client-side formatter from the audit DTO.
- **Raw identifier**: any UUID, short UUID fragment, audit action key (for example `role:permissions:update`), subject type key, or request ID.

## Requirements

### Requirement 1: Business identity instead of tenant ID (ODX-01)

**User Story:** As a business owner, I want the dashboard to show my business's name instead of a system ID so that it feels like my workspace.

#### Acceptance Criteria

1. THE System SHALL render the business display name as the dashboard's page heading (`<h1>`).
2. THE System SHALL NOT render the tenant ID, a fragment of it, or any other raw identifier anywhere in the client-admin header, topbar, sidebar or overview page.
3. WHEN the dashboard route is active, THE System SHALL set the browser tab title (`document.title`) to `"<Business display name> · Cadence"`, and SHALL restore the previous title when the route unmounts.
4. WHEN `GET /api/v1/me` returns an active context, THE API SHALL include `activeContext.tenantName` (string) and `activeContext.tenantLogoUrl` (string or `null`), both resolved on the server from the caller's active membership.
5. THE client session SHALL map these values to `session.tenantName` and `session.tenantLogoUrl`, and `TenantContext` SHALL expose them as `business.name` and `business.logoUrl`.
6. IF the business display name is unavailable (missing, empty or still loading), THEN THE System SHALL show the neutral label "Your business" (or a skeleton while loading). It SHALL NOT fall back to an identifier such as `Tenant c5b1e053`.
7. THE subtitle under the heading SHALL show the signed-in person's role in plain words (for example "Owner") and SHALL NOT show the tenant ID.
8. THE overview header SHALL NOT show developer-facing integration status text (for example "Structure synced with live tenant API; operational KPIs awaiting API").

### Requirement 2: Business logo with safe fallback (ODX-02)

**User Story:** As a business owner, I want to see my logo where my business is named so that the workspace is recognisably mine.

#### Acceptance Criteria

1. WHEN `business.logoUrl` is a valid absolute `https:` URL, THE System SHALL render the logo beside the dashboard heading and in the welcome splash, with alt text `"<Business display name> logo"`.
2. THE API SHALL return `tenantLogoUrl: null` unless `tenants.settings.branding.logoUrl` is a string that parses as an absolute `https:` URL of at most 2,048 characters.
3. IF no logo URL is available, or the image fails to load, THEN THE System SHALL render the monogram instead, with no broken-image icon and no layout shift.
4. THE monogram SHALL be derived deterministically from the business display name: the first letter of each of the first two words, upper-cased, or one letter for a one-word name.

### Requirement 3: Welcome splash (ODX-03)

**User Story:** As a business owner, I want a short branded welcome when I open my dashboard so that I know I am in the right business.

#### Acceptance Criteria

1. WHEN an authenticated user with `business:overview:view` first opens the Owner Dashboard in a browser session for a given tenant, THE System SHALL show the welcome splash covering the viewport.
2. THE splash SHALL show the business logo (or monogram, per ODX-02) and, directly beneath it, a welcome message: a time-of-day greeting with the user's first name (for example "Good morning, Adeyemi") and the line "Welcome to <Business display name>".
3. THE splash SHALL remain fully visible for 2.5 seconds (2,500 ms) after it first paints.
4. WHEN the 2.5-second hold ends, THE System SHALL fade the splash's logo, message and backdrop out together over 500 ms, revealing the dashboard already rendered underneath. The dashboard SHALL NOT pop in after the fade.
5. THE dashboard SHALL render and begin loading its data behind the splash. The splash SHALL NOT delay data requests.
6. WHILE the splash is visible, THE System SHALL make the dashboard underneath inert (not focusable and hidden from assistive technology), and SHALL announce the welcome message through a polite live region.
7. WHEN the splash finishes, THE System SHALL move focus to the dashboard's `<h1>` (made focusable with `tabIndex={-1}`).
8. WHEN the user presses `Escape` or clicks or taps the splash, THE System SHALL skip straight to the fade-out.
9. WHILE the user prefers reduced motion (`prefers-reduced-motion: reduce`), THE System SHALL keep the 2.5-second hold but replace the fade with an immediate swap.
10. WHEN the user returns to the Overview later in the same browser session (in-app navigation or reload) after the splash has started fading, THE System SHALL NOT show the splash again. The "shown" marker SHALL be stored in `sessionStorage`, keyed by tenant ID, and SHALL contain no other data.
11. IF `sessionStorage` is unavailable, THEN THE System SHALL show the splash once per page load and SHALL NOT throw.
12. IF the session is still resolving when the dashboard mounts, THEN THE System SHALL wait until the business display name is known before starting the splash, so the splash never shows a placeholder name.

### Requirement 4: Compact quick-action rail (ODX-04)

**User Story:** As a business owner, I want quick actions as small icons on the side so that they are available without pushing my business overview down the page.

#### Acceptance Criteria

1. THE System SHALL replace the full-width Quick Actions card band with a quick-action rail of icon-only buttons (about 40 × 40 px each) positioned beside the main dashboard content.
2. WHILE the viewport is `lg` (≥ 1024 px) or wider, THE rail SHALL be a vertical strip on the right-hand side of the dashboard content that stays visible (`sticky`) while the page scrolls.
3. WHILE the viewport is narrower than `lg`, THE rail SHALL appear as a single horizontal row of the same icon buttons at the right of the dashboard heading, wrapping without horizontal page overflow.
4. EACH action SHALL have an accessible name (`aria-label`) equal to its label (for example "Add department") and a visible tooltip on hover and keyboard focus that shows the label.
5. THE System SHALL show an action only when the actor holds its permission: Add department → `departments:manage`; Invite staff → `staff:manage`; Schedule shift → `shifts:manage`; Add branch → `branches:manage` (only when the plan supports multiple branches); Business profile → `business:profile:edit`.
6. IF the actor holds none of these permissions, THEN THE System SHALL not render the rail at all (no empty container).
7. THE rail SHALL be reachable and operable by keyboard in visual order, with a visible focus ring using the existing verdigris focus style.

### Requirement 5: Plain-language recent activity (ODX-05)

**User Story:** As a business owner, I want recent activity written in plain sentences so that anyone on my team can understand what happened.

#### Acceptance Criteria

1. THE System SHALL describe each recent-activity row with an activity sentence naming who did what (for example "Adeyemi Adejumo created the role “Shift Supervisor”" or "Grand Flourish Bakery was set up on Cadence").
2. THE System SHALL NOT render audit action keys, subject type keys, subject IDs, request IDs, or UUIDs in the recent-activity feed.
3. EACH row SHALL show a relative time ("Just now", "5 minutes ago", "Yesterday", "3 Dec") with the full local date and time available in a `<time dateTime>` element and its `title`.
4. THE activity formatter SHALL be a pure, deterministic function from the activity record (plus the business name and the current time) to `{ sentence, icon category }`, covering every action listed in "Existing Codebase Anchors".
5. IF an event's action is not recognised, THEN THE formatter SHALL produce a generic readable sentence built from a humanised subject (for example "Adeyemi Adejumo updated a supplier"), or "A change was made to your business settings" when the subject is also unknown. It SHALL NEVER show the raw key.
6. IF the actor's name is unavailable (for example system or provider-triggered events), THEN THE sentence SHALL use passive voice ("Your subscription was activated") rather than "System" or an ID.
7. THE API SHALL return, for each audit event, an explicit DTO `{ id, action, subjectType, actorName, summary, createdAt }`, where `actorName` is the actor membership's `displayName` within the same tenant (or `null`) and `summary` contains only the allowlisted keys for that action.
8. THE API SHALL resolve `actorName` with a tenant-scoped lookup (`tenant_memberships.tenant_id = actor.tenantId`), so names from another tenant can never be returned.
9. THE "View Full Log" link and the existing loading, empty, forbidden and error states of the feed SHALL keep their current behaviour.

### Requirement 6: Non-regression and access boundaries (ODX-06)

**User Story:** As a platform maintainer, I want these UX changes to preserve tenant isolation and role boundaries so that nicer presentation never leaks data.

#### Acceptance Criteria

1. THE `/me` extension SHALL be additive. Existing fields and their meanings SHALL be unchanged, and older clients that ignore the new fields SHALL keep working.
2. THE audit endpoint SHALL keep requiring `audit:read` and tenant scope, and SHALL reject cross-tenant requests exactly as it does today.
3. IF `/me` returns no active context, THEN THE System SHALL behave as today (no-tenant onboarding flow) and SHALL NOT show the splash.
4. THE `/business/reports` page SHALL keep listing audit events after the response DTO change.
