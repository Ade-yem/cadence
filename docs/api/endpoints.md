# Cadence Endpoints Reference

This document provides complete request and response specifications with realistic examples for every endpoint exposed by the Cadence REST API.

---

## 1. General & Health

### `GET /api/v1`

Returns the Cadence welcome page, including the logo and a link to the API documentation.

- **Authentication**: None
- **Permission**: None
- **Response**: `200 OK` with `Content-Type: text/html; charset=utf-8`

---

### `GET /health/live`

Process liveness probe for container orchestrators (Kubernetes/Podman/Docker).

- **Authentication**: None
- **Permission**: None
- **Response (200 OK)**:

```json
{
  "status": "ok",
  "uptime": 1245.32
}
```

---

### `GET /health/ready`

Database connectivity and readiness probe.

- **Authentication**: None
- **Permission**: None
- **Response (200 OK)**:

```json
{
  "status": "ready",
  "database": "connected"
}
```

- **Error Response (500 Internal Server Error)**:

```json
{
  "status": "error",
  "database": "connect ECONNREFUSED 127.0.0.1:5432"
}
```

---

## Pagination

List endpoints (`/branches`, `/departments`, `/staff`, `/staff/invitations`, `/roles`, `/items`, `/suppliers`, `/customers`) return:

```json
{ "data": [], "page": { "page": 1, "pageSize": 25, "totalRecords": 0, "totalPages": 1 } }
```

Query: `page` (≥ 1), `pageSize` (1–100, default 25), `search` (≤ 100 characters), `status`, `sort` (allow-listed per endpoint), `order` (`asc` | `desc`, default `desc`).

`/audit-events` and `/subscriptions/invoices` use a keyset cursor: `?limit=&cursor=` and `{ "data": [], "page": { "limit": 50, "nextCursor": null } }`.

---

## 2. Identity & /me

### `GET /api/v1/me`

Resolves the authenticated user identity, active tenant memberships, assigned roles, and effective permission keys.

- **Authentication**: Session Cookie (`better-auth.session_token`)
- **Headers**:
  - `Cookie: better-auth.session_token=<token>`
- **Response (200 OK)**:

```json
{
  "user": {
    "id": "usr_99f8c12a-3341-45bc-a10e-09c3140134a1",
    "email": "owner@artisansourdough.com",
    "name": "Jane Baker"
  },
  "memberships": [
    {
      "id": "mem_55a1234e-0012-45bc-b210-998877665544",
      "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
      "role": "OWNER",
      "status": "ACTIVE"
    }
  ],
  "activeContext": {
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "membershipId": "mem_55a1234e-0012-45bc-b210-998877665544",
    "role": "OWNER",
    "permissions": [
      "tenants:read",
      "tenants:manage",
      "branches:read",
      "branches:manage",
      "departments:read",
      "departments:manage",
      "staff:read",
      "staff:manage",
      "roles:read",
      "roles:manage",
      "items:read",
      "items:manage",
      "customers:read",
      "customers:manage",
      "suppliers:read",
      "suppliers:manage",
      "audit:read"
    ]
  }
}
```

- **Error Response (401 Unauthorized)**:

```json
{
  "code": "AUTH_REQUIRED",
  "message": "Authentication is required",
  "requestId": "req_01h8x9p3...",
  "details": {}
}
```

---

## 3. Tenants & Onboarding

### `POST /api/v1/tenants`

Onboards a new bakery business. Provisions primary branch, seeds baseline departments (`Reception`, `Production`, `Dispatch`, `Store`), default roles (`OWNER`, `MANAGER`, `RECEPTIONIST`, `PRODUCTION_SUPERVISOR`, `DISPATCH_OFFICER`), and creates `OWNER` membership.

- **Authentication**: Session Cookie
- **Permission**: Any authenticated user
- **Request Body**:

```json
{
  "name": "Artisan Sourdough Bakery",
  "branchName": "Downtown Flagship",
  "departmentName": "Bakehouse Floor"
}
```

- **Response (201 Created)**:

```json
{
  "tenant": {
    "id": "ten_77b3456f-1122-45bc-c321-112233445566",
    "name": "Artisan Sourdough Bakery",
    "status": "ACTIVE",
    "subscriptionTier": "STANDARD",
    "subscriptionStatus": "ACTIVE",
    "defaultCurrency": "NGN",
    "settings": {},
    "createdAt": "2026-11-12T13:00:00.000Z",
    "updatedAt": "2026-11-12T13:00:00.000Z"
  },
  "branch": {
    "id": "br_123e4567-e89b-12d3-a456-426614174000",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "name": "Downtown Flagship",
    "code": "MAIN",
    "timezone": "UTC",
    "status": "ACTIVE",
    "createdAt": "2026-11-12T13:00:00.000Z",
    "updatedAt": "2026-11-12T13:00:00.000Z"
  },
  "departments": [
    {
      "id": "dept_rec_001",
      "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
      "branchId": "br_123e4567-e89b-12d3-a456-426614174000",
      "name": "Reception",
      "code": "REC",
      "type": "RECEPTION",
      "description": "Customer order entry & cash collection",
      "status": "ACTIVE"
    },
    {
      "id": "dept_prod_002",
      "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
      "branchId": "br_123e4567-e89b-12d3-a456-426614174000",
      "name": "Production",
      "code": "PROD",
      "type": "PRODUCTION",
      "description": "Bakehouse & manufacturing floor",
      "status": "ACTIVE"
    },
    {
      "id": "dept_disp_003",
      "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
      "branchId": "br_123e4567-e89b-12d3-a456-426614174000",
      "name": "Dispatch",
      "code": "DISP",
      "type": "DISPATCH",
      "description": "Finished goods fulfillment & staging",
      "status": "ACTIVE"
    },
    {
      "id": "dept_store_004",
      "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
      "branchId": "br_123e4567-e89b-12d3-a456-426614174000",
      "name": "Store",
      "code": "STORE",
      "type": "STORE",
      "description": "Raw materials & packaging warehouse",
      "status": "ACTIVE"
    }
  ],
  "membership": {
    "id": "mem_55a1234e-0012-45bc-b210-998877665544",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "authUserId": "usr_99f8c12a-3341-45bc-a10e-09c3140134a1",
    "displayName": "Jane Baker",
    "roleKey": "OWNER",
    "status": "ACTIVE"
  }
}
```

---

## 4. Branches

### `GET /api/v1/branches`

Lists all physical branch locations in the tenant.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `branches:read`
- **Response (200 OK)**:

```json
[
  {
    "id": "br_123e4567-e89b-12d3-a456-426614174000",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "name": "Downtown Flagship",
    "code": "MAIN",
    "timezone": "UTC",
    "status": "ACTIVE",
    "createdAt": "2026-11-12T13:00:00.000Z",
    "updatedAt": "2026-11-12T13:00:00.000Z"
  }
]
```

---

### `POST /api/v1/branches`

Creates an additional branch location.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `branches:manage`
- **Request Body**:

```json
{
  "name": "Airport Kiosk",
  "code": "AIR1",
  "timezone": "Africa/Lagos"
}
```

- **Response (201 Created)**:

```json
{
  "id": "br_987fcba9-1122-3344-5566-778899aabbcc",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "name": "Airport Kiosk",
  "code": "AIR1",
  "timezone": "Africa/Lagos",
  "status": "ACTIVE",
  "createdAt": "2026-11-12T13:15:00.000Z",
  "updatedAt": "2026-11-12T13:15:00.000Z"
}
```

- **Error Response (409 Conflict)**:

```json
{
  "statusCode": 409,
  "message": "Branch code already exists",
  "error": "Conflict"
}
```

---

### `PATCH /api/v1/branches/:branchId`

- **Permission**: `branches:manage`
- **Body** (send only changes): `name`, `code`, `timezone` (IANA), `address`, `contactEmail`, `contactPhone`, `managerMembershipId`, `status` (`ACTIVE` | `INACTIVE`). `null` clears an optional field.
- **Errors**: `409 INVALID_STATUS_TRANSITION` (deactivating the last active branch), `403 PLAN_LIMIT_REACHED` (reactivation over plan limit).

---

## 5. Departments

### `GET /api/v1/departments`

Lists all departments across branches in the tenant.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `departments:read`
- **Response (200 OK)**:

```json
[
  {
    "id": "dept_rec_001",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "branchId": "br_123e4567-e89b-12d3-a456-426614174000",
    "name": "Reception",
    "code": "REC",
    "type": "RECEPTION",
    "description": "Customer order entry & cash collection",
    "status": "ACTIVE"
  }
]
```

---

### `POST /api/v1/departments`

Creates a new department within a branch.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `departments:manage`
- **Request Body**:

```json
{
  "branchId": "br_987fcba9-1122-3344-5566-778899aabbcc",
  "name": "Specialty Pastry Lab",
  "code": "PASTRY",
  "type": "PRODUCTION",
  "description": "Specialty pastry & artisan confection floor"
}
```

- **Response (201 Created)**:

```json
{
  "id": "dept_pastry_999",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "branchId": "br_987fcba9-1122-3344-5566-778899aabbcc",
  "name": "Specialty Pastry Lab",
  "code": "PASTRY",
  "type": "PRODUCTION",
  "description": "Specialty pastry & artisan confection floor",
  "status": "ACTIVE",
  "createdAt": "2026-11-12T13:20:00.000Z",
  "updatedAt": "2026-11-12T13:20:00.000Z"
}
```

---

### `PATCH /api/v1/departments/:departmentId`

Updates department metadata or operational status (`ACTIVE` / `INACTIVE`).

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `departments:manage`
- **Request Body**:

```json
{
  "status": "INACTIVE"
}
```

- **Response (200 OK)**:

```json
{
  "id": "dept_pastry_999",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "name": "Specialty Pastry Lab",
  "code": "PASTRY",
  "status": "INACTIVE",
  "updatedAt": "2026-11-12T13:25:00.000Z"
}
```

---

## 6. Staff Administration

### `GET /api/v1/staff`

Lists all staff memberships in the tenant.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `staff:read`
- **Response (200 OK)**:

```json
[
  {
    "id": "mem_55a1234e-0012-45bc-b210-998877665544",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "authUserId": "usr_99f8c12a-3341-45bc-a10e-09c3140134a1",
    "displayName": "Jane Baker",
    "roleKey": "OWNER",
    "status": "ACTIVE"
  }
]
```

---

### `POST /api/v1/staff`

Invites or adds a staff member with designated role, branch access, and department access.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `staff:manage`
- **Request Body**:

```json
{
  "authUserId": "usr_cashier_12345",
  "displayName": "Bolu Cashier",
  "roleKey": "RECEPTIONIST",
  "branchIds": ["br_123e4567-e89b-12d3-a456-426614174000"],
  "departmentIds": ["dept_rec_001"],
  "status": "ACTIVE"
}
```

- **Response (201 Created)**:

```json
{
  "id": "mem_cashier_777",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "authUserId": "usr_cashier_12345",
  "displayName": "Bolu Cashier",
  "roleKey": "RECEPTIONIST",
  "status": "ACTIVE",
  "createdAt": "2026-11-12T13:30:00.000Z",
  "updatedAt": "2026-11-12T13:30:00.000Z"
}
```

- **Error Response (400 Bad Request)**:

```json
{
  "statusCode": 400,
  "message": "Cannot assign inactive department to membership: Specialty Pastry Lab",
  "error": "Bad Request"
}
```

---

### `PUT /api/v1/staff/:membershipId/access`

Updates role and branch/department scope assignments with role ceiling validation.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `staff:manage`
- **Request Body**:

```json
{
  "roleKey": "RECEPTIONIST",
  "customPermissions": ["tenants:delete"]
}
```

- **Error Response (403 Forbidden - Role Ceiling Breach)**:

```json
{
  "statusCode": 403,
  "message": "Custom permissions exceed role ceiling: tenants:delete",
  "error": "Forbidden"
}
```

- **Response (200 OK - Valid Update)**:

```json
{
  "id": "mem_cashier_777",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "roleKey": "MANAGER",
  "status": "ACTIVE",
  "updatedAt": "2026-11-12T13:35:00.000Z"
}
```

---

### `PATCH /api/v1/staff/:membershipId/status`

Updates operational status (`ACTIVE`, `SUSPENDED`, `INACTIVE`) with last-owner invariant protection.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `staff:manage`
- **Request Body**:

```json
{
  "status": "INACTIVE"
}
```

- **Response (200 OK)**:

```json
{
  "id": "mem_cashier_777",
  "status": "INACTIVE",
  "updatedAt": "2026-11-12T13:40:00.000Z"
}
```

- **Error Response (400 Bad Request - Last Owner Protection)**:

```json
{
  "statusCode": 400,
  "message": "Cannot deactivate the last active OWNER of the tenant",
  "error": "Bad Request"
}
```

---

### `DELETE /api/v1/staff/:membershipId`

Removes staff membership and cleans up all scope associations atomically.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `staff:manage`
- **Response (200 OK)**:

```json
{
  "id": "mem_cashier_777",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "displayName": "Bolu Cashier",
  "roleKey": "RECEPTIONIST",
  "status": "INACTIVE"
}
```

- **Error Response (400 Bad Request - Last Owner Protection)**:

```json
{
  "statusCode": 400,
  "message": "Cannot remove the last active OWNER of the tenant",
  "error": "Bad Request"
}
```

---

### Staff invitations

`POST /api/v1/staff` with `email` (instead of the deprecated `authUserId`) creates an invitation and returns `202`. It requires an `Idempotency-Key` header. Each row of `GET /api/v1/staff` includes `branchIds` and `departmentIds`.

| Endpoint                                    | Permission     | Notes                                                                                                                                                                                                         |
| ------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/staff/invitations`             | `staff:read`   | `status`: `PENDING`, `EXPIRED`, `ACCEPTED`, `REVOKED`                                                                                                                                                         |
| `POST /api/v1/staff/invitations/:id/resend` | `staff:manage` | `Idempotency-Key` required; `429 RATE_LIMITED`                                                                                                                                                                |
| `DELETE /api/v1/staff/invitations/:id`      | `staff:manage` | Revokes a pending invitation (`204`)                                                                                                                                                                          |
| `GET /api/v1/invitations/preview?token=`    | public         | Masked email, `displayName`, `hasAccount`; uniform `404` when unavailable                                                                                                                                     |
| `POST /api/v1/invitations/set-password`     | public         | `{ token, password }`; first password for someone without a verified account. Creates the account, joins, returns `{ email }`. `409 CONFLICT` when they already have an account, `410 INVITATION_UNAVAILABLE` |
| `POST /api/v1/invitations/accept`           | signed in      | `{ token }`, `Idempotency-Key`; `410 INVITATION_UNAVAILABLE`, `403 SCOPE_FORBIDDEN`, `409 ALREADY_MEMBER`                                                                                                     |

---

## 7. Access Control & Roles

### `GET /api/v1/permissions`

Returns all canonical fine-grained permission keys supported by the system.

- **Authentication**: Session Cookie
- **Permission**: `roles:read`
- **Response (200 OK)**:

```json
{
  "permissions": [
    "tenants:read",
    "tenants:manage",
    "branches:read",
    "branches:manage",
    "departments:read",
    "departments:manage",
    "staff:read",
    "staff:manage",
    "roles:read",
    "roles:manage",
    "items:read",
    "items:manage",
    "customers:read",
    "customers:manage",
    "suppliers:read",
    "suppliers:manage",
    "audit:read",
    "subscription:read",
    "subscription:manage"
  ]
}
```

---

### `GET /api/v1/roles`

Lists tenant roles with assigned department scopes and permissions.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `roles:read`
- **Response (200 OK)**:

```json
[
  {
    "id": "role_owner_01",
    "code": "OWNER",
    "name": "Super Admin (Owner)",
    "description": "Full organization authority",
    "isSystem": true,
    "status": "ACTIVE",
    "departments": [],
    "permissions": ["tenants:read", "tenants:manage", "staff:manage"]
  },
  {
    "id": "role_rec_02",
    "code": "RECEPTIONIST",
    "name": "Receptionist (Cashier)",
    "description": "Order billing and customer receipts",
    "isSystem": false,
    "status": "ACTIVE",
    "departments": ["dept_rec_001"],
    "permissions": ["customers:read", "orders:read", "orders:create"]
  }
]
```

---

### `POST /api/v1/roles`

Creates a custom dynamic role within the tenant.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `roles:manage`
- **Request Body**:

```json
{
  "code": "HEAD_BAKER",
  "name": "Head Artisan Baker",
  "description": "Oversees oven schedules, mixing batches, and recipe yield",
  "departmentIds": ["dept_prod_002"],
  "permissions": ["items:read", "items:manage"]
}
```

- **Response (201 Created)**:

```json
{
  "id": "role_hb_001",
  "code": "HEAD_BAKER",
  "name": "Head Artisan Baker",
  "isSystem": false,
  "status": "ACTIVE"
}
```

---

### `POST /api/v1/roles/clone`

Clones an existing role's permissions and department mappings into a new role.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `roles:manage`
- **Request Body**:

```json
{
  "sourceRoleKey": "PRODUCTION_SUPERVISOR",
  "newRoleKey": "PASTRY_LEAD",
  "newRoleName": "Pastry Kitchen Lead",
  "permissions": ["items:read"]
}
```

- **Response (201 Created)**:

```json
{
  "id": "role_pastry_lead",
  "code": "PASTRY_LEAD",
  "name": "Pastry Kitchen Lead",
  "isSystem": false
}
```

---

`GET /api/v1/roles` also accepts `type=system|custom`.

---

## 8. Catalog Items

### `GET /api/v1/items`

Lists all inventory items (raw materials, finished goods, packaging) for the tenant.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `items:read`
- **Response (200 OK)**:

```json
[
  {
    "id": "item_flour_001",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "itemType": "RAW_MATERIAL",
    "sku": "FLOUR-WHEAT-50KG",
    "name": "Premium Golden Wheat Flour 50kg",
    "category": "Dry Ingredients",
    "uom": "BAG",
    "sellingPrice": null,
    "currency": "NGN",
    "status": "ACTIVE"
  }
]
```

---

### `POST /api/v1/items`

Creates a new catalog inventory item.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `items:manage`
- **Request Body**:

```json
{
  "itemType": "FINISHED_GOOD",
  "sku": "BREAD-SOURDOUGH-BATARD",
  "name": "Artisan Sourdough Batard 800g",
  "category": "Loaves",
  "uom": "EACH",
  "sellingPrice": "6.5000",
  "currency": "NGN"
}
```

- **Response (201 Created)**:

```json
{
  "id": "item_sourdough_800g",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "itemType": "FINISHED_GOOD",
  "sku": "BREAD-SOURDOUGH-BATARD",
  "name": "Artisan Sourdough Batard 800g",
  "category": "Loaves",
  "uom": "EACH",
  "sellingPrice": "6.5000",
  "currency": "NGN",
  "status": "ACTIVE",
  "createdAt": "2026-11-12T13:45:00.000Z",
  "updatedAt": "2026-11-12T13:45:00.000Z"
}
```

- **Error Response (409 Conflict)**:

```json
{
  "statusCode": 409,
  "message": "Item SKU already exists",
  "error": "Conflict"
}
```

---

### `GET /api/v1/items/:id`, `PATCH /api/v1/items/:id`

`items:read` / `items:manage`. Price fields need `items:price:read`. Send `expectedUpdatedAt` to detect concurrent edits (`409 STALE_RECORD`).

---

## 9. Customers

### `GET /api/v1/customers`

Lists all registered trade and wholesale customers.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `customers:read`
- **Response (200 OK)**:

```json
[
  {
    "id": "cust_cafe_01",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "displayName": "Sunrise Cafe & Bistro",
    "externalReference": "CUST-REF-001",
    "phone": "+2348012345678",
    "email": "procurement@sunrisecafe.com",
    "creditCeiling": "5000.0000",
    "currency": "NGN",
    "status": "ACTIVE"
  }
]
```

---

### `POST /api/v1/customers`

Creates a customer profile with credit ceiling boundaries.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `customers:manage`
- **Request Body**:

```json
{
  "displayName": "Sunrise Cafe & Bistro",
  "externalReference": "CUST-REF-001",
  "phone": "+2348012345678",
  "email": "procurement@sunrisecafe.com",
  "creditCeiling": "5000.0000",
  "currency": "NGN"
}
```

- **Response (201 Created)**:

```json
{
  "id": "cust_cafe_01",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "displayName": "Sunrise Cafe & Bistro",
  "normalizedName": "sunrise cafe & bistro",
  "externalReference": "CUST-REF-001",
  "phone": "+2348012345678",
  "email": "procurement@sunrisecafe.com",
  "creditCeiling": "5000.0000",
  "currency": "NGN",
  "status": "ACTIVE",
  "createdAt": "2026-11-12T13:50:00.000Z",
  "updatedAt": "2026-11-12T13:50:00.000Z"
}
```

---

## 10. Suppliers

### `GET /api/v1/suppliers`

Lists raw material and consumables suppliers.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `suppliers:read`
- **Response (200 OK)**:

```json
[
  {
    "id": "supp_mill_01",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "name": "Golden Grain Milling Co.",
    "externalReference": "SUPP-MILL-01",
    "contactName": "David Miller",
    "contactPhone": "+2348098765432",
    "contactEmail": "sales@goldengrain.com",
    "status": "ACTIVE"
  }
]
```

---

### `POST /api/v1/suppliers`

Creates a supplier profile.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `suppliers:manage`
- **Request Body**:

```json
{
  "name": "Golden Grain Milling Co.",
  "externalReference": "SUPP-MILL-01",
  "contactName": "David Miller",
  "contactPhone": "+2348098765432",
  "contactEmail": "sales@goldengrain.com"
}
```

- **Response (201 Created)**:

```json
{
  "id": "supp_mill_01",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "name": "Golden Grain Milling Co.",
  "normalizedName": "golden grain milling co.",
  "externalReference": "SUPP-MILL-01",
  "contactName": "David Miller",
  "contactPhone": "+2348098765432",
  "contactEmail": "sales@goldengrain.com",
  "status": "ACTIVE",
  "createdAt": "2026-11-12T13:55:00.000Z",
  "updatedAt": "2026-11-12T13:55:00.000Z"
}
```

---

### `GET` and `PATCH /api/v1/suppliers/:id`, `/api/v1/customers/:id`

Soft deactivation is `status: "INACTIVE"`. Changing a customer's credit ceiling needs `customers:credit:manage` and is capped by the tenant maximum.

---

## 11. Audit Logs

### `GET /api/v1/audit-events`

Queries chronological immutable audit log events.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `audit:read`
- **Query Parameters**:
  - `limit`: number (optional, default `50`)
- **Response (200 OK)**:

```json
[
  {
    "id": "aud_01h8x9p3...",
    "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
    "actorAuthUserId": "usr_99f8c12a-3341-45bc-a10e-09c3140134a1",
    "actorMembershipId": "mem_55a1234e-0012-45bc-b210-998877665544",
    "action": "catalog:create",
    "subjectType": "catalog_item",
    "subjectId": "item_sourdough_800g",
    "requestId": "req_internal",
    "summary": {
      "sku": "BREAD-SOURDOUGH-BATARD",
      "name": "Artisan Sourdough Batard 800g"
    },
    "createdAt": "2026-11-12T13:45:00.000Z"
  }
]
```

---

## Operating workflows

### Purchase orders and department activity

| Route                                           | Permission                  | Notes                                                                                                                                                                                                                                                              |
| ----------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /procurement/purchase-orders`             | `procurement:create`        | Creates a purchase order. Requires an idempotency key.                                                                                                                                                                                                             |
| `GET /procurement/purchase-orders`              | `procurement:read`          | Offset-paginated, scoped purchase orders.                                                                                                                                                                                                                          |
| `GET /procurement/purchase-orders/summary?from` | `procurement:read`          | Totals for the purchasing page, in the caller's scope                                                                                                                                                                                                              |
| `GET /procurement/purchase-orders/:id`          | `procurement:read`          | Returns the purchase order and its receipts.                                                                                                                                                                                                                       |
| `POST /procurement/purchase-orders/:id/cancel`  | `procurement:po:cancel`     | Cancels a purchase order without posted receipts. Requires an idempotency key.                                                                                                                                                                                     |
| `GET /activity`                                 | Authenticated tenant member | Keyset-paginated department activity. Each event type requires its corresponding read permission. Supports `types`, `q` (what happened, who did it or what it was for), `from`, `cursor` and `limit`. Amounts are returned only to callers who may see that money. |

All routes are under `/api/v1` and need a session. **Every `POST` below needs an `Idempotency-Key` header** (`400 IDEMPOTENCY_KEY_REQUIRED` without one); resending the same key and body returns the first result and posts nothing. Money and quantities are decimal strings with four places. Lists use the pagination envelope above.

A `departmentId` in a body is checked against the caller's scope: owners may use any department, managers any in their branches, others only their assigned ones. Out of scope is `403 SCOPE_FORBIDDEN`; an unknown, inactive or wrong-type department is `422 LOCATION_INVALID`.

### Procurement and petty cash

| Endpoint                                                     | Permission           | Notes                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /procurement/receipts`                                 | `procurement:create` | `supplierId`, `departmentId` (STORE), `supplierReference`, `receivedOn`, `lines[{itemId, quantity, unitCost}]`, `notes?`                                                                                                                                                                                        |
| `GET /procurement/receipts`, `GET /procurement/receipts/:id` | `procurement:read`   | Filters: `supplierId`, `departmentId`, `from`, `to`                                                                                                                                                                                                                                                             |
| `POST /procurement/receipts/:id/reverse`                     | `ledger:reverse`     | `reason`                                                                                                                                                                                                                                                                                                        |
| `POST /expenses`                                             | `expenses:create`    | `departmentId`, `category`, `amount`, `reason`, `payee?`, `reference?`, `kind?` (`SPENDING` or `HANDOVER`, cash given to a person), `recipientMembershipId?` for a handover. `422 DRAWER_INSUFFICIENT` when the open drawer holds less. Approved at once only if within `expenseApprovalAmount` (0 means never) |
| `GET /expenses`                                              | `expenses:read`      | Filters: `departmentId`, `shiftId`, `awaitingMyReceipt`                                                                                                                                                                                                                                                         |
| `GET /expenses/recipients?departmentId`                      | `expenses:create`    | Owners and managers who can be given cash                                                                                                                                                                                                                                                                       |
| `POST /expenses/:id/confirm-receipt`                         | `expenses:read`      | Only the person named as the recipient                                                                                                                                                                                                                                                                          |
| `POST /expenses/:id/deny-receipt`                            | `expenses:read`      | `note?`. Only the person named as the recipient, when the cash never reached them                                                                                                                                                                                                                               |
| `POST /expenses/:id/approve`, `/reject`                      | `expenses:approve`   | `expectedVersion`, `note?`; not your own expense                                                                                                                                                                                                                                                                |
| `POST /expenses/:id/reverse`                                 | `ledger:reverse`     | `reason`; creates a negative record                                                                                                                                                                                                                                                                             |

### Finances

Money in and out, worked out from payments, repayments, other income and spending. Owners see the whole business and managers their branches. Everyone else gets `403 SCOPE_FORBIDDEN`.

| Endpoint                            | Permission         | Notes                                                                                                                                                                            |
| ----------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /finances/summary?from&to`     | `expenses:read`    | Totals for the period, `from` included and `to` not. `branchId?`                                                                                                                 |
| `GET /finances/movements?from&to`   | `expenses:read`    | One row per movement, offset paginated. `branchId?`, `direction` (`IN`, `OUT`), `method`. A reversal is its own row: `reason` is what was taken back and `reversalReason` is why |
| `POST /finances/income`             | `expenses:approve` | Money that did not come from an order: `departmentId`, `category`, `method`, `amount`, `reason`, `payer?`                                                                        |
| `POST /finances/income/:id/reverse` | `ledger:reverse`   | `reason`; adds a negative record and keeps the original                                                                                                                          |

### Shifts

| Endpoint                                            | Permission        | Notes                                                                                                                                                                                                                               |
| --------------------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /shifts/open`                                 | `shifts:open`     | `departmentId`, `counts[{kind, counted, currency?, itemId?}]`                                                                                                                                                                       |
| `GET /shifts/current?departmentId`                  | `shifts:read`     | The department's live shift, or nothing                                                                                                                                                                                             |
| `GET /shifts/previous?departmentId`                 | `shifts:read`     | The last closed shift, with `signedByName` on each signature                                                                                                                                                                        |
| `GET /shifts/on-duty`                               | `shifts:read`     | Each department in scope and its open shift                                                                                                                                                                                         |
| `GET /shifts/handovers`                             | `shifts:read`     | Closed shifts and how their counts came out. `departmentId?`, `from?` (included), `to?` (not included), `page`, `pageSize`                                                                                                          |
| `GET /shifts/assignments?from&to`                   | `shifts:read`     | Who is assigned between two days, both included                                                                                                                                                                                     |
| `GET /shifts/assignable?departmentId`               | `staff:manage`    | People who can lead the department                                                                                                                                                                                                  |
| `POST /shifts/assignments`                          | `staff:manage`    | `departmentId`, `membershipId`, `dates[]` (1 to 31, `YYYY-MM-DD`), `slot`. Replaces whoever was there. Today or later; `409 SHIFT_ASSIGNMENT_CLASH` when the person is already on another shift                                     |
| `POST /shifts/assignments/copy`                     | `staff:manage`    | `from`, `to`. Fills only the shifts still open on `to`                                                                                                                                                                              |
| `DELETE /shifts/assignments/:id`                    | `staff:manage`    | Takes someone off a shift. `204`, no idempotency key                                                                                                                                                                                |
| `GET /shifts/:id`, `GET /shifts/:id/reconciliation` | `shifts:read`     |                                                                                                                                                                                                                                     |
| `GET /shifts/:id/cash`                              | `expenses:create` | What should be in the drawer, worked out from the ledgers                                                                                                                                                                           |
| `POST /shifts/:id/count`                            | `shifts:open`     | Dispatch only: `expectedVersion`, `counts[]`. Locks the blind count and moves the shift to `DRAFT_HANDOVER`; expected figures and variances are `null` before that, except for owners and managers                                  |
| `POST /shifts/:id/draft-handover`                   | `shifts:open`     | `expectedVersion`, `counts[]` (left out for Dispatch, which saves its count first), `explanation?` (required for a difference)                                                                                                      |
| `POST /shifts/:id/co-sign`                          | `shifts:seal`     | `decision` (`CO_SIGNED`, `DISPUTED`), `expectedVersion`, `comment?`, `cashCounted?`, `counts[]?` (every item, for a department that counts stock). Not by the person who handed over; a count that does not match is answered `422` |

Production has no drawer: its shift counts materials only. What should be left is the opening count plus everything the branch's stores recorded since, fixed at the closing count once it is handed over.

### Production and transfers

| Endpoint                                    | Permission          | Notes                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /production/options`                   | `production:create` | Items (no prices), stores, dispatch departments and `stock[{departmentId, itemId, quantity}]`                                                                                                                                                                                                                                                                                      |
| `POST /production/batches`                  | `production:create` | `departmentId`, `sourceDepartmentId`, `materials[{itemId, quantity, countedLeft?}]`, `outputs[{itemId, quantity, expectedQuantity?}]`, `waste[]?`, `notes?`, `differenceReason?`. A count that is not what should be left needs the reason, else `409 DISCREPANCY_REASON_REQUIRED` with `details.lines`. The difference raises a `MATERIAL_DIFFERENCE` incident and moves no stock |
| `POST /production/batches/:id/send`         | `transfer:create`   | `destinationDepartmentId?`, needed only when the branch has several dispatch departments. Makes the transfer Dispatch counts; `409` when already sent or reversed                                                                                                                                                                                                                  |
| `GET /production/summary?from&departmentId` | `production:read`   | Batches recorded and sent, made against expected and waste, by product. Leaves out reversed batches                                                                                                                                                                                                                                                                                |
| `GET /production/batches`, `/:id`           | `production:read`   | Filters: `stage` (`NOT_SENT`, `WAITING`, `ACCEPTED`, `ACCEPTED_WITH_DIFFERENCE`, `REVERSED`), `search` (number or product), `from`. `transfer` is `null` until sent                                                                                                                                                                                                                |
| `POST /production/batches/:id/reverse`      | `ledger:reverse`    | While it is unsent or Dispatch has not accepted it                                                                                                                                                                                                                                                                                                                                 |
| `GET /transfers/pending`                    | `transfer:read`     | Blind count: no sent quantities                                                                                                                                                                                                                                                                                                                                                    |
| `GET /transfers/accepted?from`              | `transfer:read`     | Accepted transfers into the caller's departments, newest first, with the difference and its reason                                                                                                                                                                                                                                                                                 |
| `POST /transfers/:id/accept`                | `transfer:accept`   | `lines[{lineId, acceptedQuantity}]`, `reason?`. A differing count without a reason is **locked** and answered `409 DISCREPANCY_REASON_REQUIRED`                                                                                                                                                                                                                                    |

### Orders, payments and credit

| Endpoint                                          | Permission                                         | Notes                                                                                                                                                                                                                                            |
| ------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /orders`                                    | `orders:create` (+ `payments:create` with tenders) | `departmentId` (RECEPTION), `lines[{itemId, quantity}]`, `customerId?`, `tenders[]?` of `CASH`, `TRANSFER` (`bankReference`) or `DEBT`. Prices are the server's. Reception role only: owners and managers get `403`                              |
| `GET /orders`, `GET /orders/:id`                  | `orders:read`                                      | Carries money; scoped to Reception                                                                                                                                                                                                               |
| `GET /orders?status=PAID_PENDING_DISPATCH,PUSHED` | `orders:read`                                      | Optional filter applied before paging and totals. Dispatch uses the fulfillment queue.                                                                                                                                                           |
| `GET /orders?search&from&customerId`              | `orders:read`                                      | Optional filters: order number or customer name, start time, one customer                                                                                                                                                                        |
| `POST /orders/:id/payments`                       | `payments:create`                                  | Any order not fully paid and not cancelled, sent or not. Paying never changes a sent order's status                                                                                                                                              |
| `POST /orders/:id/cancel`                         | `orders:cancel`                                    | `reason`; writes reversing payments and debt                                                                                                                                                                                                     |
| `GET /orders/dispatch-departments`                | `orders:push`                                      |                                                                                                                                                                                                                                                  |
| `POST /orders/:id/push`                           | `orders:push`                                      | `dispatchDepartmentId`, needed when the branch has several. An order not fully paid is sent only for a named customer whose debt, other unpaid sent orders and this one fit the credit limit (`422 CREDIT_CEILING_EXCEEDED`); walk-ins get `409` |
| `GET /fulfillment/queue`                          | `fulfillment:read`                                 | Pushed orders only, with `onHand` per item; no money or contacts                                                                                                                                                                                 |
| `GET /fulfillment/summary?from&departmentId`      | `fulfillment:read`                                 | Batches accepted, orders fulfilled and orders still waiting                                                                                                                                                                                      |
| `POST /orders/:id/fulfill`                        | `fulfillment:complete`                             | `deviceId?`; all or nothing                                                                                                                                                                                                                      |
| `GET /credit/accounts`                            | `customers:ledger:read`                            | Customers who owe, with aging                                                                                                                                                                                                                    |
| `GET /customers/:id/ledger`                       | `customers:ledger:read`                            | `limit`, `cursor`; balance, `unpaidSentOrders` and aging                                                                                                                                                                                         |
| `POST /customers/:id/repayments`                  | `repayments:create`                                | `departmentId`, `amount`, `tenderType` (`CASH`/`TRANSFER`), `bankReference?`                                                                                                                                                                     |

`GET /orders/:id` also returns the optional display names `departmentName`, `dispatchDepartmentName`, `createdByName`, `pushedByName`, `fulfilledByName` and `cancelledByName`. Its payments carry `createdByName`. `GET /expenses` rows carry `createdByName` and `decidedByName`. Customer ledger entries carry `orderNumber` and `tenderType` where they apply. Creating a customer with `creditCeiling` also needs `customers:credit:manage`.

The orders list accepts a single status, comma-separated statuses or repeated `status` parameters.
Allowed values are `PENDING_SETTLEMENT`, `PAID_PENDING_DISPATCH`, `CREDIT_APPROVED_PENDING_DISPATCH`,
`PUSHED`, `FULFILLED` and `CANCELLED`. Unknown or empty values return `400 VALIDATION_FAILED`.
Omitting `status` preserves the existing list behavior.

### Stock and incidents

| Endpoint                        | Permission                               | Notes                                                                                                                                                                           |
| ------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /inventory/balances`       | `inventory:raw:read` or `inventory:read` | Raw: branch-wide; finished: own departments. `search` by name, `departmentId`, `itemType`, `low=true` for items at or below their `reorderLevel`; each row has its `lastChange` |
| `GET /inventory/movements`      | `inventory:movements:read`               | Keyset cursor; `departmentId`, `itemId`, `from`, `to`                                                                                                                           |
| `GET /inventory/history`        | `inventory:read`                         | `departmentId`, `itemId`; keyset cursor. Each movement with who made it and the balance after it. Raw materials need `inventory:raw:read`                                       |
| `GET /inventory/availability`   | `inventory:availability:read`            | Finished stock in Dispatch, quantities only                                                                                                                                     |
| `POST`, `GET /inventory/counts` | `inventory:count`                        | Records expected and variance; moves nothing                                                                                                                                    |
| `POST /inventory/adjustments`   | `inventory:adjust`                       | Signed `quantity`, `reason`, `countId?`                                                                                                                                         |
| `GET /incidents`                | `incidents:read`                         | Read only. `types` (one or more, separated by commas), `from`, `page`, `pageSize`                                                                                               |

### Errors

| Code                          | Status | Meaning                                                 |
| ----------------------------- | ------ | ------------------------------------------------------- |
| `DRAWER_INSUFFICIENT`         | 422    | The open drawer holds less cash than is being taken out |
| `STOCK_INSUFFICIENT`          | 409    | A balance would go negative; `details.itemIds`          |
| `INVALID_STATUS_TRANSITION`   | 409    | The record is no longer in a state that allows this     |
| `STALE_RECORD`                | 409    | `expectedVersion` did not match                         |
| `DISCREPANCY_REASON_REQUIRED` | 409    | See transfer acceptance                                 |
| `TENDER_EXCEEDS_TOTAL`        | 422    |                                                         |
| `CREDIT_CEILING_EXCEEDED`     | 422    | When the business blocks sales over the limit           |
| `REPAYMENT_EXCEEDS_BALANCE`   | 422    |                                                         |

---

## Tenant profile and settings

| Endpoint                                 | Permission        | Notes                                                                                                                                         |
| ---------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/tenants/current`            | `tenant:read`     | Business profile                                                                                                                              |
| `PATCH /api/v1/tenants/current`          | `tenant:update`   | `name`, contact fields, `businessType`, `registrationNumber`, `logoUrl` (`https` only); currency is read-only; `409 CONFLICT` on a taken name |
| `GET /api/v1/tenants/current/settings`   | `settings:read`   | Thresholds, credit, notifications, `settingsVersion`                                                                                          |
| `PATCH /api/v1/tenants/current/settings` | `settings:manage` | `expectedVersion` required; `409 STALE_SETTINGS`                                                                                              |

`GET /api/v1/subscriptions/current` also returns `entitlements` and `usage`.

---

## 12. Subscriptions & Billing

### `GET /api/v1/subscriptions/plans`

Lists active subscription pricing plans.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `subscription:read`
- **Query Parameters**:
  - `currency`: ISO code (optional, e.g. `NGN`, `USD`)
- **Response (200 OK)**:

```json
[
  {
    "id": "22222222-2222-4222-8222-222222222222",
    "code": "STARTER_MONTHLY",
    "name": "Starter Plan (Monthly)",
    "tier": "STARTER",
    "interval": "MONTHLY",
    "priceAmount": "25000.00",
    "currency": "NGN",
    "maxBranches": 1,
    "maxDepartments": 3,
    "maxStaff": 5,
    "enabledModules": ["inventory", "orders", "payments"],
    "active": true
  }
]
```

---

### `POST /api/v1/subscriptions/checkout`

Initiates a Flutterwave hosted checkout session for one billing period. Flutterwave returns the customer to `/business/subscriptions/callback` on the app origin configured by `CLIENT_BASE_URL`.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `subscription:manage`
- **Header**: `Idempotency-Key: <checkout-attempt-key>`
- **Request Body**:

```json
{
  "planId": "22222222-2222-4222-8222-222222222222",
  "interval": "MONTHLY"
}
```

- **Response (200 OK)**:

```json
{
  "paymentLink": "https://checkout.flutterwave.com/v3/hosted/pay/fb89a9c...",
  "txRef": "SUB-customer-reference",
  "invoiceId": "33333333-3333-4333-8333-333333333333"
}
```

---

### `GET /api/v1/subscriptions/checkout/status?tx_ref=...`

Returns the stored invoice status for the authenticated tenant. The checkout return page reads this endpoint while the webhook confirms payment. Browser return parameters do not change billing state.

- **Permission**: `subscription:read`
- **Response (200 OK)**: `{ "status": "PENDING" }`. Other statuses are `PAID`, `FAILED`, and `REFUNDED`.
- **Response (404 Not Found)**: The reference does not belong to a checkout for this tenant.

---

### `GET /api/v1/subscriptions/verify`

Server-side zero-trust transaction verification against Flutterwave API.

- **Authentication**: Session Cookie
- **Header**: `x-tenant-id: <tenant-uuid>`
- **Permission**: `subscription:manage`
- **Query Parameters**:
  - `transaction_id`: Flutterwave transaction ID
  - `tx_ref`: Local transaction reference
- **Response (200 OK)**:

```json
{
  "id": "sub_active_001",
  "tenantId": "ten_77b3456f-1122-45bc-c321-112233445566",
  "planId": "plan_starter_monthly",
  "status": "ACTIVE",
  "currentPeriodStart": "2026-11-12T14:00:00.000Z",
  "currentPeriodEnd": "2026-12-12T14:00:00.000Z",
  "cancelAtPeriodEnd": false
}
```

---

## 13. Webhooks

### `POST /api/v1/webhooks/flutterwave`

Receives Flutterwave payment events and validates the `verif-hash` header. For a successful charge, the API re-verifies the payment with Flutterwave and commits the invoice and subscription update before acknowledging receipt. Processing errors return HTTP 503 so Flutterwave can retry.

- **Authentication**: Webhook Signature (`verif-hash` header)
- **Header**: `verif-hash: <FLW_WEBHOOK_HASH>`
- **Request Body (Flutterwave Webhook Payload)**:

```json
{
  "event": "charge.completed",
  "data": {
    "id": 12345678,
    "tx_ref": "sub_tx_123e4567-e89b-12d3-a456-426614174000_1731415200000",
    "flw_ref": "FLW_MOCK_1234",
    "amount": 25000,
    "currency": "NGN",
    "status": "successful"
  }
}
```

- **Response (200 OK)**:

```json
{
  "status": "acknowledged"
}
```

- **Error Response (403 Forbidden - Invalid Signature)**:

```json
{
  "code": "INVALID_WEBHOOK_SIGNATURE",
  "message": "Invalid Flutterwave webhook signature hash"
}
```

---

## Business Admin Additions

### `GET /api/v1/reports/overview?date=YYYY-MM-DD`
- **Permission**: `reconciliation:read`
- Returns daily money totals from ledgers, attention items, on-duty staff, handovers, orders by status, production actual vs expected, and first-run setup flags (`needsSetup`).

### `GET /api/v1/reports/:view?from=YYYY-MM-DD&to=YYYY-MM-DD&branchId=`
- **Permission**: `reconciliation:read`
- `:view` is one of `summary`, `sales`, `production`, `stock`, `cash`. Max range 366 days. Compares against the preceding equal-length period and returns rule-based `findings`.

### `GET /api/v1/reports/:view.csv?from=&to=&branchId=`
- **Permission**: `reconciliation:read`
- Downloads the report figures as a formula-safe CSV (`X-Content-Type-Options: nosniff`).

### `GET /api/v1/activity/csv`
- **Permission**: `audit:read`
- Downloads filtered activity logs (supports `q`, `departmentId`, `membershipId`, `from`, `to`, `types`) as a formula-safe CSV capped at 10,000 rows.

### `GET / PUT / DELETE /api/v1/tenants/current/logo`
- `GET`: any signed-in tenant member; serves stored bytes with `Content-Type`, `X-Content-Type-Options: nosniff`, and `ETag`.
- `PUT`: `tenant:update`; multipart field `file`, max 1,048,576 bytes, PNG/JPEG/WebP verified by magic bytes.
- `DELETE`: `tenant:update`; removes the stored logo.

### `POST /api/v1/staff/:membershipId/password-link`
- **Permission**: `staff:manage`
- Requests a Better Auth password-reset email for the staff member in the caller's tenant. Never returns the link or token.
- `DELETE /api/v1/staff/:membershipId` marks the membership `INACTIVE` (keeping the row/name for history), drops branch/department links, and revokes sessions when the user has no other active business.
- `GET /api/v1/staff` includes `lastSignInAt` on each member and excludes `INACTIVE` rows by default.

### Department Capabilities (`PATCH /api/v1/departments/:departmentId`)
- **Permission**: `departments:manage`
- Accepts `capabilities` (must belong to the department's type in `DEPARTMENT_CAPABILITIES`) and `requiresShift`.
- Exposed on `GET /api/v1/me` under `activeContext.departments[]`.
- Enforced server-side with `403 CAPABILITY_OFF`.

