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
  PLAN_LIMIT_REACHED: 'PLAN_LIMIT_REACHED',
  STALE_SETTINGS: 'STALE_SETTINGS',
  STALE_RECORD: 'STALE_RECORD',
  INVITATION_UNAVAILABLE: 'INVITATION_UNAVAILABLE',
  ALREADY_MEMBER: 'ALREADY_MEMBER',
  RATE_LIMITED: 'RATE_LIMITED',
  ROLE_NOT_FOUND: 'ROLE_NOT_FOUND',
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
export const BASE_ROLE_KEYS = {
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  RECEPTIONIST: 'RECEPTIONIST',
  PRODUCTION_SUPERVISOR: 'PRODUCTION_SUPERVISOR',
  DISPATCH_OFFICER: 'DISPATCH_OFFICER',
} as const;

export type BaseRoleKey = (typeof BASE_ROLE_KEYS)[keyof typeof BASE_ROLE_KEYS];

/** @deprecated Use `BASE_ROLE_KEYS` instead. */
export const ROLE_KEYS = BASE_ROLE_KEYS;

/** @deprecated Use `BaseRoleKey` instead. */
export type RoleKey = BaseRoleKey;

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
  CUSTOMERS_CREDIT_MANAGE: 'customers:credit:manage',
  SETTINGS_READ: 'settings:read',
  SETTINGS_MANAGE: 'settings:manage',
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

// Bounded Offset Pagination Contract
export interface OffsetPaginationParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
  sort?: string;
  order?: 'asc' | 'desc';
}

export interface OffsetPageMeta {
  page: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
}

export interface OffsetPage<T> {
  data: T[];
  page: OffsetPageMeta;
}

// Plan Modules & Entitlements
export const MODULE_KEYS = [
  'inventory',
  'sales',
  'orders',
  'procurement',
  'production',
  'payments',
  'credits',
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export const MODULE_PERMISSIONS: Record<ModuleKey, readonly PermissionKey[]> = {
  inventory: [PERMISSION_KEYS.INVENTORY_RAW_READ],
  sales: [PERMISSION_KEYS.RECONCILIATION_READ],
  orders: [
    PERMISSION_KEYS.ORDERS_READ,
    PERMISSION_KEYS.ORDERS_CREATE,
    PERMISSION_KEYS.FULFILLMENT_READ,
    PERMISSION_KEYS.FULFILLMENT_COMPLETE,
    PERMISSION_KEYS.TRANSFER_ACCEPT,
  ],
  procurement: [
    PERMISSION_KEYS.PROCUREMENT_READ,
    PERMISSION_KEYS.PROCUREMENT_CREATE,
  ],
  production: [
    PERMISSION_KEYS.PRODUCTION_READ,
    PERMISSION_KEYS.PRODUCTION_CREATE,
    PERMISSION_KEYS.TRANSFER_CREATE,
  ],
  payments: [
    PERMISSION_KEYS.PAYMENTS_CREATE,
    PERMISSION_KEYS.EXPENSES_CREATE,
  ],
  credits: [PERMISSION_KEYS.CUSTOMERS_CREDIT_MANAGE],
} as const;

export interface EntitlementsDto {
  planCode: string | null;
  tier: SubscriptionTier;
  subscriptionStatus: SubscriptionStatus | 'NONE';
  enabledModules: ModuleKey[];
  maxBranches: number;
  maxDepartments: number;
  maxStaff: number;
  isMultiBranchSupported: boolean;
}

export interface MeSelectorErrorDto {
  selector: 'branch' | 'department';
  code: 'SCOPE_FORBIDDEN';
  message: string;
}

export interface MeBranchSummaryDto {
  id: string;
  name: string;
  code: string;
  status: StatusKey;
  timezone: string;
}

export interface MeDepartmentSummaryDto {
  id: string;
  branchId: string;
  name: string;
  code: string;
  type: DepartmentType;
  status: StatusKey;
}

export interface MeActiveContextDto {
  tenantId: string;
  tenantName: string;
  tenantLogoUrl: string | null;
  tenantStatus: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  membershipId: string;
  /** @deprecated Use `roleDetails.code` instead. */
  role: string;
  roleDetails: {
    code: string;
    name: string;
    baseRoleKey: BaseRoleKey;
    isSystem: boolean;
  };
  permissions: PermissionKey[];
  branches: MeBranchSummaryDto[];
  departments: MeDepartmentSummaryDto[];
  activeBranchId: string | null;
  activeDepartmentId: string | null;
  selectorErrors: MeSelectorErrorDto[];
  entitlements: EntitlementsDto;
}

// Tenant Profile & Settings
export interface TenantProfileDto {
  id: string;
  name: string;
  defaultCurrency: string;
  status: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  contactEmail: string | null;
  contactPhone: string | null;
  address: string | null;
  businessType: string | null;
  registrationNumber: string | null;
  logoUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateTenantProfileDto {
  name?: string;
  contactEmail?: string | null;
  contactPhone?: string | null;
  address?: string | null;
  businessType?: string | null;
  registrationNumber?: string | null;
  logoUrl?: string | null;
}

export type AlertChannel = 'IN_APP' | 'WEB_PUSH' | 'SMS' | 'WHATSAPP';

export interface TenantOperationsThresholds {
  stockVariancePercent: string;
  stockVarianceAbsoluteQty: string;
  cashVarianceAmount: string;
  transferDisputeQty: string;
  expenseApprovalAmount: string;
  lowStockAlertsEnabled: boolean;
}

export interface TenantOperationsCreditSettings {
  defaultCustomerCreditCeiling: string;
  maxCustomerCreditCeiling: string;
  blockSalesOverCeiling: boolean;
}

export interface TenantOperationsNotifications {
  alertChannels: AlertChannel[];
}

export interface TenantSettingsDocument {
  branding?: {
    logoUrl?: string | null;
  };
  operations?: {
    settingsVersion: number;
    thresholds: TenantOperationsThresholds;
    credit: TenantOperationsCreditSettings;
    notifications: TenantOperationsNotifications;
  };
}

export interface TenantSettingsDto {
  settingsVersion: number;
  thresholds: TenantOperationsThresholds;
  credit: TenantOperationsCreditSettings;
  notifications: TenantOperationsNotifications;
  meta?: {
    customersAboveCeiling: number;
  };
}

export interface UpdateTenantSettingsDto {
  expectedVersion: number;
  thresholds?: TenantOperationsThresholds;
  credit?: TenantOperationsCreditSettings;
  notifications?: TenantOperationsNotifications;
}

// Branches
export interface BranchDto {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  timezone: string;
  address: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  managerMembershipId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface UpdateBranchDto {
  name?: string;
  code?: string;
  timezone?: string;
  address?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  managerMembershipId?: string | null;
  status?: 'ACTIVE' | 'INACTIVE';
}

// Staff Invitations
export type StaffInvitationStatus =
  | 'PENDING'
  | 'EXPIRED'
  | 'ACCEPTED'
  | 'REVOKED';

export interface StaffInvitationDto {
  id: string;
  tenantId: string;
  email: string;
  displayName: string;
  roleKey: string;
  branchIds: string[];
  departmentIds: string[];
  status: StaffInvitationStatus;
  expiresAt: string;
  resendCount: number;
  lastSentAt: string | null;
  invitedByMembershipId: string;
  acceptedMembershipId: string | null;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  delivery?: 'SENT' | 'SKIPPED' | 'FAILED';
}

export interface CreateStaffInvitationDto {
  email: string;
  displayName: string;
  roleKey: string;
  branchIds: string[];
  departmentIds: string[];
}

export interface InvitationPreviewDto {
  tenantName: string;
  roleName: string;
  inviterName: string;
  expiresAt: string;
  emailHint: string;
}

// Master Data Update DTOs
export interface UpdateCatalogItemDto {
  name?: string;
  sku?: string;
  category?: string | null;
  uom?: UomKey;
  sellingPrice?: string | null;
  reorderLevel?: string | null;
  status?: 'ACTIVE' | 'INACTIVE';
  expectedUpdatedAt?: string;
}

export interface UpdateSupplierDto {
  name?: string;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  status?: 'ACTIVE' | 'INACTIVE';
  expectedUpdatedAt?: string;
}

export interface UpdateCustomerDto {
  displayName?: string;
  phone?: string | null;
  email?: string | null;
  creditCeiling?: string;
  status?: 'ACTIVE' | 'INACTIVE';
  expectedUpdatedAt?: string;
}
