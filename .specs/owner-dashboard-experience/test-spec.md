# TDD Test Specification: Owner Dashboard Experience

**Spec Prefix:** `ODX`
**Requirements:** [requirements.md](./requirements.md) · **Design:** [design.md](./design.md)

---

## 1. Strategy

- **Test-first:** every scenario below is written as a failing test and confirmed with the user before production code changes, then driven to 100% pass.
- **API (Vitest, `apps/api`):** controller and service specs beside the sources, matching the existing `me.controller.spec.ts` style. They cover the additive `/me` fields, logo validation, the audit DTO, the summary allowlist and tenant-scoped actor names.
- **Client pure logic (Vitest, `apps/app`):** the activity formatter, relative time, monogram, display-name fallback and splash timing hook. Timing uses `vi.useFakeTimers()`; storage and `matchMedia` are injected fakes.
- **Client components (Vitest + `renderToStaticMarkup`, as in `tenant-isolation-and-states.test.tsx`):** heading, rail, feed and splash markup. Interactive splash behaviour (Escape or click to skip, focus) is tested through the hook and its `skip()` contract, so no new DOM testing dependency is needed. If the team adds `@testing-library/react` later, ODX-UI-SPL-005 and ODX-UI-SPL-006 should be promoted to DOM tests.
- **Regression guard:** a markup scan asserts that no UUID pattern or audit action key appears in the rendered overview, topbar or sidebar.

## 2. Proposed Test Locations

```text
apps/api/src/
├── me/me.controller.spec.ts                         # extend: tenantName, tenantLogoUrl
├── tenants/tenant-branding.spec.ts                  # new: resolveTenantLogoUrl
├── audit/audit-summary-allowlist.spec.ts            # new: allowlist + toAuditEventDto
└── audit/audit.service.spec.ts                      # new: tenant-scoped actor join, limit clamp
apps/app/src/features/
├── api/auth-client.test.ts                          # extend: maps tenantName / tenantLogoUrl
└── client-admin/
    ├── overview/__tests__/activity-copy.test.ts     # new: describeActivity, formatRelativeTime
    ├── overview/__tests__/business-identity.test.ts # new: monogram, display name, role label, greeting
    ├── overview/__tests__/welcome-splash-controller.test.ts # new: splash state machine
    ├── overview/__tests__/overview-page.test.tsx    # new: heading, title, rail, feed, splash markup
    ├── __tests__/client-admin-api.test.ts           # extend: fetchAuditEvents DTO parsing
    └── __tests__/tenant-isolation-and-states.test.tsx # extend: no identifiers in shell
```

## 3. Test Suites and Scenarios

### 3.1 API: identity (`ODX-01`, `ODX-02`, `ODX-06`)

- **TEST-ODX-API-ME-001: Tenant name in active context.** Given an active OWNER membership for tenant T named "Grand Flourish Bakery", `getMe` returns `activeContext.tenantName === "Grand Flourish Bakery"`.
- **TEST-ODX-API-ME-002: Logo URL passthrough.** Given `tenants.settings = { branding: { logoUrl: "https://cdn.example.com/l.png" } }`, the response returns that URL.
- **TEST-ODX-API-ME-003: No logo.** Given `settings = {}`, `tenantLogoUrl === null`.
- **TEST-ODX-API-ME-004: Additive shape.** The existing `user`, `memberships[]` and `activeContext.{tenantId, membershipId, role, permissions}` are unchanged (snapshot of keys).
- **TEST-ODX-API-ME-005: No active context.** Given only INVITED or SUSPENDED memberships, `activeContext === null` and no tenant lookup is made.
- **TEST-ODX-API-BRAND-001: Rejects non-https.** `resolveTenantLogoUrl` returns `null` for `http:`, `javascript:`, `data:image/png;base64,…` and relative paths.
- **TEST-ODX-API-BRAND-002: Rejects malformed and oversized values.** It returns `null` for non-strings, unparseable strings and strings longer than 2,048 characters.
- **TEST-ODX-API-BRAND-003: Tolerates odd settings.** It returns `null` for `settings` values of `null`, an array, or `branding` given as a string.

### 3.2 API: audit DTO (`ODX-05`, `ODX-06`)

- **TEST-ODX-API-AUD-001: DTO shape.** Each item has exactly `{ id, action, subjectType, actorName, summary, createdAt }`; `actorAuthUserId`, `actorMembershipId`, `subjectId` and `requestId` are absent.
- **TEST-ODX-API-AUD-002: Actor name resolved.** An event whose `actor_membership_id` matches a membership in the same tenant returns that membership's `displayName`.
- **TEST-ODX-API-AUD-003: Cross-tenant name never leaks.** An event whose `actor_membership_id` points to a membership in tenant U (not T) returns `actorName: null` when listed for T.
- **TEST-ODX-API-AUD-004: Missing actor.** An event with no matching membership returns `actorName: null`.
- **TEST-ODX-API-AUD-005: Allowlisted summary.** `role:create` with `{ code, name, secret: 'x' }` returns `{ code, name }` only.
- **TEST-ODX-API-AUD-006: Billing summaries stripped.** `TENANT_SUBSCRIPTION_ACTIVATED` with amount or reference fields returns `summary: {}`.
- **TEST-ODX-API-AUD-007: Unknown action.** Any unlisted action returns `summary: {}`.
- **TEST-ODX-API-AUD-008: Non-primitive values dropped.** Nested objects, arrays, `NaN` and `Infinity` in allowed keys are dropped.
- **TEST-ODX-API-AUD-009: Limit clamp.** `limit=0` → 1, `limit=500` → 100, `limit=abc` → 50.
- **TEST-ODX-API-AUD-010: Guards unchanged.** The controller metadata still requires `audit:read` together with `SessionGuard`, `TenantScopeGuard` and `PermissionGuard`.

### 3.3 Client: session and data mapping (`ODX-01`, `ODX-05`)

- **TEST-ODX-CLI-SES-001: Session maps the name.** `auth-client` with `/me` returning `tenantName` and `tenantLogoUrl` yields a session carrying both.
- **TEST-ODX-CLI-SES-002: Older API.** With `/me` missing the new fields, the session has `tenantName: null` and `tenantLogoUrl: null`; `validateSession` passes.
- **TEST-ODX-CLI-SES-003: Invalid types rejected.** `validateSession` throws when `tenantLogoUrl` is a number.
- **TEST-ODX-CLI-API-001: Audit DTO parsing.** `fetchAuditEvents` maps the DTO into `BusinessActivityRecord` (`action`, `subjectType`, `summary`, `actorName`, `timestamp`) and drops non-primitive summary values.
- **TEST-ODX-CLI-API-002: Null actor preserved.** `actorName: null` stays `null`. It is not replaced with `'System'` or an ID.

### 3.4 Client: pure logic (`ODX-02`, `ODX-03`, `ODX-05`)

- **TEST-ODX-FMT-001: Every known action.** A table-driven test covers each action in the design copy table, both with and without an actor, and asserts the exact sentence.
- **TEST-ODX-FMT-002: Onboard uses the business name.** `tenant:onboard` with an empty summary uses `ctx.businessName`.
- **TEST-ODX-FMT-003: Missing quoted value.** `role:create` without `name` gives "{actor} created a new role".
- **TEST-ODX-FMT-004: Unknown action with a known subject.** `{ action: 'supplier:archive', subjectType: 'supplier' }` gives "{actor} made a change to a supplier".
- **TEST-ODX-FMT-005: Unknown everything.** It gives "A change was made to your business settings" when there is no actor.
- **TEST-ODX-FMT-006: Never leaks raw keys.** For a fuzz list of actions and subjects (including `role:permissions:update`, `foo_bar`, and UUIDs as summary values), the sentence contains no `:` + lowercase key token, no `_` key token, and no UUID pattern.
- **TEST-ODX-FMT-007: Category mapping.** Role actions map to `roles`, billing to `billing`, customers and suppliers to `people`, catalog to `catalog`, onboard to `business`, and unknown to `general`.
- **TEST-ODX-TIME-001: Relative labels.** With a fixed `now`: < 60 s → "Just now", 5 min → "5 minutes ago", 3 h → "3 hours ago", the previous calendar day → "Yesterday", older → "3 Dec" (and "3 Dec 2025" for a different year).
- **TEST-ODX-TIME-002: Invalid date.** An invalid ISO string gives the label "Recently" and no crash.
- **TEST-ODX-ID-001: Monogram.** "Grand Flourish Bakery" → "GF", "Cadence" → "C", "  la  maison " → "LM", "" → "?".
- **TEST-ODX-ID-002: Display name fallback.** `getBusinessDisplayName({ name: '' })` → "Your business". It never matches `/Tenant [0-9a-f]{8}/`.
- **TEST-ODX-ID-003: Role label.** `OWNER` → "Owner", `BRANCH_MANAGER` → "Branch manager".
- **TEST-ODX-ID-004: Greeting.** 08:00 → "Good morning", 13:00 → "Good afternoon", 19:00 and 03:00 → "Good evening"; with no name → "Welcome back".
- **TEST-ODX-SPL-001: Not ready yet.** With `ready: false`, the phase stays `'pending'` and no timers or storage writes happen.
- **TEST-ODX-SPL-002: Hold of 2,500 ms.** With `ready: true` and an empty storage, the phase is `'visible'`; at 2,499 ms it is still `'visible'`, and at 2,500 ms it is `'leaving'`.
- **TEST-ODX-SPL-003: Fade of 500 ms.** From `'leaving'`, the phase becomes `'done'` after 500 ms.
- **TEST-ODX-SPL-004: Marker written on leave.** The marker is absent while `'visible'`; on entering `'leaving'`, storage has `cadence:welcome-shown:<tenantId> = "1"`.
- **TEST-ODX-SPL-005: Already shown.** With the marker present, the phase goes straight to `'done'`.
- **TEST-ODX-SPL-006: Per tenant.** A marker for tenant A does not suppress the splash for tenant B.
- **TEST-ODX-SPL-007: Skip.** Calling `skip()` during `'visible'` moves to `'leaving'` immediately; calling it again is a no-op.
- **TEST-ODX-SPL-008: Reduced motion.** With `prefersReducedMotion: true`, the hold is still 2,500 ms and `'leaving'` → `'done'` happens synchronously, with no timer.
- **TEST-ODX-SPL-009: Storage failure.** If the storage `getItem`/`setItem` throws, the splash still runs once and no error propagates.
- **TEST-ODX-SPL-010: Unmount cleanup.** Unmounting mid-hold clears timers (no state update after unmount, verified with `vi.getTimerCount() === 0`).

### 3.5 Client: UI markup (`ODX-01`–`ODX-05`)

- **TEST-ODX-UI-HDR-001: Business name heading.** The overview renders `<h1>` with "Grand Flourish Bakery" and `tabindex="-1"`.
- **TEST-ODX-UI-HDR-002: No tenant ID.** The rendered overview, topbar and sidebar markup contains neither the session tenant UUID, its first 8 characters, nor the text "Tenant ID".
- **TEST-ODX-UI-HDR-003: Placeholder name.** With `tenantName: null`, the markup shows "Your business" and no `Tenant ` + hex fragment.
- **TEST-ODX-UI-HDR-005: No integration status pill.** The overview markup does not contain "Structure synced with live tenant API".
- **TEST-ODX-UI-HDR-004: Document title.** Mounting the overview sets `document.title` to "Grand Flourish Bakery · Cadence" and restores the previous value on unmount (tested through a `useDocumentTitle` hook with a fake `document`).
- **TEST-ODX-UI-LOGO-001: Logo rendered.** With a `logoUrl`, the markup has `<img alt="Grand Flourish Bakery logo" src="https://…">` with explicit width and height.
- **TEST-ODX-UI-LOGO-002: Monogram fallback.** Without a `logoUrl`, the markup has the "GF" monogram and no `<img>`.
- **TEST-ODX-UI-RAIL-001: Icon-only actions.** For an OWNER with all permissions, the rail renders 4 links, each with an `aria-label` and a `role="tooltip"` label, and no description paragraphs.
- **TEST-ODX-UI-RAIL-002: Permission filtering.** An actor with only `staff:manage` sees only "Invite staff".
- **TEST-ODX-UI-RAIL-003: Nothing permitted.** An actor with none of the manage permissions gets no rail container in the markup.
- **TEST-ODX-UI-RAIL-004: Branch action.** "Add branch" appears only when the plan supports multiple branches and the actor has `branches:manage`; otherwise "Business profile" appears (if `business:profile:edit` is held).
- **TEST-ODX-UI-RAIL-005: Old band removed.** The markup no longer contains the "Quick Actions" heading or "Frequently performed bakery workspace operations".
- **TEST-ODX-UI-FEED-001: Sentences.** With one `tenant:onboard` event and `actorName: null`, the feed shows "Grand Flourish Bakery was set up on Cadence" and contains neither `tenant:onboard`, "on tenant", nor "Actor:".
- **TEST-ODX-UI-FEED-002: Time element.** Each row has `<time dateTime="<iso>" title="<full local date>">` with the relative label.
- **TEST-ODX-UI-FEED-003: States preserved.** The loading, forbidden, error (with retry) and empty states render as before.
- **TEST-ODX-UI-SPL-001: Splash content.** The `WelcomeSplash` markup (phase `visible`) contains the `BusinessMark`, the greeting, "Welcome to Grand Flourish Bakery", and `role="status"`.
- **TEST-ODX-UI-SPL-002: Order.** The logo or monogram precedes the welcome message in document order.
- **TEST-ODX-UI-SPL-003: Fade classes.** The splash root has `transition-opacity`, `duration-500` and `motion-reduce:transition-none`; it has `opacity-0` in phase `leaving`.
- **TEST-ODX-UI-SPL-004: Dashboard inert.** While the phase is not `done`, the dashboard wrapper has `inert` and `aria-hidden="true"`; both are removed when the phase is `done`.
- **TEST-ODX-UI-SPL-005: Skip wiring.** The splash root has the click handler and an Escape key listener bound to `skip`, verified by invoking the rendered element's props or the exported handler.
- **TEST-ODX-UI-SPL-006: Focus after reveal.** On reaching `done`, the page calls `focus()` on the `<h1>` ref (tested by injecting a ref stub).
- **TEST-ODX-UI-SPL-007: No splash without a tenant.** With `activeContext` null or `authStatus !== 'ready'`, no splash markup is rendered.

### 3.6 Integration and regression (`ODX-06`)

- **TEST-ODX-INT-001: End to end in the client.** A mocked `ApiClient` with `/me` (name and logo) and audit events renders `BusinessAdminRoutes` at `/business/dashboard`, showing the business name in the heading, topbar and sidebar, the logo, the sentence rows and the rail, and no UUID anywhere in the markup.
- **TEST-ODX-INT-002: Reports page still works.** `ReportsHistoryPage` renders audit rows from the new DTO using `describeActivity`, and its actor search still matches `actorName`.
- **TEST-ODX-INT-003: Tenant isolation unchanged.** The existing `tenant-isolation-and-states.test.tsx` suite passes unchanged.
