// Standard Week 1 Error Codes
export const ERROR_CODES = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  SESSION_INVALID: 'SESSION_INVALID',
  ACTIVE_TENANT_REQUIRED: 'ACTIVE_TENANT_REQUIRED',
  SCOPE_FORBIDDEN: 'SCOPE_FORBIDDEN',
  RESOURCE_NOT_FOUND: 'RESOURCE_NOT_FOUND',
  CONFLICT: 'CONFLICT',
  IDEMPOTENCY_KEY_REUSED: 'IDEMPOTENCY_KEY_REUSED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  IDEMPOTENCY_IN_PROGRESS: 'IDEMPOTENCY_IN_PROGRESS',
  INVALID_STATUS_TRANSITION: 'INVALID_STATUS_TRANSITION',
  LAST_OWNER_REQUIRED: 'LAST_OWNER_REQUIRED',
  ROLE_ASSIGNMENT_FORBIDDEN: 'ROLE_ASSIGNMENT_FORBIDDEN',
  UNKNOWN_PERMISSION: 'UNKNOWN_PERMISSION',
  DEPENDENCY_UNAVAILABLE: 'DEPENDENCY_UNAVAILABLE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  SUBSCRIPTION_REQUIRED: 'SUBSCRIPTION_REQUIRED',
  SUBSCRIPTION_EXPIRED: 'SUBSCRIPTION_EXPIRED',
  PAYMENT_VERIFICATION_FAILED: 'PAYMENT_VERIFICATION_FAILED',
  INVALID_WEBHOOK_SIGNATURE: 'INVALID_WEBHOOK_SIGNATURE',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface StandardErrorResponse {
  code: string;
  message: string;
  requestId: string;
  details?: Record<string, unknown> | Array<unknown>;
}

// Bounded Cursor Pagination Contract
export interface CursorPageMeta {
  limit: number;
  nextCursor: string | null;
}

export interface CursorPage<T> {
  data: T[];
  page: CursorPageMeta;
}

export interface CursorPaginationParams {
  limit?: number;
  cursor?: string;
}

// Roles & Status Enums
export const ROLE_KEYS = {
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  CASHIER: 'CASHIER',
  PRODUCTION: 'PRODUCTION',
  RECEPTION: 'RECEPTION',
  DISPATCH: 'DISPATCH',
} as const;

export type RoleKey = (typeof ROLE_KEYS)[keyof typeof ROLE_KEYS];

export const STATUS_KEYS = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  SUSPENDED: 'SUSPENDED',
  INVITED: 'INVITED',
} as const;

export type StatusKey = (typeof STATUS_KEYS)[keyof typeof STATUS_KEYS];

// Unit of Measure Allowlist
export const UOM_KEYS = {
  EACH: 'EACH',
  GRAM: 'GRAM',
  KILOGRAM: 'KILOGRAM',
  MILLILITRE: 'MILLILITRE',
  LITRE: 'LITRE',
  BAG: 'BAG',
} as const;

export type UomKey = (typeof UOM_KEYS)[keyof typeof UOM_KEYS];

// User and General Response DTOs
export interface UserDto {
  id: string;
  name: string;
  email: string;
}

export interface ApiResponse<T> {
  data: T;
  message: string;
  error: string | null;
  success: boolean;
}

// Operational Department Types
export const DEPARTMENT_TYPES = [
  'RECEPTION',
  'PRODUCTION',
  'DISPATCH',
  'STORE',
] as const;

export type DepartmentType = (typeof DEPARTMENT_TYPES)[number];

// Unified Permission Keys (Foundation + v1 Operational)
export const PERMISSION_KEYS = {
  TENANT_READ: 'tenant:read',
  TENANT_UPDATE: 'tenant:update',
  BRANCHES_READ: 'branches:read',
  BRANCHES_MANAGE: 'branches:manage',
  DEPARTMENTS_READ: 'departments:read',
  DEPARTMENTS_MANAGE: 'departments:manage',
  STAFF_READ: 'staff:read',
  STAFF_MANAGE: 'staff:manage',
  ROLES_READ: 'roles:read',
  ROLES_MANAGE: 'roles:manage',
  ITEMS_READ: 'items:read',
  ITEMS_MANAGE: 'items:manage',
  ITEMS_PRICE_READ: 'items:price:read',
  SUPPLIERS_READ: 'suppliers:read',
  SUPPLIERS_MANAGE: 'suppliers:manage',
  CUSTOMERS_READ: 'customers:read',
  CUSTOMERS_MANAGE: 'customers:manage',
  CUSTOMERS_CONTACT_READ: 'customers:contact:read',
  AUDIT_READ: 'audit:read',
  SUBSCRIPTION_READ: 'subscription:read',
  SUBSCRIPTION_MANAGE: 'subscription:manage',
  // Procurement / Store
  PROCUREMENT_READ: 'procurement:read',
  PROCUREMENT_CREATE: 'procurement:create',
  INVENTORY_RAW_READ: 'inventory:raw:read',
  // Production
  PRODUCTION_READ: 'production:read',
  PRODUCTION_CREATE: 'production:create',
  // Transfers / Dispatch
  TRANSFER_CREATE: 'transfer:create',
  TRANSFER_ACCEPT: 'transfer:accept',
  FULFILLMENT_READ: 'fulfillment:read',
  FULFILLMENT_COMPLETE: 'fulfillment:complete',
  // Orders / Payments / Reception
  ORDERS_READ: 'orders:read',
  ORDERS_CREATE: 'orders:create',
  PAYMENTS_CREATE: 'payments:create',
  EXPENSES_CREATE: 'expenses:create',
  // Shifts & Reconciliation
  SHIFTS_READ: 'shifts:read',
  SHIFTS_OPEN: 'shifts:open',
  SHIFTS_SEAL: 'shifts:seal',
  RECONCILIATION_READ: 'reconciliation:read',
} as const;

export type PermissionKey =
  (typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS];

// Dynamic Departments & Roles DTOs
export interface CreateDepartmentDto {
  branchId: string;
  name: string;
  code: string;
  type: DepartmentType;
  description?: string;
}

export interface UpdateDepartmentDto {
  name?: string;
  code?: string;
  type?: DepartmentType;
  description?: string;
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface DepartmentDto {
  id: string;
  tenantId: string;
  branchId: string;
  name: string;
  code: string;
  type: DepartmentType;
  description: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface CreateRoleDto {
  code: string;
  name: string;
  baseRoleKey: string;
  description?: string;
  permissions: string[];
  departmentIds?: string[];
}

export interface UpdateRoleDto {
  name?: string;
  description?: string;
  permissions?: string[];
  departmentIds?: string[];
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface RoleDto {
  id: string;
  tenantId: string;
  code: string;
  baseRoleKey: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissionsCustomized: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  permissions: string[];
  departmentIds: string[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

// Subscription Enums & Contracts
export const SUBSCRIPTION_TIERS = {
  STARTER: 'STARTER',
  GROWTH: 'GROWTH',
  ENTERPRISE: 'ENTERPRISE',
} as const;

export type SubscriptionTier = (typeof SUBSCRIPTION_TIERS)[keyof typeof SUBSCRIPTION_TIERS];

export const SUBSCRIPTION_STATUSES = {
  TRIALING: 'TRIALING',
  ACTIVE: 'ACTIVE',
  PAST_DUE: 'PAST_DUE',
  SUSPENDED: 'SUSPENDED',
  CANCELED: 'CANCELED',
} as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[keyof typeof SUBSCRIPTION_STATUSES];

export const BILLING_INTERVALS = {
  MONTHLY: 'MONTHLY',
  YEARLY: 'YEARLY',
} as const;

export type BillingInterval = (typeof BILLING_INTERVALS)[keyof typeof BILLING_INTERVALS];

export const INVOICE_STATUSES = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
} as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[keyof typeof INVOICE_STATUSES];

export interface SubscriptionPlanDto {
  id: string;
  code: string;
  name: string;
  tier: SubscriptionTier;
  description?: string | null;
  priceAmount: string;
  currency: string;
  interval: BillingInterval;
  maxBranches: number;
  maxStaff: number;
  active: boolean;
}

export interface TenantSubscriptionDto {
  id: string;
  tenantId: string;
  planId: string;
  status: SubscriptionStatus;
  currentPeriodStart: string | Date;
  currentPeriodEnd: string | Date;
  gracePeriodEnd?: string | Date | null;
  cancelAtPeriodEnd: boolean;
  plan?: SubscriptionPlanDto;
}

export interface CreateCheckoutDto {
  planId: string;
  interval?: BillingInterval;
}

export interface CheckoutSessionDto {
  paymentLink: string;
  txRef: string;
  invoiceId: string;
}

export interface SubscriptionInvoiceDto {
  id: string;
  tenantId: string;
  invoiceNumber: string;
  amount: string;
  currency: string;
  status: InvoiceStatus;
  txRef: string;
  flwRef?: string | null;
  paymentMethod?: string | null;
  paidAt?: string | Date | null;
  createdAt: string | Date;
}

export interface VerifySubscriptionDto {
  transactionId: string;
  txRef: string;
}
