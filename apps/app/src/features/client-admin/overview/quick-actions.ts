/**
 * @file Permission-aware quick actions for the owner dashboard rail.
 */

import { CLIENT_PERMISSIONS } from '../permissions';

export type QuickActionId = 'departments' | 'staff' | 'shifts' | 'branches' | 'profile';

export interface QuickAction {
  id: QuickActionId;
  label: string;
  path: string;
}

interface QuickActionDefinition extends QuickAction {
  permission: string;
}

const DEFINITIONS: QuickActionDefinition[] = [
  {
    id: 'departments',
    label: 'Add department',
    path: '/business/departments',
    permission: CLIENT_PERMISSIONS.DEPARTMENTS_MANAGE,
  },
  {
    id: 'staff',
    label: 'Invite staff',
    path: '/business/staff',
    permission: CLIENT_PERMISSIONS.STAFF_MANAGE,
  },
  {
    id: 'shifts',
    label: 'Schedule shift',
    path: '/business/shifts',
    permission: CLIENT_PERMISSIONS.SHIFTS_MANAGE,
  },
  {
    id: 'branches',
    label: 'Add branch',
    path: '/business/branches',
    permission: CLIENT_PERMISSIONS.BRANCHES_MANAGE,
  },
  {
    id: 'profile',
    label: 'Business profile',
    path: '/business/profile',
    permission: CLIENT_PERMISSIONS.PROFILE_EDIT,
  },
];

/**
 * @description Resolves the quick actions the actor may use. "Add branch" replaces
 * "Business profile" on multi-branch plans. Server-side checks still apply on target pages.
 * @param {{ permissions: string[]; isMultiBranchSupported: boolean }} input - Actor permissions and plan capability.
 * @returns {QuickAction[]} Ordered, permitted actions.
 */
export function getQuickActions(input: {
  permissions: readonly string[];
  isMultiBranchSupported: boolean;
}): QuickAction[] {
  const granted = new Set(input.permissions);
  return DEFINITIONS.filter((action) => {
    if (action.id === 'branches' && !input.isMultiBranchSupported) return false;
    if (action.id === 'profile' && input.isMultiBranchSupported) return false;
    return granted.has(action.permission);
  }).map(({ id, label, path }) => ({ id, label, path }));
}
