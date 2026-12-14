# Client Admin API Readiness & Integration Status

Which parts of `apps/app/src/features/client-admin` use the real API, and which wait for a backend. Route details are in [`docs/api/endpoints.md`](../../../../../docs/api/endpoints.md).

Last updated: 2026-12-13.

## Connected

| Page / feature                | Endpoints                                                                              | Notes                                                                                    |
| :---------------------------- | :------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------- |
| Session and tenant scope      | `GET /me`                                                                              | Modules are gated by the `/me` entitlements                                              |
| Branches                      | `GET/POST /branches`, `PATCH /branches/:id`                                            | Create, edit, assign manager, deactivate, reactivate                                     |
| Departments                   | `GET/POST /departments`, `PATCH /departments/:id`                                      |                                                                                          |
| Staff                         | `GET /staff`, `POST /staff` (email invite), `PUT …/access`, `PATCH …/status`, `DELETE` |                                                                                          |
| Invitations                   | `GET /staff/invitations`, resend, revoke                                               | Accept page: `/invitations/accept`                                                       |
| Roles and permissions         | `GET/POST/PATCH/DELETE /roles`, `GET /permissions`                                     |                                                                                          |
| Business profile              | `GET/PATCH /tenants/current`                                                           |                                                                                          |
| Business settings             | `GET/PATCH /tenants/current/settings`                                                  | Version-checked                                                                          |
| Subscription summary          | `GET /subscriptions/current`                                                           | Limits and modules come from `entitlements` and `usage`                                  |
| Audit log and recent activity | `GET /audit-events`                                                                    | Cursor paging ("Load more"). Search and type filter cover only the events already loaded |

List pages request one server page at a time. Overview counts and form pickers read every page. Response shapes are pinned by `src/test-fixtures/api-responses.json`, which `apps/api/test/admin-readiness/client-contract.e2e-spec.ts` checks against the live API. Regenerate it with `CAPTURE_CLIENT_FIXTURES=1`.

## Waiting for a backend

| Page / feature                        | Missing                                               |
| :------------------------------------ | :---------------------------------------------------- |
| Overview sales trend and stock alerts | Analytics and inventory endpoints                     |
| Department duties and configuration   | Duties and record-types endpoints (not yet specified) |
| Shift scheduling                      | Shift endpoints (Week 3)                              |
| Operations modules                    | Admin views over the operational ledgers              |
| Reconciliation and export             | Reconciliation and export endpoints                   |

## Not built

- Admin pages for items, suppliers and customers. The `PATCH` endpoints exist; whether the client admin owns this needs a product decision.
- Staff email addresses are not returned by `GET /staff`, so the staff table cannot show them.
