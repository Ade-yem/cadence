/**
 * @file Operational mock fixtures for roles, staff, shifts, activities, and settings.
 */

import type {
  ClientRole,
  ClientStaffMember,
  ClientShift,
  BusinessActivityRecord,
  BusinessSettings,
  BusinessPerformanceOverview,
} from '../../types';
import { CLIENT_PERMISSIONS } from '../../permissions';

/**
 * Roles & permissions list.
 */
export const INITIAL_ROLES: ClientRole[] = [
  {
    id: 'role-admin',
    businessId: 'TEN-001',
    name: 'General Manager / Director',
    code: 'GM',
    description: 'Full workspace authority across all departments, branches, and financials.',
    isSystem: true,
    status: 'active',
    permissions: Object.values(CLIENT_PERMISSIONS),
    staffCount: 2,
    createdAt: '2026-01-12T08:00:00Z',
  },
  {
    id: 'role-mgr',
    businessId: 'TEN-001',
    name: 'Branch Operations Manager',
    code: 'BOM',
    description: 'Manages branch shifts, staff assignments, inventory tallies, and daily sales.',
    isSystem: false,
    status: 'active',
    permissions: [
      CLIENT_PERMISSIONS.OVERVIEW_VIEW,
      CLIENT_PERMISSIONS.BRANCHES_VIEW,
      CLIENT_PERMISSIONS.DEPARTMENTS_VIEW,
      CLIENT_PERMISSIONS.STAFF_VIEW,
      CLIENT_PERMISSIONS.SHIFTS_VIEW,
      CLIENT_PERMISSIONS.SHIFTS_MANAGE,
      CLIENT_PERMISSIONS.INVENTORY_VIEW,
      CLIENT_PERMISSIONS.INVENTORY_MANAGE,
      CLIENT_PERMISSIONS.SALES_VIEW,
      CLIENT_PERMISSIONS.ORDERS_VIEW,
      CLIENT_PERMISSIONS.PRODUCTION_VIEW,
      CLIENT_PERMISSIONS.REPORTS_VIEW,
    ],
    staffCount: 4,
    createdAt: '2026-01-15T08:00:00Z',
  },
  {
    id: 'role-prod-sup',
    businessId: 'TEN-001',
    name: 'Production Supervisor',
    code: 'PSUP',
    description: 'Manages batch recipes, oven schedules, and raw material requisitions.',
    isSystem: false,
    status: 'active',
    permissions: [
      CLIENT_PERMISSIONS.OVERVIEW_VIEW,
      CLIENT_PERMISSIONS.DEPARTMENTS_VIEW,
      CLIENT_PERMISSIONS.SHIFTS_VIEW,
      CLIENT_PERMISSIONS.PRODUCTION_VIEW,
      CLIENT_PERMISSIONS.PRODUCTION_MANAGE,
      CLIENT_PERMISSIONS.INVENTORY_VIEW,
    ],
    staffCount: 3,
    createdAt: '2026-01-18T08:00:00Z',
  },
  {
    id: 'role-cashier',
    businessId: 'TEN-001',
    name: 'Sales Cashier',
    code: 'CSH',
    description: 'Handles customer checkout, payments, and receipt generation.',
    isSystem: false,
    status: 'active',
    permissions: [
      CLIENT_PERMISSIONS.SALES_VIEW,
      CLIENT_PERMISSIONS.SALES_MANAGE,
      CLIENT_PERMISSIONS.ORDERS_VIEW,
      CLIENT_PERMISSIONS.PAYMENTS_VIEW,
    ],
    staffCount: 8,
    createdAt: '2026-01-20T08:00:00Z',
  },
];

/**
 * Staff directory.
 */
export const INITIAL_STAFF: ClientStaffMember[] = [
  {
    id: 'staff-adaeze',
    businessId: 'TEN-001',
    staffId: 'STF-001',
    fullName: 'Adaeze Okonkwo',
    email: 'adaeze@goldencrust.ng',
    phone: '+234 802 345 6780',
    departmentId: 'dept-sales',
    departmentName: 'Sales & Front Counter',
    roleId: 'role-admin',
    roleName: 'General Manager / Director',
    branchId: 'br-lekki',
    departmentIds: ['dept-sales'],
    branchIds: ['br-lekki'],
    branchName: 'Lekki Main Branch',
    status: 'active',
    createdAt: '2026-01-12T08:00:00Z',
    lastActive: 'Just now',
  },
  {
    id: 'staff-danladi',
    businessId: 'TEN-001',
    staffId: 'STF-002',
    fullName: 'Danladi Bello',
    email: 'danladi@goldencrust.ng',
    phone: '+234 802 111 2233',
    departmentId: 'dept-prod',
    departmentName: 'Baking & Production',
    roleId: 'role-prod-sup',
    roleName: 'Production Supervisor',
    branchId: 'br-lekki',
    departmentIds: ['dept-prod'],
    branchIds: ['br-lekki'],
    branchName: 'Lekki Main Branch',
    status: 'active',
    createdAt: '2026-01-15T09:00:00Z',
    lastActive: '5 mins ago',
  },
  {
    id: 'staff-chioma-gc',
    businessId: 'TEN-001',
    staffId: 'STF-003',
    fullName: 'Chioma Okafor',
    email: 'chioma.o@goldencrust.ng',
    phone: '+234 802 999 8877',
    departmentId: 'dept-sales',
    departmentName: 'Sales & Front Counter',
    roleId: 'role-cashier',
    roleName: 'Sales Cashier',
    branchId: 'br-lekki',
    departmentIds: ['dept-sales'],
    branchIds: ['br-lekki'],
    branchName: 'Lekki Main Branch',
    status: 'active',
    createdAt: '2026-01-16T10:00:00Z',
    lastActive: '12 mins ago',
  },
  {
    id: 'staff-femi',
    businessId: 'TEN-001',
    staffId: 'STF-004',
    fullName: 'Femi Alabi',
    email: 'femi@goldencrust.ng',
    phone: '+234 803 555 4433',
    departmentId: 'dept-sales',
    departmentName: 'Sales & Front Counter',
    roleId: 'role-mgr',
    roleName: 'Branch Operations Manager',
    branchId: 'br-victoria',
    departmentIds: ['dept-sales'],
    branchIds: ['br-victoria'],
    branchName: 'Victoria Island Outlet',
    status: 'active',
    createdAt: '2026-01-20T11:00:00Z',
    lastActive: '1 hour ago',
  },
  {
    id: 'staff-emeka',
    businessId: 'TEN-001',
    staffId: 'STF-005',
    fullName: 'Emeka Nwosu',
    email: 'emeka@goldencrust.ng',
    phone: '+234 807 666 5544',
    departmentId: 'dept-dispatch',
    departmentName: 'Logistics & Dispatch',
    roleId: 'role-mgr',
    roleName: 'Branch Operations Manager',
    branchId: 'br-ikeja-hub',
    departmentIds: ['dept-dispatch'],
    branchIds: ['br-ikeja-hub'],
    branchName: 'Ikeja Production Hub',
    status: 'active',
    createdAt: '2026-01-22T08:30:00Z',
    lastActive: '3 hours ago',
  },
];

/**
 * Shifts scheduled.
 */
export const INITIAL_SHIFTS: ClientShift[] = [
  {
    id: 'sh-morning-lekki',
    businessId: 'TEN-001',
    name: 'Morning Artisanal Bake',
    shiftType: 'day',
    startTime: '05:30',
    endTime: '13:30',
    assignedDepartmentId: 'dept-prod',
    assignedBranchId: 'br-lekki',
    assignedStaffIds: ['staff-danladi'],
    shiftDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    rotationPattern: 'fixed',
    status: 'active',
    createdAt: '2026-01-15T08:00:00Z',
  },
  {
    id: 'sh-retail-lekki',
    businessId: 'TEN-001',
    name: 'Front Counter Day Shift',
    shiftType: 'day',
    startTime: '07:30',
    endTime: '16:00',
    assignedDepartmentId: 'dept-sales',
    assignedBranchId: 'br-lekki',
    assignedStaffIds: ['staff-chioma-gc'],
    shiftDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    rotationPattern: 'weekly_rotation',
    status: 'active',
    createdAt: '2026-01-16T08:00:00Z',
  },
  {
    id: 'sh-night-prep',
    businessId: 'TEN-001',
    name: 'Overnight Yeast Fermentation',
    shiftType: 'night',
    startTime: '22:00',
    endTime: '05:00',
    assignedDepartmentId: 'dept-prod',
    assignedBranchId: 'br-ikeja-hub',
    assignedStaffIds: ['staff-emeka'],
    shiftDays: ['mon', 'wed', 'fri'],
    rotationPattern: 'biweekly_rotation',
    status: 'active',
    createdAt: '2026-01-25T08:00:00Z',
  },
];

/**
 * Business overview performance KPI snapshot.
 */
export const MOCK_PERFORMANCE_GOLDEN_CRUST: BusinessPerformanceOverview = {
  totalOrdersCount: 1428,
  totalOrdersAmount: 4890000,
  totalSalesAmount: 5120500,
  inventoryAlertsCount: 3,
  totalStockBatches: 28,
  activeBatchesCount: 4,
  completedBatchesToday: 18,
  procurementPendingCount: 2,
  procurementPendingAmount: 850000,
  outstandingCreditsCount: 6,
  outstandingCreditsAmount: 320000,
  currency: 'NGN',
};

/**
 * Activity log fixtures.
 */
export const INITIAL_ACTIVITY: BusinessActivityRecord[] = [
  {
    id: 'act-1',
    businessId: 'TEN-001',
    action: 'tenant:onboard',
    subjectType: 'tenant',
    summary: { tenantName: 'Golden Crust Bakery Works' },
    actorName: 'Chioma Okafor',
    timestamp: '2026-03-01T08:00:00.000Z',
  },
  {
    id: 'act-2',
    businessId: 'TEN-001',
    action: 'role:create',
    subjectType: 'role',
    summary: { name: 'Shift Supervisor', code: 'SHIFT_SUP' },
    actorName: 'Danladi Bello',
    timestamp: '2026-03-01T09:15:00.000Z',
  },
  {
    id: 'act-3',
    businessId: 'TEN-001',
    action: 'suppliers:create',
    subjectType: 'supplier',
    summary: { name: 'Golden Penny Flour' },
    actorName: 'Emeka Nwosu',
    timestamp: '2026-03-01T10:30:00.000Z',
  },
  {
    id: 'act-4',
    businessId: 'TEN-001',
    action: 'TENANT_SUBSCRIPTION_ACTIVATED',
    subjectType: 'tenant_subscriptions',
    summary: {},
    actorName: null,
    timestamp: '2026-03-01T11:45:00.000Z',
  },
];

/**
 * Business workspace settings.
 */
export const INITIAL_SETTINGS: BusinessSettings = {
  businessId: 'TEN-001',
  general: {
    businessDisplayName: 'Golden Crust Bakery Works',
    operatingHoursStart: '06:00',
    operatingHoursEnd: '21:00',
    autoSealShifts: false,
  },
  localization: {
    currency: 'NGN',
    timeZone: 'Africa/Lagos (GMT+1)',
    dateFormat: 'DD/MM/YYYY',
    timeFormat: '24h',
  },
  workspace: {
    requireBranchSelection: true,
    allowCrossBranchTransfers: true,
  },
  notifications: {
    emailAlertsEnabled: true,
    smsAlertsEnabled: true,
    lowStockThresholdPercent: 15,
    dailyDigestEmail: 'digest@goldencrust.ng',
  },
  security: {
    sessionTimeoutMinutes: 60,
    enforceTwoFactor: true,
    passwordExpirationDays: 90,
  },
};
