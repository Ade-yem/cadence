/**
 * @file Client Admin permission keys, definitions, and resolution utilities.
 */

import { PERMISSION_KEYS } from '@repo/shared';
import type { AuthenticatedActor } from '../../components/layout/types';
import type { BusinessSubscriptionSnapshot, OperationalModuleKey } from './types';

/**
 * Granular permission keys supported within the Client Business Workspace.
 */
export const CLIENT_PERMISSIONS = {
  // Workspace & Profile
  OVERVIEW_VIEW: 'business:overview:view',
  PROFILE_VIEW: 'business:profile:view',
  PROFILE_EDIT: 'business:profile:edit',

  // Branches
  BRANCHES_VIEW: 'branches:view',
  BRANCHES_MANAGE: 'branches:manage',

  // Departments
  DEPARTMENTS_VIEW: 'departments:view',
  DEPARTMENTS_MANAGE: 'departments:manage',
  DEPARTMENTS_CONFIG_VIEW: 'departments:config:view',
  DEPARTMENTS_CONFIG_MANAGE: 'departments:config:manage',

  // Staff
  STAFF_VIEW: 'staff:view',
  STAFF_MANAGE: 'staff:manage',

  // Roles & Access
  ROLES_VIEW: 'roles:view',
  ROLES_MANAGE: 'roles:manage',

  // Shifts
  SHIFTS_VIEW: 'shifts:view',
  SHIFTS_MANAGE: 'shifts:manage',

  // Operations
  INVENTORY_VIEW: 'operations:inventory:view',
  INVENTORY_MANAGE: 'operations:inventory:manage',
  SALES_VIEW: 'operations:sales:view',
  SALES_MANAGE: 'operations:sales:manage',
  ORDERS_VIEW: 'operations:orders:view',
  ORDERS_MANAGE: 'operations:orders:manage',
  PROCUREMENT_VIEW: 'operations:procurement:view',
  PROCUREMENT_MANAGE: 'operations:procurement:manage',
  PRODUCTION_VIEW: 'operations:production:view',
  PRODUCTION_MANAGE: 'operations:production:manage',
  PAYMENTS_VIEW: 'operations:payments:view',
  PAYMENTS_MANAGE: 'operations:payments:manage',
  CREDITS_VIEW: 'operations:credits:view',
  CREDITS_MANAGE: 'operations:credits:manage',

  // Reports
  REPORTS_VIEW: 'reports:view',
  REPORTS_EXPORT: 'reports:export',

  // Settings
  SETTINGS_VIEW: 'settings:view',
  SETTINGS_MANAGE: 'settings:manage',
} as const;

export type ClientPermissionKey = (typeof CLIENT_PERMISSIONS)[keyof typeof CLIENT_PERMISSIONS];

/**
 * Maps operational module keys to their respective viewing permission.
 */
export const MODULE_VIEW_PERMISSIONS: Record<OperationalModuleKey, ClientPermissionKey> = {
  inventory: CLIENT_PERMISSIONS.INVENTORY_VIEW,
  sales: CLIENT_PERMISSIONS.SALES_VIEW,
  orders: CLIENT_PERMISSIONS.ORDERS_VIEW,
  procurement: CLIENT_PERMISSIONS.PROCUREMENT_VIEW,
  production: CLIENT_PERMISSIONS.PRODUCTION_VIEW,
  payments: CLIENT_PERMISSIONS.PAYMENTS_VIEW,
  credits: CLIENT_PERMISSIONS.CREDITS_VIEW,
};

/**
 * Canonical backend permission keys (from `GET /api/v1/me` & `GET /api/v1/permissions`)
 * that satisfy each Client Admin UI permission check.
 */
export const BACKEND_PERMISSION_ALIASES: Record<string, readonly string[]> = {
  [CLIENT_PERMISSIONS.OVERVIEW_VIEW]: [
    PERMISSION_KEYS.TENANT_READ,
    PERMISSION_KEYS.BRANCHES_READ,
    PERMISSION_KEYS.DEPARTMENTS_READ,
    PERMISSION_KEYS.STAFF_READ,
  ],
  [CLIENT_PERMISSIONS.PROFILE_VIEW]: [PERMISSION_KEYS.TENANT_READ],
  [CLIENT_PERMISSIONS.PROFILE_EDIT]: [PERMISSION_KEYS.TENANT_UPDATE],
  [CLIENT_PERMISSIONS.BRANCHES_VIEW]: [PERMISSION_KEYS.BRANCHES_READ],
  [CLIENT_PERMISSIONS.BRANCHES_MANAGE]: [PERMISSION_KEYS.BRANCHES_MANAGE],
  [CLIENT_PERMISSIONS.DEPARTMENTS_VIEW]: [PERMISSION_KEYS.DEPARTMENTS_READ],
  [CLIENT_PERMISSIONS.DEPARTMENTS_MANAGE]: [PERMISSION_KEYS.DEPARTMENTS_MANAGE],
  [CLIENT_PERMISSIONS.DEPARTMENTS_CONFIG_VIEW]: [PERMISSION_KEYS.DEPARTMENTS_READ],
  [CLIENT_PERMISSIONS.DEPARTMENTS_CONFIG_MANAGE]: [PERMISSION_KEYS.DEPARTMENTS_MANAGE],
  [CLIENT_PERMISSIONS.STAFF_VIEW]: [PERMISSION_KEYS.STAFF_READ],
  [CLIENT_PERMISSIONS.STAFF_MANAGE]: [PERMISSION_KEYS.STAFF_MANAGE],
  [CLIENT_PERMISSIONS.ROLES_VIEW]: [PERMISSION_KEYS.ROLES_READ],
  [CLIENT_PERMISSIONS.ROLES_MANAGE]: [PERMISSION_KEYS.ROLES_MANAGE],
  [CLIENT_PERMISSIONS.SHIFTS_VIEW]: [
    PERMISSION_KEYS.SHIFTS_READ,
    PERMISSION_KEYS.DEPARTMENTS_READ,
    PERMISSION_KEYS.STAFF_READ,
  ],
  [CLIENT_PERMISSIONS.SHIFTS_MANAGE]: [
    PERMISSION_KEYS.SHIFTS_OPEN,
    PERMISSION_KEYS.SHIFTS_SEAL,
    PERMISSION_KEYS.STAFF_MANAGE,
  ],
  [CLIENT_PERMISSIONS.INVENTORY_VIEW]: [
    PERMISSION_KEYS.INVENTORY_RAW_READ,
    PERMISSION_KEYS.INVENTORY_READ,
  ],
  [CLIENT_PERMISSIONS.INVENTORY_MANAGE]: [PERMISSION_KEYS.ITEMS_MANAGE],
  [CLIENT_PERMISSIONS.PROCUREMENT_VIEW]: [PERMISSION_KEYS.PROCUREMENT_READ],
  [CLIENT_PERMISSIONS.PROCUREMENT_MANAGE]: [
    PERMISSION_KEYS.PROCUREMENT_CREATE,
    PERMISSION_KEYS.SUPPLIERS_MANAGE,
  ],
  [CLIENT_PERMISSIONS.PRODUCTION_VIEW]: [PERMISSION_KEYS.PRODUCTION_READ],
  [CLIENT_PERMISSIONS.PRODUCTION_MANAGE]: [PERMISSION_KEYS.PRODUCTION_CREATE],
  [CLIENT_PERMISSIONS.ORDERS_VIEW]: [PERMISSION_KEYS.ORDERS_READ],
  [CLIENT_PERMISSIONS.SALES_VIEW]: [PERMISSION_KEYS.ORDERS_READ],
  [CLIENT_PERMISSIONS.CREDITS_VIEW]: [PERMISSION_KEYS.CUSTOMERS_LEDGER_READ],
  [CLIENT_PERMISSIONS.ORDERS_MANAGE]: [
    PERMISSION_KEYS.ORDERS_CREATE,
    PERMISSION_KEYS.CUSTOMERS_MANAGE,
  ],
  [CLIENT_PERMISSIONS.PAYMENTS_VIEW]: [PERMISSION_KEYS.EXPENSES_READ],
  [CLIENT_PERMISSIONS.PAYMENTS_MANAGE]: [
    PERMISSION_KEYS.PAYMENTS_CREATE,
    PERMISSION_KEYS.EXPENSES_CREATE,
  ],
  [CLIENT_PERMISSIONS.REPORTS_VIEW]: [
    PERMISSION_KEYS.AUDIT_READ,
    PERMISSION_KEYS.RECONCILIATION_READ,
  ],
  [CLIENT_PERMISSIONS.REPORTS_EXPORT]: [PERMISSION_KEYS.AUDIT_READ],
  [CLIENT_PERMISSIONS.SETTINGS_VIEW]: [PERMISSION_KEYS.SETTINGS_READ],
  [CLIENT_PERMISSIONS.SETTINGS_MANAGE]: [PERMISSION_KEYS.SETTINGS_MANAGE],
};

/**
 * @description Evaluates whether an authenticated actor possesses a specific client admin permission
 * or any canonical backend permission key mapped to it.
 * @param {AuthenticatedActor | undefined} actor - Authenticated actor record.
 * @param {string} permission - Target permission to check.
 * @returns {boolean} True if the actor holds the permission.
 * @example
 * ```ts
 * const canEdit = hasClientPermission(actor, CLIENT_PERMISSIONS.PROFILE_EDIT);
 * ```
 */
export function hasClientPermission(
  actor: AuthenticatedActor | undefined,
  permission: string
): boolean {
  if (!actor || !actor.permissions) {
    return false;
  }
  const permSet = new Set(actor.permissions);
  if (permSet.has(permission)) {
    return true;
  }
  const aliases = BACKEND_PERMISSION_ALIASES[permission];
  return aliases ? aliases.some((alias) => permSet.has(alias)) : false;
}

/**
 * @description Evaluates whether an authenticated actor holds all specified permissions.
 * @param {AuthenticatedActor | undefined} actor - Authenticated actor record.
 * @param {readonly string[]} permissions - Required permissions list.
 * @returns {boolean} True if all permissions are held.
 * @example
 * ```ts
 * const authorized = hasAllClientPermissions(actor, [CLIENT_PERMISSIONS.STAFF_VIEW, CLIENT_PERMISSIONS.STAFF_MANAGE]);
 * ```
 */
export function hasAllClientPermissions(
  actor: AuthenticatedActor | undefined,
  permissions: readonly string[]
): boolean {
  if (!actor || !actor.permissions) {
    return false;
  }
  return permissions.every((p) => hasClientPermission(actor, p));
}

/**
 * @description Checks whether an operational module is included in the business's current subscription.
 * @param {BusinessSubscriptionSnapshot | undefined} subscription - Business subscription snapshot.
 * @param {OperationalModuleKey} moduleKey - Operational module key.
 * @returns {boolean} True if the module is enabled by subscription.
 * @example
 * ```ts
 * const enabled = isModuleSubscribed(subscription, 'production');
 * ```
 */
export function isModuleSubscribed(
  subscription: BusinessSubscriptionSnapshot | undefined,
  moduleKey: OperationalModuleKey
): boolean {
  if (!subscription || !subscription.enabledModules) {
    return false;
  }
  return subscription.enabledModules.includes(moduleKey);
}

/**
 * @description Checks whether multi-branch management is supported under the current subscription plan.
 * @param {BusinessSubscriptionSnapshot | undefined} subscription - Business subscription snapshot.
 * @returns {boolean} True if multi-branch is supported.
 * @example
 * ```ts
 * const canManageBranches = isMultiBranchSupported(subscription);
 * ```
 */
export function isMultiBranchSupported(
  subscription: BusinessSubscriptionSnapshot | undefined
): boolean {
  if (!subscription) {
    return false;
  }
  return Boolean(subscription.isMultiBranchSupported) && (subscription.maxBranches ?? 0) > 1;
}

/**
 * Permissions that grant entry into the Business Admin area (`/business/*`).
 * Floor staff roles hold read-only context keys such as `tenant:read`, `branches:read`,
 * and `departments:read`, which must not by themselves unlock the admin shell.
 */
const ADMIN_AREA_PERMISSIONS: readonly string[] = [
  CLIENT_PERMISSIONS.PROFILE_EDIT,
  CLIENT_PERMISSIONS.BRANCHES_MANAGE,
  CLIENT_PERMISSIONS.DEPARTMENTS_MANAGE,
  CLIENT_PERMISSIONS.STAFF_VIEW,
  CLIENT_PERMISSIONS.ROLES_VIEW,
  CLIENT_PERMISSIONS.REPORTS_VIEW,
  CLIENT_PERMISSIONS.SETTINGS_VIEW,
  PERMISSION_KEYS.SUBSCRIPTION_READ,
];

/**
 * @description Determines whether an authenticated actor holds at least one administrative
 * permission required to enter the Business Admin area (`/business/*`).
 * @param {AuthenticatedActor | undefined} actor - Authenticated actor record resolved from session.
 * @returns {boolean} True when the actor may enter the Business Admin shell.
 */
export function canAccessBusinessAdmin(actor: AuthenticatedActor | undefined): boolean {
  return ADMIN_AREA_PERMISSIONS.some((permission) => hasClientPermission(actor, permission));
}
