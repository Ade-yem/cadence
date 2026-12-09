/**
 * @file API service layer for Client Admin tenant-scoped resources.
 */

import { DEPARTMENT_TYPES, type DepartmentType } from '@repo/shared';
import { ApiError, type ApiClient } from '../../api/http';
import {
  rows,
  record,
  text,
  optionalText,
  strings,
  parseBranch,
  parseDepartment,
  invalid,
} from '../../api/contracts';
import type {
  ClientBranch,
  ClientDepartment,
  ClientStaffMember,
  ClientRole,
  BusinessSubscriptionSnapshot,
  BusinessActivityRecord,
  OperationalModuleKey,
} from '../types';

export type ClientAdminErrorKind = 'unauthorized' | 'forbidden' | 'not_found' | 'error';

export interface CreateBranchInput {
  name: string;
  code: string;
  timezone?: string;
}

export interface CreateDepartmentInput {
  branchId: string;
  name: string;
  code: string;
  type: DepartmentType;
  description?: string;
}

export interface UpdateDepartmentInput {
  name?: string;
  code?: string;
  type?: DepartmentType;
  description?: string;
  status?: 'ACTIVE' | 'INACTIVE';
}

export interface CreateStaffInput {
  userId: string;
  roleKey: string;
  branchIds?: string[];
  departmentIds?: string[];
}

export interface UpdateStaffAccessInput {
  roleKey: string;
  branchIds?: string[];
  departmentIds?: string[];
}

export interface CreateRoleInput {
  code: string;
  name: string;
  baseRoleKey: string;
  description?: string;
  permissions: string[];
  departmentIds?: string[];
}

export interface UpdateRoleInput {
  name?: string;
  description?: string;
  permissions?: string[];
  departmentIds?: string[];
  status?: 'ACTIVE' | 'INACTIVE';
}

const ALL_OPERATIONAL_MODULES: OperationalModuleKey[] = [
  'inventory',
  'sales',
  'orders',
  'production',
  'procurement',
  'payments',
  'credits',
];

function normalizeStatus(raw: unknown): 'active' | 'inactive' {
  const val = typeof raw === 'string' ? raw.toUpperCase() : 'ACTIVE';
  return val === 'INACTIVE' || val === 'SUSPENDED' || val === 'ARCHIVED' ? 'inactive' : 'active';
}

function normalizeStaffStatus(raw: unknown): 'active' | 'inactive' {
  const val = typeof raw === 'string' ? raw.toUpperCase() : 'ACTIVE';
  return val === 'INACTIVE' || val === 'SUSPENDED' ? 'inactive' : 'active';
}

function mapBranch(raw: unknown, fallbackTenantId: string): ClientBranch {
  const parsed = parseBranch(raw);
  const src = record(raw);
  return {
    id: parsed.id,
    businessId: optionalText(src.tenantId) ?? fallbackTenantId,
    name: parsed.name,
    code: optionalText(src.code) ?? '',
    address: optionalText(src.address) ?? '',
    contactEmail: optionalText(src.contactEmail) ?? '',
    contactPhone: optionalText(src.contactPhone) ?? '',
    managerName: optionalText(src.managerName) ?? undefined,
    status: normalizeStatus(src.status),
    createdAt: optionalText(src.createdAt) ?? new Date(0).toISOString(),
    updatedAt: optionalText(src.updatedAt) ?? optionalText(src.createdAt) ?? new Date(0).toISOString(),
  };
}

function mapDepartment(raw: unknown, fallbackTenantId: string): ClientDepartment {
  const parsed = parseDepartment(raw);
  const src = record(raw);
  const resolvedType = DEPARTMENT_TYPES.includes(parsed.type as DepartmentType)
    ? (parsed.type as DepartmentType)
    : undefined;
  return {
    id: parsed.id,
    businessId: optionalText(src.tenantId) ?? fallbackTenantId,
    branchId: parsed.branchId,
    name: parsed.name,
    code: optionalText(src.code) ?? undefined,
    type: resolvedType,
    description: optionalText(src.description) ?? parsed.type ?? '',
    managerName: optionalText(src.managerName) ?? undefined,
    staffCount: typeof src.staffCount === 'number' ? src.staffCount : 0,
    status: normalizeStatus(src.status),
    createdAt: optionalText(src.createdAt) ?? new Date(0).toISOString(),
    updatedAt: optionalText(src.updatedAt) ?? optionalText(src.createdAt) ?? new Date(0).toISOString(),
  };
}

function mapStaff(raw: unknown, fallbackTenantId: string): ClientStaffMember {
  const src = record(raw);
  const membershipId = optionalText(src.membershipId) ?? optionalText(src.id);
  if (!membershipId) {
    throw invalid();
  }
  const user = src.user && typeof src.user === 'object' ? (src.user as Record<string, unknown>) : undefined;
  const fullName =
    optionalText(src.fullName) ??
    optionalText(src.name) ??
    optionalText(user?.name) ??
    optionalText(src.email) ??
    'Staff Member';
  const email = optionalText(src.email) ?? optionalText(user?.email) ?? '';
  const roleKey = optionalText(src.roleKey) ?? optionalText(src.role) ?? 'STAFF';
  const departmentIds = Array.isArray(src.departmentIds) ? strings(src.departmentIds) : [];
  const branchIds = Array.isArray(src.branchIds) ? strings(src.branchIds) : [];

  return {
    id: membershipId,
    businessId: optionalText(src.tenantId) ?? fallbackTenantId,
    staffId: optionalText(src.userId) ?? membershipId,
    fullName,
    email,
    phone: optionalText(src.phone) ?? '',
    departmentId: departmentIds[0] ?? optionalText(src.departmentId) ?? '',
    departmentName: optionalText(src.departmentName) ?? 'Assigned Scope',
    roleId: roleKey,
    roleName: optionalText(src.roleName) ?? roleKey,
    branchId: branchIds[0] ?? optionalText(src.branchId) ?? undefined,
    branchName: optionalText(src.branchName) ?? undefined,
    status: normalizeStaffStatus(src.status),
    createdAt: optionalText(src.createdAt) ?? new Date(0).toISOString(),
  };
}

function mapRole(raw: unknown, fallbackTenantId: string): ClientRole {
  const src = record(raw);
  const id = text(src.id);
  const code = optionalText(src.code) ?? optionalText(src.roleKey) ?? id;
  const name = text(src.name);
  const permissions = Array.isArray(src.permissions) ? strings(src.permissions) : [];
  return {
    id,
    businessId: optionalText(src.tenantId) ?? fallbackTenantId,
    name,
    code,
    description: optionalText(src.description) ?? '',
    permissions,
    isSystem: Boolean(src.isSystem),
    status: normalizeStatus(src.status),
    staffCount: typeof src.staffCount === 'number' ? src.staffCount : 0,
    createdAt: optionalText(src.createdAt) ?? new Date(0).toISOString(),
  };
}

/**
 * @description Classifies an unknown error caught from Client Admin API calls into a safe UI category.
 * @param {unknown} error - Caught error value.
 * @returns {ClientAdminErrorKind} Categorized error kind (`unauthorized`, `forbidden`, `not_found`, or `error`).
 */
export function classifyClientAdminError(error: unknown): ClientAdminErrorKind {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'unauthorized';
    if (error.status === 403) return 'forbidden';
    if (error.status === 404) return 'not_found';
  }
  return 'error';
}

/**
 * @description Extracts a safe user-facing message from an API or network error without leaking stack traces.
 * @param {unknown} error - Caught error value.
 * @param {string} fallback - Fallback message if the error is not an Error instance.
 * @returns {string} Safe human-readable error message.
 */
export function getSafeClientAdminErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

/**
 * @description Fetches all branches for the active authenticated tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @returns {Promise<ClientBranch[]>} Validated list of tenant branches.
 * @throws {ApiError} On unauthorized, forbidden, network, or contract failures.
 */
export async function fetchBranches(api: ApiClient, tenantId: string): Promise<ClientBranch[]> {
  const response = await api.request('/api/v1/branches', { scope: { tenantId } });
  return rows(response, (item) => mapBranch(item, tenantId));
}

/**
 * @description Creates a new branch under the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {CreateBranchInput} input - Branch creation payload.
 * @returns {Promise<ClientBranch>} Created branch record.
 * @throws {ApiError} On validation, conflict, permission, or server failures.
 */
export async function createBranch(
  api: ApiClient,
  tenantId: string,
  input: CreateBranchInput
): Promise<ClientBranch> {
  const response = await api.request('/api/v1/branches', {
    method: 'POST',
    scope: { tenantId },
    body: {
      name: input.name.trim(),
      code: input.code.trim().toUpperCase(),
      ...(input.timezone ? { timezone: input.timezone.trim() } : {}),
    },
  });
  return mapBranch(response, tenantId);
}

/**
 * @description Fetches all departments across branches for the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @returns {Promise<ClientDepartment[]>} Validated list of departments.
 * @throws {ApiError} On unauthorized, forbidden, or contract failures.
 */
export async function fetchDepartments(api: ApiClient, tenantId: string): Promise<ClientDepartment[]> {
  const response = await api.request('/api/v1/departments', { scope: { tenantId } });
  return rows(response, (item) => mapDepartment(item, tenantId));
}

/**
 * @description Creates a new department within a tenant branch.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {CreateDepartmentInput} input - Department creation payload.
 * @returns {Promise<ClientDepartment>} Created department record.
 * @throws {ApiError} On validation, conflict, or permission failures.
 */
export async function createDepartment(
  api: ApiClient,
  tenantId: string,
  input: CreateDepartmentInput
): Promise<ClientDepartment> {
  const response = await api.request('/api/v1/departments', {
    method: 'POST',
    scope: { tenantId },
    body: {
      branchId: input.branchId,
      name: input.name.trim(),
      code: input.code.trim().toUpperCase(),
      type: input.type,
      ...(input.description ? { description: input.description.trim() } : {}),
    },
  });
  return mapDepartment(response, tenantId);
}

/**
 * @description Updates an existing department's metadata or status.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {string} departmentId - Target department UUID.
 * @param {UpdateDepartmentInput} input - Partial update payload.
 * @returns {Promise<ClientDepartment>} Updated department record.
 * @throws {ApiError} On validation, not-found, or permission failures.
 */
export async function updateDepartment(
  api: ApiClient,
  tenantId: string,
  departmentId: string,
  input: UpdateDepartmentInput
): Promise<ClientDepartment> {
  const response = await api.request(`/api/v1/departments/${encodeURIComponent(departmentId)}`, {
    method: 'PATCH',
    scope: { tenantId },
    body: input,
  });
  return mapDepartment(response, tenantId);
}

/**
 * @description Fetches all staff memberships for the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @returns {Promise<ClientStaffMember[]>} Validated list of staff memberships.
 * @throws {ApiError} On unauthorized, forbidden, or contract failures.
 */
export async function fetchStaff(api: ApiClient, tenantId: string): Promise<ClientStaffMember[]> {
  const response = await api.request('/api/v1/staff', { scope: { tenantId } });
  return rows(response, (item) => mapStaff(item, tenantId));
}

/**
 * @description Adds a staff membership to the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {CreateStaffInput} input - Staff membership payload.
 * @returns {Promise<ClientStaffMember>} Created staff membership.
 * @throws {ApiError} On validation, conflict, or permission failures.
 */
export async function createStaff(
  api: ApiClient,
  tenantId: string,
  input: CreateStaffInput
): Promise<ClientStaffMember> {
  const response = await api.request('/api/v1/staff', {
    method: 'POST',
    scope: { tenantId },
    body: input,
  });
  return mapStaff(response, tenantId);
}

/**
 * @description Updates a staff member's role and branch/department scopes.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {string} membershipId - Staff membership UUID.
 * @param {UpdateStaffAccessInput} input - Updated role and scope IDs.
 * @returns {Promise<void>} Resolves when updated.
 * @throws {ApiError} On validation, not-found, or permission failures.
 */
export async function updateStaffAccess(
  api: ApiClient,
  tenantId: string,
  membershipId: string,
  input: UpdateStaffAccessInput
): Promise<void> {
  await api.request(`/api/v1/staff/${encodeURIComponent(membershipId)}/access`, {
    method: 'PUT',
    scope: { tenantId },
    body: input,
  });
}

/**
 * @description Updates a staff member's operational status.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {string} membershipId - Staff membership UUID.
 * @param {'ACTIVE' | 'INACTIVE' | 'SUSPENDED'} status - Target membership status.
 * @returns {Promise<void>} Resolves when updated.
 * @throws {ApiError} On validation, not-found, or permission failures.
 */
export async function updateStaffStatus(
  api: ApiClient,
  tenantId: string,
  membershipId: string,
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED'
): Promise<void> {
  await api.request(`/api/v1/staff/${encodeURIComponent(membershipId)}/status`, {
    method: 'PATCH',
    scope: { tenantId },
    body: { status },
  });
}

/**
 * @description Removes a staff membership from the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {string} membershipId - Staff membership UUID.
 * @returns {Promise<void>} Resolves when removed.
 * @throws {ApiError} On not-found or permission failures.
 */
export async function removeStaff(api: ApiClient, tenantId: string, membershipId: string): Promise<void> {
  await api.request(`/api/v1/staff/${encodeURIComponent(membershipId)}`, {
    method: 'DELETE',
    scope: { tenantId },
  });
}

/**
 * @description Fetches the canonical permission catalog supported by the backend.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @returns {Promise<string[]>} Array of canonical permission keys.
 * @throws {ApiError} On unauthorized or forbidden failures.
 */
export async function fetchPermissions(api: ApiClient, tenantId: string): Promise<string[]> {
  const response = await api.request('/api/v1/permissions', { scope: { tenantId } });
  const src = record(response);
  return strings(src.permissions);
}

/**
 * @description Fetches all system and custom roles for the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @returns {Promise<ClientRole[]>} Validated list of roles.
 * @throws {ApiError} On unauthorized, forbidden, or contract failures.
 */
export async function fetchRoles(api: ApiClient, tenantId: string): Promise<ClientRole[]> {
  const response = await api.request('/api/v1/roles', { scope: { tenantId } });
  return rows(response, (item) => mapRole(item, tenantId));
}

/**
 * @description Creates a custom role within the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {CreateRoleInput} input - Role creation payload.
 * @returns {Promise<ClientRole>} Created role record.
 * @throws {ApiError} On conflict, validation, or permission failures.
 */
export async function createRole(
  api: ApiClient,
  tenantId: string,
  input: CreateRoleInput
): Promise<ClientRole> {
  const response = await api.request('/api/v1/roles', {
    method: 'POST',
    scope: { tenantId },
    body: input,
  });
  return mapRole(response, tenantId);
}

/**
 * @description Updates an existing custom role within the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {string} roleId - Target role UUID.
 * @param {UpdateRoleInput} input - Partial role update payload.
 * @returns {Promise<ClientRole>} Updated role record.
 * @throws {ApiError} On forbidden system role modification, validation, or not-found errors.
 */
export async function updateRole(
  api: ApiClient,
  tenantId: string,
  roleId: string,
  input: UpdateRoleInput
): Promise<ClientRole> {
  const response = await api.request(`/api/v1/roles/${encodeURIComponent(roleId)}`, {
    method: 'PATCH',
    scope: { tenantId },
    body: input,
  });
  return mapRole(response, tenantId);
}

/**
 * @description Deletes or deactivates a non-system role within the active tenant.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {string} roleId - Target role UUID.
 * @returns {Promise<void>} Resolves when deleted.
 * @throws {ApiError} On forbidden system role deletion or not-found errors.
 */
export async function deleteRole(api: ApiClient, tenantId: string, roleId: string): Promise<void> {
  await api.request(`/api/v1/roles/${encodeURIComponent(roleId)}`, {
    method: 'DELETE',
    scope: { tenantId },
  });
}

/**
 * @description Fetches the active tenant's current subscription snapshot.
 * Returns `null` when the backend responds with 404 (no subscription assigned yet).
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @returns {Promise<BusinessSubscriptionSnapshot | null>} Subscription snapshot or null.
 * @throws {ApiError} On 401/403/5xx failures.
 */
export async function fetchSubscription(
  api: ApiClient,
  tenantId: string
): Promise<BusinessSubscriptionSnapshot | null> {
  try {
    const response = await api.request('/api/v1/subscriptions/current', { scope: { tenantId } });
    if (!response) return null;
    const src = record(response);
    const plan =
      src.plan && typeof src.plan === 'object' ? (src.plan as Record<string, unknown>) : undefined;
    const rawTier = optionalText(plan?.tier)?.toUpperCase();
    const tier: BusinessSubscriptionSnapshot['tier'] =
      rawTier === 'GROWTH' || rawTier === 'ENTERPRISE' || rawTier === 'STARTER'
        ? rawTier
        : 'STARTER';
    const maxBranches = typeof plan?.maxBranches === 'number' ? plan.maxBranches : 1;
    const maxStaff = typeof plan?.maxStaff === 'number' ? plan.maxStaff : 5;
    const rawStatus = optionalText(src.status)?.toUpperCase();
    const status: BusinessSubscriptionSnapshot['status'] =
      rawStatus === 'TRIALING'
        ? 'trialing'
        : rawStatus === 'PAST_DUE'
          ? 'past_due'
          : rawStatus === 'CANCELED' || rawStatus === 'CANCELLED'
            ? 'canceled'
            : 'active';

    return {
      planId: optionalText(src.planId) ?? optionalText(plan?.id) ?? 'unknown',
      planName: optionalText(plan?.name) ?? 'Subscription Plan',
      tier,
      status,
      currentPeriodEnd: optionalText(src.currentPeriodEnd) ?? '',
      maxBranches,
      maxStaff,
      maxDepartments: maxBranches * 4,
      enabledModules: ALL_OPERATIONAL_MODULES,
      isMultiBranchSupported: maxBranches > 1,
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/**
 * @description Fetches tenant audit events as safe activity records for the overview and audit log.
 * @param {ApiClient} api - Configured API client.
 * @param {string} tenantId - Active tenant UUID.
 * @param {number} limit - Maximum number of events to request.
 * @returns {Promise<BusinessActivityRecord[]>} Parsed activity records.
 * @throws {ApiError} On unauthorized, forbidden, or server failures.
 */
export async function fetchAuditEvents(
  api: ApiClient,
  tenantId: string,
  limit = 50
): Promise<BusinessActivityRecord[]> {
  const response = await api.request(`/api/v1/audit-events?limit=${limit}`, { scope: { tenantId } });
  return rows(response, (item) => {
    const src = record(item);
    const createdAt = optionalText(src.createdAt) ?? new Date(0).toISOString();
    const action = optionalText(src.action) ?? '';
    return {
      id: optionalText(src.id) ?? `${action}-${createdAt}`,
      businessId: tenantId,
      action,
      subjectType: optionalText(src.subjectType) ?? '',
      summary: primitiveSummary(src.summary),
      actorName: optionalText(src.actorName),
      timestamp: createdAt,
    };
  });
}

function primitiveSummary(value: unknown): Record<string, string | number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string | number> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === 'string' || (typeof entry === 'number' && Number.isFinite(entry))) {
      result[key] = entry;
    }
  }
  return result;
}
