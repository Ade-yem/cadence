/**
 * @file Role-specific layout wrappers inheriting the shared authenticated layout architecture.
 */

import React, { type ReactNode } from 'react';
import { AuthenticatedAppLayout } from './AuthenticatedAppLayout';
import {
  BUSINESS_OWNER_NAV_GROUPS,
  MANAGER_NAV_GROUPS,
  STAFF_NAV_GROUPS,
} from './role-nav-configs';
import type { AuthenticatedActor } from './types';

const DEFAULT_OWNER_ACTOR: AuthenticatedActor = {
  id: 'owner-default',
  fullName: 'Babajide Adeleke',
  email: 'adeleke@grandflour.com',
  designation: 'Bakery Owner',
  roleBadge: 'Owner',
  initials: 'BA',
  tenantName: 'Grand Flourish Bakeries',
  permissions: [
    'owner:dashboard:view',
    'owner:branches:view',
    'owner:finances:view',
    'owner:staff:view',
    'owner:inventory:view',
    'owner:reports:view',
    'owner:settings:view',
  ],
};

const DEFAULT_MANAGER_ACTOR: AuthenticatedActor = {
  id: 'manager-default',
  fullName: 'Chioma Nwosu',
  email: 'chioma.mgr@grandflour.com',
  designation: 'Branch Manager',
  roleBadge: 'Manager',
  initials: 'CN',
  tenantName: 'Grand Flourish Bakeries',
  branchName: 'Ikeja Branch',
  permissions: [
    'manager:dashboard:view',
    'manager:shifts:view',
    'manager:production:view',
    'manager:reception:view',
    'manager:inventory:view',
    'manager:staff:view',
  ],
};

const DEFAULT_STAFF_ACTOR: AuthenticatedActor = {
  id: 'staff-default',
  fullName: 'Danladi Bello',
  email: 'danladi@grandflour.com',
  designation: 'Production Supervisor',
  roleBadge: 'Staff',
  initials: 'DB',
  tenantName: 'Grand Flourish Bakeries',
  branchName: 'Ikeja Branch',
  permissions: [
    'staff:dashboard:view',
    'production:view',
    'records:view',
    'history:view',
    'schedule:view',
  ],
};

export interface RoleLayoutProps {
  /** Optional authenticated actor override. */
  actor?: AuthenticatedActor;
  /** Child view content. */
  children?: ReactNode;
  /** Topbar title override. */
  title?: string;
  /** Optional breadcrumbs path. */
  breadcrumbs?: Array<{ label: string; to?: string }>;
  /** Sign out callback. */
  onSignOut?: () => void;
}

/**
 * @description Commercial Bakery Owner master layout implementing shared layout primitives.
 * @param {RoleLayoutProps} props - Role layout properties.
 * @returns {React.ReactElement} Owner layout element.
 */
export function BusinessOwnerLayout({
  actor = DEFAULT_OWNER_ACTOR,
  children,
  title = 'Executive Dashboard',
  breadcrumbs,
  onSignOut,
}: RoleLayoutProps): React.ReactElement {
  return (
    <AuthenticatedAppLayout
      actor={actor}
      navGroups={BUSINESS_OWNER_NAV_GROUPS}
      title={title}
      breadcrumbs={breadcrumbs}
      brandSubtitle="Bakery Owner"
      brandHomeHref="/owner/dashboard"
      onSignOut={onSignOut}
    >
      {children}
    </AuthenticatedAppLayout>
  );
}

/**
 * @description Branch Operations Manager master layout implementing shared layout primitives.
 * @param {RoleLayoutProps} props - Role layout properties.
 * @returns {React.ReactElement} Manager layout element.
 */
export function ManagerLayout({
  actor = DEFAULT_MANAGER_ACTOR,
  children,
  title = 'Branch Management',
  breadcrumbs,
  onSignOut,
}: RoleLayoutProps): React.ReactElement {
  return (
    <AuthenticatedAppLayout
      actor={actor}
      navGroups={MANAGER_NAV_GROUPS}
      title={title}
      breadcrumbs={breadcrumbs}
      brandSubtitle="Branch Manager"
      brandHomeHref="/manager/dashboard"
      onSignOut={onSignOut}
    >
      {children}
    </AuthenticatedAppLayout>
  );
}

/**
 * @description Production and Operations Staff master layout implementing shared layout primitives.
 * @param {RoleLayoutProps} props - Role layout properties.
 * @returns {React.ReactElement} Staff layout element.
 */
export function StaffLayout({
  actor = DEFAULT_STAFF_ACTOR,
  children,
  title = 'Staff Workspace',
  breadcrumbs,
  onSignOut,
}: RoleLayoutProps): React.ReactElement {
  return (
    <AuthenticatedAppLayout
      actor={actor}
      navGroups={STAFF_NAV_GROUPS}
      title={title}
      breadcrumbs={breadcrumbs}
      brandSubtitle="Staff Workspace"
      brandHomeHref="/workspace"
      onSignOut={onSignOut}
    >
      {children}
    </AuthenticatedAppLayout>
  );
}
