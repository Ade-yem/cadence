/**
 * @file Dynamic navigation configuration generator for Cadence Client Admin Dashboard,
 * filtering sections by subscription features, branch limits, and user permissions.
 */

import { PERMISSION_KEYS } from '@repo/shared';
import type { LayoutNavGroup, LayoutNavItem } from '../../../components/layout/types';
import type { BusinessSubscriptionSnapshot, OperationalModuleKey } from '../types';
import { CLIENT_PERMISSIONS, hasAllClientPermissions } from '../permissions';

export interface DynamicNavOptions {
  subscription: BusinessSubscriptionSnapshot | undefined;
  permissions: readonly string[];
  unreadNotificationsCount?: number;
  /** Modules from `/me`; when given they take precedence over the subscription summary. */
  enabledModules?: readonly string[];
}

/**
 * Metadata descriptor for an operational navigation item.
 */
interface OperationalNavSpec {
  key: OperationalModuleKey;
  label: string;
  path: string;
  icon: string;
  requiredPermission: string;
}

const ALL_OPERATIONAL_MODULES: OperationalNavSpec[] = [
  {
    key: 'inventory',
    label: 'Inventory',
    path: '/business/operations/inventory',
    icon: 'Package',
    requiredPermission: CLIENT_PERMISSIONS.INVENTORY_VIEW,
  },
  {
    key: 'orders',
    label: 'Orders',
    path: '/business/operations/orders',
    icon: 'ShoppingCart',
    requiredPermission: CLIENT_PERMISSIONS.ORDERS_VIEW,
  },
  {
    key: 'procurement',
    label: 'Procurement',
    path: '/business/operations/procurement',
    icon: 'Truck',
    requiredPermission: CLIENT_PERMISSIONS.PROCUREMENT_VIEW,
  },
  {
    key: 'production',
    label: 'Production',
    path: '/business/operations/production',
    icon: 'Flame',
    requiredPermission: CLIENT_PERMISSIONS.PRODUCTION_VIEW,
  },
  {
    key: 'payments',
    label: 'Expenses',
    path: '/business/operations/expenses',
    icon: 'CreditCard',
    requiredPermission: CLIENT_PERMISSIONS.PAYMENTS_VIEW,
  },
  {
    key: 'credits',
    label: 'Credits',
    path: '/business/operations/credits',
    icon: 'Wallet',
    requiredPermission: CLIENT_PERMISSIONS.CREDITS_VIEW,
  },
];

/**
 * @description Generates client business navigation groups dynamically based on subscription features and user permissions.
 * @param {DynamicNavOptions} options - Active subscription, permissions, and badge metrics.
 * @returns {LayoutNavGroup[]} Dynamically filtered navigation groups.
 */
export function getClientAdminNavGroups({
  subscription,
  permissions,
  enabledModules,
}: DynamicNavOptions): LayoutNavGroup[] {
  const modules = enabledModules ?? subscription?.enabledModules;
  const actorLike = {
    id: '',
    fullName: '',
    email: '',
    designation: '',
    permissions: [...permissions],
  };

  // 1. Workspace Group
  const workspaceItems: LayoutNavItem[] = [
    {
      label: 'Overview',
      path: '/business/dashboard',
      icon: 'LayoutDashboard',
      requiredPermissions: [CLIENT_PERMISSIONS.OVERVIEW_VIEW],
      end: true,
    },
    {
      label: 'Business Profile',
      path: '/business/profile',
      icon: 'Building2',
      requiredPermissions: [CLIENT_PERMISSIONS.PROFILE_VIEW],
    },
    {
      label: 'Your profile',
      path: '/business/me',
      icon: 'User',
      requiredPermissions: [],
    },
    {
      label: 'Subscriptions',
      path: '/business/subscriptions',
      icon: 'CreditCard',
      requiredPermissions: [PERMISSION_KEYS.SUBSCRIPTION_READ],
    },
  ];

  // Only show Branches when multi-branch is supported under the subscription (or when subscription is not yet loaded)
  if (
    !subscription ||
    subscription.isMultiBranchSupported === null ||
    (subscription.isMultiBranchSupported && (subscription.maxBranches ?? 2) > 1)
  ) {
    workspaceItems.push({
      label: 'Branches',
      path: '/business/branches',
      icon: 'Store',
      requiredPermissions: [CLIENT_PERMISSIONS.BRANCHES_VIEW],
    });
  }

  // 2. Business Structure Group
  const structureItems: LayoutNavItem[] = [
    {
      label: 'Departments',
      path: '/business/departments',
      icon: 'FolderTree',
      requiredPermissions: [CLIENT_PERMISSIONS.DEPARTMENTS_VIEW],
    },
    {
      label: 'Staff',
      path: '/business/staff',
      icon: 'Users',
      requiredPermissions: [CLIENT_PERMISSIONS.STAFF_VIEW],
    },
    {
      label: 'Roles & Permissions',
      path: '/business/roles',
      icon: 'ShieldCheck',
      requiredPermissions: [CLIENT_PERMISSIONS.ROLES_VIEW],
    },
    {
      label: 'Shift Scheduling',
      path: '/business/shifts',
      icon: 'CalendarClock',
      requiredPermissions: [CLIENT_PERMISSIONS.SHIFTS_VIEW],
    },
  ];

  // 3. Operations Group (strictly filtered by subscription features when loaded)
  const operationItems: LayoutNavItem[] = ALL_OPERATIONAL_MODULES.filter((mod) =>
    modules ? modules.includes(mod.key) : true
  ).map((mod) => ({
    label: mod.label,
    path: mod.path,
    icon: mod.icon,
    requiredPermissions: [mod.requiredPermission],
  }));

  // 4. Management Group
  const managementItems: LayoutNavItem[] = [
    {
      label: 'Catalogue',
      path: '/business/operations/catalogue',
      icon: 'BookOpen',
      requiredPermissions: [CLIENT_PERMISSIONS.INVENTORY_VIEW],
    },
    {
      label: 'Logs',
      path: '/business/logs',
      icon: 'ScrollText',
      requiredPermissions: [CLIENT_PERMISSIONS.REPORTS_VIEW],
    },
    {
      label: 'Reports & History',
      path: '/business/reports',
      icon: 'FileBarChart',
      requiredPermissions: [CLIENT_PERMISSIONS.REPORTS_VIEW],
    },
    {
      label: 'Settings',
      path: '/business/settings',
      icon: 'Settings',
      requiredPermissions: [CLIENT_PERMISSIONS.SETTINGS_VIEW],
    },
  ];

  const pick = (items: LayoutNavItem[], ...paths: string[]) =>
    paths.flatMap((path) => items.find((item) => item.path === `/business/${path}`) ?? []);
  const rawGroups: LayoutNavGroup[] = [
    { groupTitle: '', items: pick(workspaceItems, 'dashboard') },
    {
      groupTitle: 'Operations',
      items: [
        ...pick(
          operationItems,
          'operations/orders',
          'operations/inventory',
          'operations/procurement',
          'operations/production',
          'operations/expenses',
          'operations/credits'
        ),
        ...pick(structureItems, 'shifts'),
        ...pick(managementItems, 'logs', 'reports'),
      ],
    },
    {
      groupTitle: 'Set up',
      items: [
        ...pick(managementItems, 'operations/catalogue'),
        ...pick(structureItems, 'staff', 'roles', 'departments'),
        ...pick(workspaceItems, 'branches'),
      ],
    },
    {
      groupTitle: 'Business',
      items: [
        ...pick(workspaceItems, 'me', 'profile'),
        ...pick(managementItems, 'settings'),
        ...pick(workspaceItems, 'subscriptions'),
      ],
    },
  ];

  // Filter items by resolved user permissions
  return rawGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.requiredPermissions || item.requiredPermissions.length === 0) {
          return true;
        }
        return hasAllClientPermissions(actorLike, item.requiredPermissions);
      }),
    }))
    .filter((group) => group.items.length > 0);
}
