# Design: Owner Dashboard Experience

**Spec Prefix:** `ODX`
**Requirements:** [requirements.md](./requirements.md)

---

## Overview

This is mostly a client change to the `apps/app` client-admin overview, backed by two small additive API changes:

1. **Identity**: `GET /api/v1/me` gains `activeContext.tenantName` and `activeContext.tenantLogoUrl`. The client stops inventing `Tenant xxxx` names, and every identifier is removed from the owner-facing shell.
2. **Activity**: `GET /api/v1/audit-events` returns an explicit, safe DTO with a tenant-scoped `actorName` and an allowlisted `summary`. A pure client formatter turns each event into a sentence.
3. **Presentation**: a `WelcomeSplash` overlay, a `QuickActionRail` replacing `QuickActionsBar`, a `BusinessMark` (logo or monogram) component, and a reworked heading.

There are no database migrations, no new dependencies, and no new shared-package contracts. The `/me` and audit shapes are parsed in `apps/app` as they are today; `packages/shared` is not touched.

## Current Architecture and Evidence

| Concern | Existing implementation | Design implication |
|---|---|---|
| Tenant name source | `auth-client.ts` `account()` sets `tenantName: null`; `/me` has no name | Add `tenantName` to `/me.activeContext` (server lookup on `tenants`) and map it in `parseIdentity` / `account()` |
| Name fallback | `TenantContext.tsx` falls back to `` `Tenant ${id.slice(0,8)}` `` | Replace with `''` plus a `businessNameStatus`; the UI renders "Your business" or a skeleton |
| Logo | `ClientBusinessProfile.logoUrl?` exists but is never set; `tenants` has no logo column | Read `tenants.settings.branding.logoUrl` on the server, validate it as `https:`, return it or `null` |
| Heading | `BusinessOverviewPage.tsx` prints `Tenant ID: {business.id}` | Remove the line; the subtitle shows the role label only |
| Sidebar footer | `BusinessAdminSidebar.tsx` prints `business.id` in mono | Show the business name and plan only |
| Topbar | `BusinessAdminTopbar.tsx` shows `business.name` (currently `Tenant c5b1e053`) | Fixed by the identity change; no structural change |
| Quick actions | `QuickActionsBar.tsx`: 4 large cards, unfiltered by permission | New `QuickActionRail` with icon buttons, filtered by `hasClientPermission` |
| Audit response | `AuditService.list` returns raw rows (`actorAuthUserId`, `requestId`, …) | Map to `AuditEventDto`, join `tenant_memberships` (tenant-scoped) for `actorName`, allowlist `summary` |
| Audit client mapping | `fetchAuditEvents` reads the non-existent `entityType`/`entityId`; `title = action` | Parse the new DTO into `BusinessActivityRecord` with `action`, `subjectType`, `summary`, `actorName \| null`; sentences come from the formatter |
| Motion conventions | Tailwind `animate-fade-in`, `motion-reduce:animate-none` used in `RouteSkeleton` | The splash uses a CSS opacity transition with `motion-reduce:transition-none` |
| Tests | Vitest; client tests use `renderToStaticMarkup` (`tenant-isolation-and-states.test.tsx`); API specs beside sources | Pure logic (formatter, monogram, splash timing state) gets unit tests; components get static-markup tests; the API gets controller/service specs |

## Architecture

```text
 Browser (apps/app)                                         API (apps/api)
 ─────────────────────────────────────────────              ─────────────────────────────────────
 AuthProvider ── auth-client.getSession() ───────────────►  GET /api/v1/me  (SessionGuard)
   session.tenantName / tenantLogoUrl  ◄──────────────────    + tenants.name, settings.branding.logoUrl
        │                                                     (lookup by activeContext.tenantId)
        ▼
 TenantContext ── business { name, logoUrl }
        │       └─ fetchAuditEvents ─────────────────────►  GET /api/v1/audit-events
        │            BusinessActivityRecord[] ◄───────────    (Session+TenantScope+Permission audit:read)
        ▼                                                     AuditService.listForDashboard(tenantId, limit)
 BusinessOverviewPage                                           audit_events LEFT JOIN tenant_memberships
   ├─ WelcomeSplash (overlay, sessionStorage marker)              ON id = actor_membership_id
   │    └─ BusinessMark (logo | monogram)                         AND tenant_id = :tenantId
   ├─ DashboardHeader  (h1 = business name, BusinessMark)       → AuditEventDto (allowlisted summary)
   ├─ QuickActionRail  (permission-filtered icon links)
   ├─ MetricCards / SalesTrendCard / StockAlertsCard (unchanged)
   └─ RecentActivityFeed
        └─ describeActivity(record, ctx) → { sentence, category }
           formatRelativeTime(iso, now)
```

### Welcome splash lifecycle

```text
 mount ─► auth/session ready? ── no ──► wait (render nothing extra; dashboard skeleton visible)
                │ yes
                ▼
        sessionStorage["cadence:welcome-shown:<tenantId>"] === "1" ? ── yes ──► phase = 'done'
                │ no
                ▼
        phase = 'visible'  (dashboard rendered beneath, wrapper `inert`, aria-hidden)
                │  after 2500 ms   OR  Escape / click  (skip)
                ▼
        phase = 'leaving'  (write marker; opacity 1 → 0 over 500 ms; reduced motion: immediate)
                │  transitionend OR 500 ms safety timeout
                ▼
        phase = 'done'  → remove overlay, remove `inert`, focus <h1>
```

- The timing logic is a framework-free controller, `createWelcomeSplashController` (`overview/welcome-splash-controller.ts`), with injected storage and reduced-motion settings. A thin hook, `useWelcomeSplash({ tenantId, enabled })`, binds it to React and returns `{ phase, skip, finishFade }`. Storage access is wrapped in `try/catch` (ODX-03.11).
- The splash is hosted in `BusinessAdminLayout`, not the overview page. That way the whole shell (sidebar, topbar, content) is `inert` while it shows, and it is enabled only on `/business/dashboard` for actors with `business:overview:view`.
- The marker is written when the splash starts **leaving** (hold elapsed or skipped). Writing it at start would make React StrictMode's double-invoked effects suppress the first showing. As a trade-off, a reload during the 2.5 s hold shows the splash again.
- The safety timeout makes sure the overlay is removed even if `transitionend` never fires (background tab, or reduced motion where no transition runs).

### Data and Identity Contracts

**`GET /api/v1/me` (additive)**

```ts
activeContext: {
  tenantId: string;
  membershipId: string;
  role: string;
  permissions: string[];
  tenantName: string;            // NEW: tenants.name for activeContext.tenantId
  tenantLogoUrl: string | null;  // NEW: validated https URL or null
} | null
```

- Resolved in `MeController.getMe` with one extra `select({ name, settings }) from tenants where id = primaryMembership.tenantId`.
- Logo validation: a helper `resolveTenantLogoUrl(settings: unknown): string | null` in `apps/api/src/tenants/tenant-branding.ts`. It returns the value only if `settings.branding.logoUrl` is a string of 2,048 characters or fewer, `new URL()` parses it, and `protocol === 'https:'`; otherwise it returns `null`.

**Client session (`apps/app/src/features/integration/auth.ts`)**

```ts
interface StaffSession { /* … */ tenantName: string | null; tenantLogoUrl?: string | null; }
```

- `tenantLogoUrl` is optional on the session, so existing session fixtures and older sessions stay valid. `validateSession` accepts it as absent, `null`, or a string.
- `parseIdentity` reads the new fields defensively. If they are missing (older API), it yields `null`, never an identifier.
- `TenantContext` sets `business.name = session.tenantName ?? ''` and `business.logoUrl = session.tenantLogoUrl ?? undefined`. A display helper `getBusinessDisplayName(business)` returns `'Your business'` for an empty name. It is used by the heading, topbar, sidebar and splash.

**`GET /api/v1/audit-events` response DTO**

```ts
interface AuditEventDto {
  id: string;
  action: string;          // kept for the formatter; never rendered raw
  subjectType: string;     // kept for the formatter; never rendered raw
  actorName: string | null;
  summary: Record<string, string | number>;  // allowlisted keys only
  createdAt: string;       // ISO-8601
}
```

Summary allowlist (`apps/api/src/audit/audit-summary-allowlist.ts`):

| Action | Allowed summary keys |
|---|---|
| `tenant:onboard` | `tenantName` |
| `role:create` | `name`, `code` |
| `role:update`, `role:deactivate` | `roleCode` |
| `role:permissions:update` | `roleKey`, `permissionCount` |
| `role:clone` | `newRoleName` |
| `catalog:create` | `name`, `sku` |
| `customers:create` | `displayName` |
| `suppliers:create` | `name` |
| `TENANT_SUBSCRIPTION_ACTIVATED`, `TENANT_SUBSCRIPTION_CANCELLED_PENDING` | *(none: no amounts, references or reasons)* |
| any other action | *(none)* |

Values that are not primitive strings or finite numbers are dropped. The table is the single place to update when new audit actions are added.

**Client activity record (`types.ts`)**

```ts
interface BusinessActivityRecord {
  id: string;
  businessId: string;
  action: string;
  subjectType: string;
  summary: Record<string, string | number>;
  actorName: string | null;
  timestamp: string; // ISO
  // `type`, `title`, `description`, `actorId`, `departmentName` are removed; ReportsHistoryPage uses describeActivity,
  // and its filter now groups by activity category (business, roles, products, customers & suppliers, billing, other)
}
```

### API and Service Boundaries

- `MeController.getMe`: still protected by `SessionGuard` only. The tenant lookup uses `primaryMembership.tenantId`, which comes from the server-side membership query, so no client-supplied ID is involved.
- `AuditController.list`: guards unchanged (`SessionGuard`, `TenantScopeGuard`, `PermissionGuard` + `audit:read`). `limit` is clamped to `1..100` (`NaN` → 50). It calls `AuditService.list(actor.tenantId, limit)`, which now:
  - `select … from audit_events left join tenant_memberships on tenant_memberships.id = audit_events.actor_membership_id and tenant_memberships.tenant_id = audit_events.tenant_id where audit_events.tenant_id = :tenantId order by created_at desc limit :limit`
  - maps each row through `toAuditEventDto(row)`, which applies the allowlist. Drizzle rows never leave the service unmapped.
- Field-level safety: `actorAuthUserId`, `actorMembershipId`, `subjectId` and `requestId` are not part of the DTO.

### Activity formatter (client)

`apps/app/src/features/client-admin/overview/activity-copy.ts`

```ts
export type ActivityCategory = 'business' | 'roles' | 'catalog' | 'people' | 'billing' | 'general';
export function describeActivity(
  record: BusinessActivityRecord,
  ctx: { businessName: string }
): { sentence: string; category: ActivityCategory };
export function formatRelativeTime(iso: string, now: Date): { label: string; full: string };
```

Copy table (`actor` = `record.actorName`; the "no actor" form is used when it is `null`):

| Action | With actor | Without actor |
|---|---|---|
| `tenant:onboard` | "{actor} set up {tenantName ∥ businessName} on Cadence" | "{tenantName ∥ businessName} was set up on Cadence" |
| `role:create` | "{actor} created the role “{name}”" | "The role “{name}” was created" |
| `role:update` | "{actor} updated the role “{roleCode}”" | "The role “{roleCode}” was updated" |
| `role:deactivate` | "{actor} deactivated the role “{roleCode}”" | "The role “{roleCode}” was deactivated" |
| `role:permissions:update` | "{actor} changed what the “{roleKey}” role can access ({n} permissions)" | "Access for the “{roleKey}” role was changed" |
| `role:clone` | "{actor} created the role “{newRoleName}” from an existing role" | "The role “{newRoleName}” was created from an existing role" |
| `catalog:create` | "{actor} added “{name}” to the product catalogue" | "“{name}” was added to the product catalogue" |
| `customers:create` | "{actor} added the customer “{displayName}”" | "A new customer was added" |
| `suppliers:create` | "{actor} added the supplier “{name}”" | "A new supplier was added" |
| `TENANT_SUBSCRIPTION_ACTIVATED` | "{actor} activated your subscription" | "Your subscription was activated" |
| `TENANT_SUBSCRIPTION_CANCELLED_PENDING` | "{actor} cancelled your subscription (it ends at the close of the current period)" | "Your subscription was set to end at the close of the current period" |
| unknown, known `subjectType` | "{actor} made a change to a {humanised subject}" | "A {humanised subject} was changed" |
| unknown everything | "{actor} made a change to your business" | "A change was made to your business settings" |

- When a quoted value is missing from `summary`, use the noun form instead (for example "{actor} created a new role").
- Subject humanising uses a fixed map (`catalog_item` → "product", `tenant_subscriptions` → "subscription", `role` → "role", `customer` → "customer", `supplier` → "supplier", `tenant` → "business"). Anything else becomes "record". Raw keys are never shown.
- Role codes and keys are shown as given; they are human-chosen labels, not IDs. If a value looks like a UUID (`/^[0-9a-f]{8}-[0-9a-f]{4}-/i`), the noun form is used instead.

### UI and Interaction Design

**Layout (≥ lg)**

```text
┌──────────────────────────────────────────────────────────────┬────┐
│ [logo] Grand Flourish Bakery                     (h1)         │ ⊕  │ Add department
│        Owner · Starter plan                                   │ 👤 │ Invite staff
├──────────────────────────────────────────────────────────────┤ 📅 │ Schedule shift
│ Branches │ Departments │ Staff │ Roles   (metric cards)        │ 🏪 │ Business profile
├──────────────────────────────────────────────────────────────┤    │ (sticky rail)
│ Weekly sales trend (2/3)          │ Stock alerts (1/3)        │    │
├──────────────────────────────────────────────────────────────┤    │
│ Recent activity                                  View full log│    │
│ ⓑ Grand Flourish Bakery was set up on Cadence      2 hours ago│    │
└──────────────────────────────────────────────────────────────┴────┘
```

- Grid: `lg:grid lg:grid-cols-[minmax(0,1fr)_3.5rem] lg:gap-6`. Rail: `sticky top-20 flex flex-col gap-2 p-1.5 rounded-2xl bg-white border border-rule shadow-2xs`.
- Below `lg`, the rail renders inside the header row (`flex-row`, right-aligned, `flex-wrap`).
- Rail button: `<Link>` with `h-10 w-10 rounded-xl bg-flour border border-rule grid place-items-center hover:bg-[#EFEBDB] focus-visible:ring-2 focus-visible:ring-verdigris`, plus `aria-label`. The tooltip is a CSS-only `role="tooltip"` element linked by `aria-describedby`, shown on `:hover` and `:focus-visible` and positioned to the left on the vertical rail and below on the horizontal row. No new tooltip library.
- Heading: `BusinessMark` (40 px, `rounded-xl`) + `<h1 tabIndex={-1}>`. The subtitle uses a role label map (`OWNER` → "Owner", `MANAGER` → "Manager", otherwise title-cased) plus the plan name when known.
- The "Structure synced with live tenant API…" pill is removed (Decision 3).

**Welcome splash**

- `fixed inset-0 z-[60] grid place-items-center bg-flour` (brand cream), content centred: `BusinessMark` at 96 px, greeting (`text-sm text-oven-black/60`), then "Welcome to {name}" (`text-2xl font-extrabold text-oven-black`).
- Fade: `transition-opacity duration-500 ease-out motion-reduce:transition-none`. Opacity is `1` in `visible` and `0` in `leaving`. Logo, text and backdrop are one element, so they fade together.
- Rendered through a portal to `document.body` above the layout (topbar and sidebar included), so the whole page is revealed at once.
- `role="status" aria-live="polite"` on the message. The dashboard wrapper gets `inert` and `aria-hidden="true"` while `phase !== 'done'`.
- Greeting: 05:00–11:59 "Good morning", 12:00–16:59 "Good afternoon", otherwise "Good evening". It uses the user's local time and the first word of `actor.fullName`, and falls back to "Welcome back" when there is no name.

**BusinessMark**

- Props `{ name: string; logoUrl?: string; size: 'sm' | 'md' | 'lg' }`. It renders `<img>` with fixed `width`/`height` and `object-contain` on a white tile. `onError` switches to the monogram tile (`bg-verdigris text-white font-bold`) at the same dimensions (no layout shift). The monogram has `aria-hidden` when it sits next to visible name text, and `role="img" aria-label="{name}"` in the splash.

## Decisions (confirmed 2026-12-07)

1. **Splash frequency**: once per browser session per tenant (`sessionStorage` marker).
2. **Logo storage**: read from `tenants.settings.branding.logoUrl`; no migration. Upload is part of the Business Profile work.
3. **"Structure synced with live tenant API…" pill**: removed from the overview header (ODX-01.8).
4. **Full audit log**: `ReportsHistoryPage` uses `describeActivity`, so both views share the same wording.

## Implementation Notes (2026-12-07)

- The sidebar brand badge previously showed "{first word of name} Admin" (rendered as "TENANT ADMIN"); it now reads "Business admin".
- `apps/app/vite.config.ts` gained `test.server.deps.inline: ['react-router']`. A stray, non-pnpm copy of React at the repository root `node_modules/react` made `react-router` load a second React instance in Vitest. That caused 107 existing app tests to fail with `useRef` of null. A clean `pnpm install` is the long-term fix.
- `BusinessProfilePage` still shows the tenant ID in its read-only details. It is outside this module's surfaces (header, topbar, sidebar, overview) and is left for the Business Profile work.

