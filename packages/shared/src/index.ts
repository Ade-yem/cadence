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
  // Operating workflows
  STOCK_INSUFFICIENT: 'STOCK_INSUFFICIENT',
  LOCATION_INVALID: 'LOCATION_INVALID',
  TENDER_EXCEEDS_TOTAL: 'TENDER_EXCEEDS_TOTAL',
  CREDIT_CEILING_EXCEEDED: 'CREDIT_CEILING_EXCEEDED',
  REPAYMENT_EXCEEDS_BALANCE: 'REPAYMENT_EXCEEDS_BALANCE',
  IDEMPOTENCY_KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
  DISCREPANCY_REASON_REQUIRED: 'DISCREPANCY_REASON_REQUIRED',
  // Purchase orders & shifts
  PO_LINE_MISMATCH: 'PO_LINE_MISMATCH',
  PO_OVER_RECEIPT: 'PO_OVER_RECEIPT',
  PO_CLOSED: 'PO_CLOSED',
  PO_HAS_RECEIPTS: 'PO_HAS_RECEIPTS',
  STALE_VERSION: 'STALE_VERSION',
  SHIFT_ALREADY_OPEN: 'SHIFT_ALREADY_OPEN',
  SHIFT_VARIANCE_REASON_REQUIRED: 'SHIFT_VARIANCE_REASON_REQUIRED',
  SELF_APPROVAL_FORBIDDEN: 'SELF_APPROVAL_FORBIDDEN',
  DRAWER_INSUFFICIENT: 'DRAWER_INSUFFICIENT',
  SHIFT_ASSIGNMENT_CLASH: 'SHIFT_ASSIGNMENT_CLASH',
  CAPABILITY_OFF: 'CAPABILITY_OFF',
  EXTERNAL_PROVIDER_ERROR: 'EXTERNAL_PROVIDER_ERROR',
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
  'MANAGER',
] as const;

export type DepartmentType = (typeof DEPARTMENT_TYPES)[number];

/**
 * Capabilities a department of each type may hold.
 * Both the person's role and the department's capabilities must allow an action.
 */
export const DEPARTMENT_CAPABILITIES = {
  RECEPTION: [
    'take_orders',
    'take_payments',
    'sell_on_credit',
    'record_repayments',
    'record_cash_out',
    'send_before_payment',
    'add_customers',
  ],
  PRODUCTION: ['record_batches', 'record_waste', 'send_to_dispatch'],
  DISPATCH: ['accept_stock', 'fulfil_orders', 'count_stock'],
  STORE: ['purchasing', 'stock_corrections', 'record_money', 'manage_catalogue'],
  MANAGER: ['purchasing', 'stock_corrections', 'record_money', 'manage_catalogue'],
} as const satisfies Record<DepartmentType, readonly string[]>;

export type DepartmentCapability =
  (typeof DEPARTMENT_CAPABILITIES)[DepartmentType][number];

/**
 * Returns true when every capability string belongs to the given department type.
 */
export function areCapabilitiesValidForType(
  type: DepartmentType,
  capabilities: readonly string[],
): boolean {
  const allowed = new Set<string>(DEPARTMENT_CAPABILITIES[type] ?? []);
  return capabilities.every((cap) => allowed.has(cap));
}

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
  PROCUREMENT_PO_CANCEL: 'procurement:po:cancel',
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
  // Operating workflows
  TRANSFER_READ: 'transfer:read',
  INVENTORY_READ: 'inventory:read',
  INVENTORY_AVAILABILITY_READ: 'inventory:availability:read',
  INVENTORY_MOVEMENTS_READ: 'inventory:movements:read',
  INVENTORY_COUNT: 'inventory:count',
  INVENTORY_ADJUST: 'inventory:adjust',
  LEDGER_REVERSE: 'ledger:reverse',
  EXPENSES_READ: 'expenses:read',
  EXPENSES_APPROVE: 'expenses:approve',
  INCIDENTS_READ: 'incidents:read',
  ORDERS_PUSH: 'orders:push',
  ORDERS_CANCEL: 'orders:cancel',
  REPAYMENTS_CREATE: 'repayments:create',
  CUSTOMERS_LEDGER_READ: 'customers:ledger:read',
} as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS];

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
  maxDepartments?: number;
  maxStaff: number;
  enabledModules?: ModuleKey[];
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
  entitlements?: EntitlementsDto;
  usage?: { branches: number; departments: number; staff: number };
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

export type CheckoutStatusDto = Pick<SubscriptionInvoiceDto, 'status'>;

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
  inventory: [
    PERMISSION_KEYS.INVENTORY_RAW_READ,
    PERMISSION_KEYS.INVENTORY_READ,
    PERMISSION_KEYS.INVENTORY_AVAILABILITY_READ,
    PERMISSION_KEYS.INVENTORY_MOVEMENTS_READ,
    PERMISSION_KEYS.INVENTORY_COUNT,
    PERMISSION_KEYS.INVENTORY_ADJUST,
  ],
  sales: [PERMISSION_KEYS.RECONCILIATION_READ],
  orders: [
    PERMISSION_KEYS.ORDERS_READ,
    PERMISSION_KEYS.ORDERS_CREATE,
    PERMISSION_KEYS.FULFILLMENT_READ,
    PERMISSION_KEYS.FULFILLMENT_COMPLETE,
    PERMISSION_KEYS.TRANSFER_ACCEPT,
    PERMISSION_KEYS.TRANSFER_READ,
    PERMISSION_KEYS.ORDERS_PUSH,
    PERMISSION_KEYS.ORDERS_CANCEL,
  ],
  procurement: [
    PERMISSION_KEYS.PROCUREMENT_READ,
    PERMISSION_KEYS.PROCUREMENT_CREATE,
    PERMISSION_KEYS.PROCUREMENT_PO_CANCEL,
  ],
  production: [
    PERMISSION_KEYS.PRODUCTION_READ,
    PERMISSION_KEYS.PRODUCTION_CREATE,
    PERMISSION_KEYS.TRANSFER_CREATE,
  ],
  payments: [
    PERMISSION_KEYS.PAYMENTS_CREATE,
    PERMISSION_KEYS.EXPENSES_CREATE,
    PERMISSION_KEYS.EXPENSES_READ,
    PERMISSION_KEYS.EXPENSES_APPROVE,
  ],
  credits: [
    PERMISSION_KEYS.CUSTOMERS_CREDIT_MANAGE,
    PERMISSION_KEYS.CUSTOMERS_LEDGER_READ,
    PERMISSION_KEYS.REPAYMENTS_CREATE,
  ],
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
  capabilities?: string[];
  requiresShift?: boolean;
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

export interface TenantShiftTimeRange {
  from: string;
  to: string;
}

export interface TenantShiftTimes {
  morning: TenantShiftTimeRange;
  evening: TenantShiftTimeRange;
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
    shiftTimes?: TenantShiftTimes;
  };
}

export interface TenantSettingsDto {
  settingsVersion: number;
  thresholds: TenantOperationsThresholds;
  credit: TenantOperationsCreditSettings;
  notifications: TenantOperationsNotifications;
  shiftTimes?: TenantShiftTimes;
  meta?: {
    customersAboveCeiling: number;
  };
}

export interface UpdateTenantSettingsDto {
  expectedVersion: number;
  thresholds?: TenantOperationsThresholds;
  credit?: TenantOperationsCreditSettings;
  notifications?: TenantOperationsNotifications;
  shiftTimes?: TenantShiftTimes;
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
export type StaffInvitationStatus = 'PENDING' | 'EXPIRED' | 'ACCEPTED' | 'REVOKED';

export interface StaffInvitationDto {
  id: string;
  tenantId: string;
  email: string;
  displayName: string;
  /** Owner-assigned sign-in username, applied to the account on acceptance. */
  username: string | null;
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
  /** Optional: 3-30 letters, digits, `_` or `.`; the staff member can then sign in with it. */
  username?: string;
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
  /** The invited person's name, as typed by whoever invited them. */
  displayName: string;
  /** They already have a verified account, so they log in instead of setting a password. */
  hasAccount: boolean;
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

// ---------------------------------------------------------------------------
// Operating workflows
// ---------------------------------------------------------------------------

export const MOVEMENT_TYPES = [
  'PROCUREMENT_RECEIPT',
  'PROCUREMENT_REVERSAL',
  'PRODUCTION_CONSUMPTION',
  'PRODUCTION_WASTE',
  'PRODUCTION_REVERSAL',
  'TRANSFER_ACCEPTED',
  'FULFILLMENT',
  'ADJUSTMENT',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const EXPENSE_CATEGORIES = [
  'FUEL',
  'REPAIRS',
  'TRANSPORT',
  'UTILITIES',
  'SUPPLIES',
  'WAGES',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Money in that is neither an order nor a repayment. */
export const INCOME_CATEGORIES = [
  'SCRAP_SALES',
  'SUPPLIER_REFUND',
  'OWNER_MONEY',
  'OTHER',
] as const;
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];
export const MONEY_METHODS = ['CASH', 'TRANSFER'] as const;
export type MoneyMethod = (typeof MONEY_METHODS)[number];

export type ExpenseStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'REVERSED';
export type ReceiptStatus = 'POSTED' | 'REVERSED';

/** Money and quantities are decimal strings with four places. */
export interface ProcurementReceiptDto {
  id: string;
  number: string;
  branchId: string;
  departmentId: string;
  supplierId: string;
  supplierReference: string;
  receivedOn: string;
  status: ReceiptStatus;
  totalAmount: string;
  currency: string;
  notes: string | null;
  reversesReceiptId: string | null;
  reversalReason: string | null;
  purchaseOrderId: string | null;
  shiftId: string | null;
  createdByMembershipId: string;
  createdAt: string;
  supplierName: string;
  createdByName: string;
  purchaseOrderNumber: string | null;
  lines: {
    id: string;
    itemId: string;
    itemName: string;
    uom: string;
    quantity: string;
    unitCost: string;
    lineTotal: string;
  }[];
}

export const PURCHASE_ORDER_STATUSES = [
  'OPEN',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
] as const;
export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export interface PurchaseOrderLineDto {
  id: string;
  itemId: string;
  itemName: string;
  uom: string;
  orderedQuantity: string;
  receivedQuantity: string;
  expectedUnitCost: string;
}

export interface PurchaseOrderReceiptSummaryDto {
  id: string;
  number: string;
  receivedOn: string;
  status: ReceiptStatus;
  totalAmount: string;
  currency: string;
}

export interface PurchaseOrderDto {
  id: string;
  number: string;
  branchId: string;
  departmentId: string;
  supplierId: string;
  status: PurchaseOrderStatus;
  expectedOn: string | null;
  notes: string | null;
  currency: string;
  cancelReason: string | null;
  cancelledAt: string | null;
  cancelledByMembershipId: string | null;
  version: number;
  createdByMembershipId: string;
  createdAt: string;
  supplierName: string;
  createdByName: string;
  /** Ordered quantities at the agreed costs. */
  totalAmount: string;
  lines: PurchaseOrderLineDto[];
  receipts?: PurchaseOrderReceiptSummaryDto[];
}

/** Purchasing in a period, and everything still owed by suppliers whatever its age. */
export interface PurchasingSummaryDto {
  currency: string;
  ordered: { count: number; amount: string };
  delivered: { count: number; amount: string };
  outstanding: { count: number; amount: string };
  /** Soonest first, at most 50. */
  toCome: {
    purchaseOrderId: string;
    number: string;
    supplierName: string;
    itemId: string;
    itemName: string;
    uom: string;
    quantity: string;
    expectedOn: string | null;
  }[];
}

export interface CreatePurchaseOrderRequest {
  supplierId: string;
  departmentId: string;
  expectedOn?: string;
  notes?: string;
  lines: { itemId: string; quantity: string; expectedUnitCost: string }[];
}

export interface CancelPurchaseOrderRequest {
  reason: string;
  expectedVersion: number;
}

export const ACTIVITY_TYPES = [
  'RECEIPT_POSTED',
  'RECEIPT_REVERSED',
  'CASH_RECORDED',
  'CASH_APPROVED',
  'CASH_REJECTED',
  'CASH_REVERSED',
  'PO_RAISED',
  'PO_CANCELLED',
  'COUNT_RECORDED',
  'STOCK_ADJUSTED',
  'SHIFT_OPENED',
  'HANDOVER_SUBMITTED',
  'HANDOVER_DISPUTED',
  'SHIFT_SEALED',
  'CASH_HANDED_OVER',
  'ORDER_TAKEN',
  'ORDER_SENT',
  'ORDER_CANCELLED',
  'PAYMENT_TAKEN',
  'PAYMENT_REVERSED',
  'REPAYMENT_TAKEN',
  'BATCH_RECORDED',
  'BATCH_SENT',
  'BATCH_REVERSED',
  'TRANSFER_ACCEPTED',
  'ORDER_FULFILLED',
  'INCOME_RECORDED',
  'INCOME_REVERSED',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface ActivityItemDto {
  id: string;
  type: ActivityType;
  occurredAt: string;
  title: string;
  actorName: string;
  departmentName: string;
  /** What it was for: a reason, a customer or a payee. */
  detail?: string;
  amount?: string;
  currency?: string;
  status: string;
  target: { kind: string; id: string };
}

export const SHIFT_STATUSES = [
  'OPEN',
  'DRAFT_HANDOVER',
  'AWAITING_INCOMING_SIGNOFF',
  'SEALED',
  'DISPUTED',
] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];

export interface ShiftCountInput {
  kind: 'CASH' | 'ITEM';
  itemId?: string;
  counted: string;
  currency?: string;
}

export interface ShiftCountDto {
  id: string;
  phase: 'OPENING' | 'CLOSING';
  kind: 'CASH' | 'ITEM';
  itemId: string | null;
  counted: string;
  currency: string | null;
}

export interface HandoverSignatureDto {
  id: string;
  membershipId: string;
  role: 'OUTGOING' | 'INCOMING';
  decision: 'SUBMITTED' | 'CO_SIGNED' | 'DISPUTED';
  comment: string | null;
  signedAt: string;
  signedByName?: string | null;
}

export interface ShiftDto {
  id: string;
  branchId: string;
  departmentId: string;
  status: ShiftStatus;
  openedByMembershipId: string;
  openedByName: string;
  openedAt: string;
  sealedAt: string | null;
  version: number;
  counts: ShiftCountDto[];
  signatures: HandoverSignatureDto[];
}

export const SHIFT_SLOTS = ['MORNING', 'EVENING'] as const;
export type ShiftSlot = (typeof SHIFT_SLOTS)[number];
/** Local times each slot runs, `HH:mm`. */
export const SHIFT_SLOT_TIMES: Record<ShiftSlot, { from: string; to: string }> = {
  MORNING: { from: '07:00', to: '17:00' },
  EVENING: { from: '17:00', to: '23:00' },
};

export interface ShiftAssignmentDto {
  id: string;
  branchId: string;
  departmentId: string;
  departmentName: string;
  membershipId: string;
  displayName: string;
  /** `YYYY-MM-DD` */
  date: string;
  slot: ShiftSlot;
}

export interface AssignShiftRequest {
  departmentId: string;
  membershipId: string;
  /** One or more days, each `YYYY-MM-DD`. */
  dates: string[];
  slot: ShiftSlot;
}

export interface AssignablePersonDto {
  membershipId: string;
  displayName: string;
}

/** A department and the shift open in it, if any. */
export interface DutyDto {
  departmentId: string;
  departmentName: string;
  departmentType: DepartmentType;
  branchId: string;
  branchName: string;
  shift: {
    id: string;
    status: ShiftStatus;
    openedByName: string;
    openedAt: string;
  } | null;
}

/** A closed shift, with what its count came to. */
export interface HandoverRowDto {
  shiftId: string;
  departmentId: string;
  departmentName: string;
  openedAt: string;
  sealedAt: string;
  handedOverByName: string;
  acceptedByName: string | null;
  explanation: string | null;
  lines: (ReconciliationLineDto & { uom: string | null })[];
}

export interface OpenShiftRequest {
  departmentId: string;
  counts: ShiftCountInput[];
}

/** Dispatch only. The count can't be changed afterwards; the expected figures show from then on. */
export interface SaveShiftCountRequest {
  counts: ShiftCountInput[];
  expectedVersion: number;
}

export interface DraftHandoverRequest {
  /** Left out by Dispatch, which has already saved its count. */
  counts?: ShiftCountInput[];
  explanation?: string;
  expectedVersion: number;
}

export interface CoSignRequest {
  decision: 'CO_SIGNED' | 'DISPUTED';
  comment?: string;
  /** The incoming lead's own count. When sent with `CO_SIGNED` it must equal the submitted one. */
  cashCounted?: string;
  /** The same for a department that counts stock: every item, as the incoming lead counted it. */
  counts?: ShiftCountInput[];
  expectedVersion: number;
}

/** Cash that left a shift's drawer. */
export interface ShiftOutflowDto {
  id: string;
  number: string;
  kind: ExpenseKind;
  category: ExpenseCategory;
  reason: string;
  payee: string | null;
  status: ExpenseStatus;
  amount: string;
  /** Handed to an owner or manager who has not confirmed it yet. */
  awaitingReceipt: boolean;
  createdAt: string;
}

/** One shift's drawer, derived from its recorded movements. Net of reversals. */
export interface ShiftCashDto {
  shiftId: string;
  currency: string;
  openingFloat: string;
  sales: string;
  repayments: string;
  /** Cash that is neither an order nor a repayment. */
  otherIncome: string;
  paidOut: string;
  /** Waiting for approval, so not yet taken off `expected`. */
  awaitingApproval: string;
  expected: string;
  transfers: string;
  onCredit: string;
  /** Still to pay on orders taken in this shift. */
  unpaidOrders: string;
  /** Spending above this waits for a manager. Zero means everything waits. */
  approvalLimit: string;
  outflows: ShiftOutflowDto[];
}

export interface ReconciliationLineDto {
  kind: 'CASH' | 'ITEM';
  itemId: string | null;
  label: string;
  currency: string | null;
  /** `null` while a blind count is still to be made. */
  expected: string | null;
  counted: string;
  variance: string | null;
}

export interface ShiftReconciliationDto {
  shiftId: string;
  status: ShiftStatus;
  lines: ReconciliationLineDto[];
  /** `null` while a blind count is still to be made. */
  hasVariance: boolean | null;
}

export const EXPENSE_KINDS = ['SPENDING', 'HANDOVER'] as const;
/** `HANDOVER` is cash given to a person, not spent. */
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];

/** Someone cash can be handed to, who then confirms they received it. */
export interface CashRecipientDto {
  membershipId: string;
  displayName: string;
  roleName: string;
}

export interface CashExpenseDto {
  id: string;
  number: string;
  branchId: string;
  departmentId: string;
  kind: ExpenseKind;
  method: MoneyMethod;
  recipientMembershipId: string | null;
  /** When the recipient confirmed they have the cash. */
  receivedAt: string | null;
  category: ExpenseCategory;
  amount: string;
  currency: string;
  reason: string;
  payee: string | null;
  reference: string | null;
  status: ExpenseStatus;
  decidedByMembershipId: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  reversesExpenseId: string | null;
  shiftId: string | null;
  version: number;
  createdByMembershipId: string;
  createdAt: string;
  /** Names are filled by `GET /expenses` only. */
  createdByName?: string | null;
  decidedByName?: string | null;
}

export interface CreateIncomeRequest {
  departmentId: string;
  category: IncomeCategory;
  method: MoneyMethod;
  amount: string;
  reason: string;
  payer?: string;
}

export interface CashReceiptDto {
  id: string;
  number: string;
  branchId: string;
  departmentId: string;
  category: IncomeCategory;
  method: MoneyMethod;
  /** Negative on a record that reverses another. */
  amount: string;
  currency: string;
  reason: string;
  payer: string | null;
  reversesReceiptId: string | null;
  createdByMembershipId: string;
  createdAt: string;
}

/** Follows Reception's cash from its opening float to the drawer. */
export interface CashTrailDto {
  openingFloat: string;
  cashTaken: string;
  paidOut: string;
  givenToSomeone: string;
  /** What the figures above leave in the drawer. */
  left: string;
}

export interface FinanceSummaryDto {
  currency: string;
  orderPayments: string;
  repayments: string;
  otherIncome: string;
  paidOut: string;
  net: string;
  /** Not counted in any figure above until someone approves it. */
  awaitingApproval: string;
  /** `null` when Reception had no shift in the period. */
  cashTrail: CashTrailDto | null;
}

export const FINANCE_SOURCES = ['ORDER', 'REPAYMENT', 'INCOME', 'SPENDING', 'HANDOVER'] as const;
export type FinanceSource = (typeof FINANCE_SOURCES)[number];

export interface FinanceMovementDto {
  id: string;
  source: FinanceSource;
  /** Money in is positive and money out negative. Cash handed to a person is neither. */
  amount: string;
  currency: string;
  method: MoneyMethod;
  /** The order, expense or income number. A repayment has none. */
  number: string | null;
  orderId: string | null;
  customerName: string | null;
  category: ExpenseCategory | IncomeCategory | null;
  /** What the money was for. On a reversal, what the record it takes back was for. */
  reason: string | null;
  /** Why this record takes back an earlier one. */
  reversalReason: string | null;
  /** Who it was paid to, received from or handed to. */
  party: string | null;
  bankReference: string | null;
  departmentName: string;
  recordedByMembershipId: string;
  recordedByName: string;
  /** Spending only; anything else is `APPROVED`. */
  status: ExpenseStatus;
  /** For deciding on spending. */
  version: number | null;
  /** This record takes back an earlier one. */
  reversal: boolean;
  reversible: boolean;
  /** Handed to a person who has not confirmed it. */
  awaitingReceipt: boolean;
  at: string;
}

export const WASTE_REASONS = ['BURNT', 'DROPPED', 'SPOILED', 'QUALITY_REJECT', 'OTHER'] as const;
export type WasteReason = (typeof WASTE_REASONS)[number];

export type BatchStatus = 'POSTED' | 'REVERSED';
export type TransferStatus = 'PENDING' | 'ACCEPTED' | 'ACCEPTED_WITH_DISCREPANCY' | 'CANCELLED';

/** Carries quantities only: production roles never see money. */
export interface ProductionBatchDto {
  id: string;
  number: string;
  branchId: string;
  departmentId: string;
  sourceDepartmentId: string;
  /** Where it was sent, once it has been. */
  destinationDepartmentId: string | null;
  status: BatchStatus;
  notes: string | null;
  /** Why the materials counted afterwards were not what should have been left. */
  differenceReason: string | null;
  reversalReason: string | null;
  shiftId: string | null;
  createdByMembershipId: string;
  createdByName: string;
  createdAt: string;
  /** `null` until the batch is sent to Dispatch. */
  transfer: {
    id: string;
    number: string;
    status: TransferStatus;
    sentAt: string;
    sentByName: string;
  } | null;
  materials: {
    itemId: string;
    itemName: string;
    uom: string;
    quantity: string;
    /** On record in the store straight after this batch. `null` when nobody counted. */
    expectedLeft: string | null;
    countedLeft: string | null;
  }[];
  outputs: {
    itemId: string;
    itemName: string;
    uom: string;
    quantity: string;
    expectedQuantity: string | null;
    yieldVariance: string | null;
    yieldVariancePercent: string | null;
    /** What Dispatch counted, once it accepted the batch. */
    acceptedQuantity: string | null;
  }[];
  waste: {
    itemId: string;
    itemName: string;
    uom: string;
    quantity: string;
    reason: WasteReason;
    note: string | null;
  }[];
}

/** Where a batch is on its way to Dispatch. */
export const BATCH_STAGES = [
  'NOT_SENT',
  'WAITING',
  'ACCEPTED',
  'ACCEPTED_WITH_DIFFERENCE',
  'REVERSED',
] as const;
export type BatchStage = (typeof BATCH_STAGES)[number];

/** Totals over the batches recorded since a moment, leaving out reversed ones. */
export interface ProductionSummaryDto {
  batches: number;
  sent: number;
  products: {
    itemId: string;
    itemName: string;
    uom: string;
    made: string;
    /** Over the batches that had an expectation; `null` when none did. */
    expected: string | null;
    difference: string | null;
  }[];
  waste: { itemId: string; itemName: string; uom: string; quantity: string }[];
}

/** Everything a production form can choose from. Names and quantities only, never prices. */
export interface ProductionOptionsDto {
  /** `reorderLevel` is the level to warn at, when one is set. */
  materials: { id: string; name: string; uom: string; reorderLevel: string | null }[];
  products: { id: string; name: string; uom: string }[];
  stores: { id: string; name: string }[];
  dispatch: { id: string; name: string }[];
  /** Materials on hand in each store. A material that is missing has none. */
  stock: { departmentId: string; itemId: string; quantity: string }[];
}

/** A transfer awaiting a blind count: the quantities sent are deliberately absent. */
export interface TransferForDispatchDto {
  id: string;
  number: string;
  status: TransferStatus;
  destinationDepartmentId: string;
  createdAt: string;
  batchNumber: string;
  sentByName: string;
  lines: {
    id: string;
    itemId: string;
    itemName: string;
    uom: string;
    /** The count already recorded for this line. It differed, so it can only be explained. */
    lockedQuantity: string | null;
  }[];
}

export interface AcceptedTransferDto {
  id: string;
  number: string;
  status: TransferStatus;
  destinationDepartmentId: string;
  discrepancyReason: string | null;
  lines: {
    id: string;
    itemId: string;
    submittedQuantity: string;
    acceptedQuantity: string;
    discrepancyQuantity: string;
  }[];
}

/** A transfer Dispatch has counted, with how far the count was from what was sent. */
export interface AcceptedTransferRowDto {
  id: string;
  number: string;
  status: TransferStatus;
  batchNumber: string;
  acceptedAt: string;
  acceptedByName: string;
  discrepancyReason: string | null;
  lines: {
    itemId: string;
    itemName: string;
    uom: string;
    acceptedQuantity: string;
    discrepancyQuantity: string;
  }[];
}

export const INCIDENT_TYPES = [
  'TRANSFER_DISCREPANCY',
  'MATERIAL_DIFFERENCE',
  'DEBT_CEILING_BREACH',
  'SHIFT_DIFFERENCE',
  'OPENING_DIFFERENCE',
  'YIELD_SHORTFALL',
] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];
export type IncidentSeverity = 'LOW' | 'MEDIUM' | 'HIGH';
export interface IncidentDto {
  id: string;
  type: IncidentType;
  severity: IncidentSeverity;
  branchId: string;
  departmentId: string;
  subjectType: string;
  subjectId: string;
  summary: Record<string, unknown>;
  status: 'OPEN';
  createdAt: string;
  departmentName: string;
  /** The transfer, batch or order it is about. A shift has none. */
  number: string | null;
  batchId: string | null;
  batchNumber: string | null;
  /** What did not match. `itemId` is `null` for cash. */
  lines: {
    itemId: string | null;
    label: string;
    uom: string | null;
    expected: string;
    counted: string;
  }[];
  reason: string | null;
  /** Who made the batch, for a batch or its transfer. */
  madeByName: string | null;
  /** Who counted, for a transfer or a shift. */
  countedByName: string | null;
  /** Credit limits only. */
  customerName: string | null;
}

export const TENDER_TYPES = ['CASH', 'TRANSFER', 'DEBT'] as const;
export type TenderType = (typeof TENDER_TYPES)[number];
export const ORDER_STATUSES = [
  'PENDING_SETTLEMENT',
  'PAID_PENDING_DISPATCH',
  'CREDIT_APPROVED_PENDING_DISPATCH',
  'PUSHED',
  'FULFILLED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export type PaymentStatus = 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CREDIT_OUTSTANDING';
export type LedgerEntryType = 'DEBT_CHARGE' | 'REPAYMENT' | 'REVERSAL';

/** For Reception and managers only: it carries money. Dispatch gets `FulfillmentOrderDto`. */
export interface OrderDto {
  id: string;
  number: string;
  branchId: string;
  departmentId: string;
  customerId: string | null;
  customerName: string | null;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  currency: string;
  totalAmount: string;
  paidAmount: string;
  items: { itemId: string; name: string; quantity: string; unitPrice: string; lineTotal: string }[];
  payments: {
    id: string;
    tenderType: TenderType;
    amount: string;
    bankReference: string | null;
    reversesPaymentId: string | null;
    createdAt: string;
    /** From `GET /orders/:id` only. */
    createdByName?: string | null;
  }[];
  dispatchDepartmentId: string | null;
  pushedAt: string | null;
  fulfilledAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  shiftId: string | null;
  createdByMembershipId: string;
  createdAt: string;
  /** Names below come only from `GET /orders/:id`. */
  departmentName?: string | null;
  dispatchDepartmentName?: string | null;
  createdByName?: string | null;
  pushedByName?: string | null;
  fulfilledByName?: string | null;
  cancelledByName?: string | null;
}

export interface DebtAgingDto {
  days0to7: string;
  days8to14: string;
  days15to30: string;
  over30: string;
}

export interface CustomerLedgerDto {
  balance: string;
  /** Still to pay on orders already sent to Dispatch. Counts against the credit limit. */
  unpaidSentOrders: string;
  aging: DebtAgingDto;
  data: {
    id: string;
    entryType: LedgerEntryType;
    amount: string;
    currency: string;
    orderId: string | null;
    orderNumber: string | null;
    paymentId: string | null;
    /** How a repayment was made. */
    tenderType: TenderType | null;
    runningBalance: string;
    createdAt: string;
  }[];
  page: { limit: number; nextCursor: string | null };
}

/** A customer who owes money or has unpaid orders out. */
export interface CreditAccountDto {
  customerId: string;
  displayName: string;
  creditCeiling: string;
  currency: string;
  balance: string;
  unpaidSentOrders: string;
  oldestUnpaid: { orderId: string | null; orderNumber: string | null; createdAt: string } | null;
}
export interface CreditAccountsDto {
  aging: DebtAgingDto;
  total: string;
  accounts: CreditAccountDto[];
}

export interface RepaymentDto {
  paymentId: string;
  customerId: string;
  amount: string;
  tenderType: 'CASH' | 'TRANSFER';
  balance: string;
}

/** Dispatch's view of an order: quantities and a name, no money and no contact details. */
export interface FulfillmentOrderDto {
  id: string;
  number: string;
  status: OrderStatus;
  customerName: string | null;
  dispatchDepartmentId: string;
  pushedAt: string;
  fulfilledAt: string | null;
  /** `onHand` is what the order's dispatch department holds now. */
  items: { itemId: string; name: string; uom: string; quantity: string; onHand: string }[];
}

/** What Dispatch did since a moment, and what is still waiting. */
export interface FulfillmentSummaryDto {
  batchesAccepted: number;
  ordersFulfilled: number;
  ordersWaiting: number;
}

/** The latest movement of an item in a department. */
export interface StockChangeDto {
  movementType: MovementType;
  /** The number of the record behind it, such as `ORD-000143`. */
  sourceNumber: string | null;
  at: string;
}

export interface InventoryBalanceDto {
  departmentId: string;
  departmentName: string;
  itemId: string;
  itemName: string;
  itemType: string;
  uom: string;
  quantity: string;
  /** The level to warn at, when one is set. */
  reorderLevel: string | null;
  low: boolean;
  lastChange: StockChangeDto | null;
}

export interface InventoryMovementDto {
  id: string;
  departmentId: string;
  itemId: string;
  uom: string;
  quantityDelta: string;
  movementType: MovementType;
  sourceType: string;
  sourceId: string;
  createdByMembershipId: string;
  createdAt: string;
}

/** One movement of an item in a department, with what was left after it. */
export interface StockHistoryRowDto {
  id: string;
  movementType: MovementType;
  sourceNumber: string | null;
  quantityDelta: string;
  balance: string;
  createdByName: string;
  createdAt: string;
}

export interface AvailabilityDto {
  departments: { id: string; name: string }[];
  items: { departmentId: string; itemId: string; name: string; uom: string; quantity: string }[];
}

export interface StockCountDto {
  id: string;
  number: string;
  departmentId: string;
  note: string | null;
  shiftId: string | null;
  createdByMembershipId: string;
  createdAt: string;
  lines: {
    itemId: string;
    countedQuantity: string;
    expectedQuantity: string;
    varianceQuantity: string;
  }[];
}

export interface InventoryAdjustmentDto {
  id: string;
  number: string;
  departmentId: string;
  itemId: string;
  quantity: string;
  reason: string;
  countId: string | null;
  createdAt: string;
}

/** A page of an append-only history, continued with an opaque cursor. */
export interface KeysetPage<T> {
  data: T[];
  page: { limit: number; nextCursor: string | null };
}

export * from './currency.js';
export * from './order-progress.js';
