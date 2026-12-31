/**
 * @file Type definitions and contracts for the Cadence Client Admin Dashboard.
 */

import type { DepartmentType, SubscriptionTier } from '@repo/shared';

/**
 * Operational modules available across the Cadence platform.
 */
export type OperationalModuleKey =
  'inventory' | 'sales' | 'orders' | 'procurement' | 'production' | 'payments' | 'credits';

/**
 * Client business organization profile.
 */
export interface ClientBusinessProfile {
  id: string;
  name: string;
  logoUrl?: string;
  email: string;
  phone: string;
  address: string;
  businessType: string;
  registrationNumber?: string;
  approvedFields?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Tenant subscription snapshot resolved for the business workspace.
 */
export interface BusinessSubscriptionSnapshot {
  planId: string;
  planName: string;
  tier: SubscriptionTier;
  status: 'active' | 'trialing' | 'past_due' | 'suspended' | 'canceled' | 'unknown';
  currentPeriodEnd: string;
  /** Limits are `null` when the server sends no entitlements; never guessed. */
  maxBranches: number | null;
  maxStaff: number | null;
  maxDepartments: number | null;
  enabledModules: OperationalModuleKey[] | null;
  isMultiBranchSupported: boolean | null;
  usage?: { branches: number; departments: number; staff: number };
}

/**
 * Branch location belonging to a client business.
 */
export interface ClientBranch {
  id: string;
  businessId: string;
  name: string;
  code: string;
  address: string;
  contactEmail: string;
  contactPhone: string;
  managerName?: string;
  managerId?: string;
  status: 'active' | 'inactive';
  timezone: string;
  managerMembershipId: string | null;
  isPrimary?: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Dynamic department within a business.
 */
export interface ClientDepartment {
  id: string;
  businessId: string;
  branchId?: string;
  code?: string;
  type?: DepartmentType;
  capabilities?: string[];
  requiresShift?: boolean;
  name: string;
  description: string;
  managerName?: string;
  managerId?: string;
  status: 'active' | 'inactive';
  staffCount: number;
  createdAt: string;
  updatedAt: string;
}

/**
 * Specific operational duty assigned within a department.
 */
export interface DepartmentDuty {
  id: string;
  title: string;
  description: string;
  assignedRoleIds: string[];
  assignedStaffIds: string[];
}

/**
 * Granular configuration for a department.
 */
export interface ClientDepartmentConfig {
  departmentId: string;
  businessId: string;
  duties: DepartmentDuty[];
  enabledModules: OperationalModuleKey[];
  availableActions: ('create' | 'view' | 'edit' | 'approve' | 'delete')[];
  recordTypes: string[];
  permissionRules: {
    canCrossBranchView: boolean;
    requireShiftActive: boolean;
  };
  updatedAt: string;
}

/**
 * Staff member in a business workspace.
 */
export interface ClientStaffMember {
  /** Every branch the membership is scoped to. */
  branchIds: string[];
  /** Every department the membership is scoped to. */
  departmentIds: string[];
  id: string;
  businessId: string;
  staffId: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl?: string;
  departmentId: string;
  departmentName: string;
  roleId: string;
  roleName: string;
  lastSignInAt?: string | null;
  branchId?: string;
  branchName?: string;
  status: 'active' | 'inactive';
  createdAt: string;
  lastActive?: string;
}

/**
 * Granular business role with assigned permissions.
 */
export interface ClientRole {
  id: string;
  businessId: string;
  name: string;
  code: string;
  baseRoleKey?: string;
  description: string;
  isSystem: boolean;
  status: 'active' | 'inactive';
  permissions: string[];
  departmentIds?: string[];
  staffCount: number;
  createdAt: string;
}

/**
 * Shift definition within a business.
 */
export interface ClientShift {
  id: string;
  businessId: string;
  name: string;
  shiftType: 'day' | 'evening' | 'night' | 'custom';
  startTime: string; // HH:mm format
  endTime: string; // HH:mm format
  assignedDepartmentId: string;
  assignedBranchId?: string;
  assignedStaffIds: string[];
  shiftDays: ('mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun')[];
  rotationPattern: 'fixed' | 'weekly_rotation' | 'biweekly_rotation';
  status: 'active' | 'inactive';
  createdAt: string;
}

/**
 * Shift scheduling conflict descriptor.
 */
export interface ShiftConflict {
  type: 'time_overlap' | 'duplicate_staff' | 'invalid_time_range';
  message: string;
  staffId?: string;
  staffName?: string;
  conflictingShiftId?: string;
  conflictingShiftName?: string;
}

/**
 * Summary metrics displayed on the Business Dashboard Overview.
 */
export interface BusinessPerformanceOverview {
  totalOrdersCount: number;
  totalOrdersAmount: number;
  totalSalesAmount: number;
  inventoryAlertsCount: number;
  totalStockBatches: number;
  activeBatchesCount: number;
  completedBatchesToday: number;
  procurementPendingCount: number;
  procurementPendingAmount: number;
  outstandingCreditsCount: number;
  outstandingCreditsAmount: number;
  currency: string;
}

/**
 * Business activity audit record parsed from the safe `/api/v1/audit-events` DTO.
 * `action` and `subjectType` drive plain-language copy and are never rendered raw.
 */
export interface BusinessActivityRecord {
  id: string;
  businessId: string;
  action: string;
  subjectType: string;
  /** Allowlisted, human-readable context (names, codes, counts). */
  summary: Record<string, string | number>;
  /** Same-tenant member display name; null for system or provider events. */
  actorName: string | null;
  /** ISO-8601 timestamp. */
  timestamp: string;
}

/**
 * Business workspace preferences & configuration.
 */
export interface BusinessSettings {
  businessId: string;
  general: {
    businessDisplayName: string;
    operatingHoursStart: string;
    operatingHoursEnd: string;
    autoSealShifts: boolean;
  };
  localization: {
    currency: string;
    timeZone: string;
    dateFormat: string;
    timeFormat: '12h' | '24h';
  };
  workspace: {
    requireBranchSelection: boolean;
    allowCrossBranchTransfers: boolean;
  };
  notifications: {
    emailAlertsEnabled: boolean;
    smsAlertsEnabled: boolean;
    lowStockThresholdPercent: number;
    dailyDigestEmail: string;
  };
  security: {
    sessionTimeoutMinutes: number;
    enforceTwoFactor: boolean;
    passwordExpirationDays: number;
  };
}
