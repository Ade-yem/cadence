/**
 * @file Session-scoped tenant context for Client Admin dashboard bound to AuthProvider and ApiClient.
 */

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { createApiClient, type ApiClient } from '../../api/http';
import { useAuth } from '../../integration/auth';
import type { AuthenticatedActor } from '../../../components/layout/types';
import { hasClientPermission, CLIENT_PERMISSIONS } from '../permissions';
import {
  fetchBranches,
  createBranch,
  fetchDepartments,
  createDepartment,
  updateDepartment as updateDepartmentApi,
  fetchStaff,
  createStaff,
  updateStaffAccess,
  updateStaffStatus as updateStaffStatusApi,
  removeStaff,
  fetchRoles,
  createRole,
  updateRole as updateRoleApi,
  deleteRole as deleteRoleApi,
  fetchSubscription,
  fetchAuditEvents,
  classifyClientAdminError,
  getSafeClientAdminErrorMessage,
  type CreateBranchInput,
  type CreateDepartmentInput,
  type UpdateDepartmentInput,
  type CreateStaffInput,
  type UpdateStaffAccessInput,
  type CreateRoleInput,
  type UpdateRoleInput,
} from '../services/client-admin-api';
import type {
  ClientBusinessProfile,
  BusinessSubscriptionSnapshot,
  ClientBranch,
  ClientDepartment,
  ClientDepartmentConfig,
  ClientRole,
  ClientStaffMember,
  ClientShift,
  BusinessActivityRecord,
  BusinessSettings,
} from '../types';

export type ResourceStatus = 'idle' | 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized';

export interface ResourceLoadState {
  status: ResourceStatus;
  error?: string;
}

export interface MutationResult {
  success: boolean;
  error?: string;
}

export interface TenantContextValue {
  authStatus: 'loading' | 'unavailable' | 'unauthenticated' | 'no_tenant' | 'ready' | 'error';
  authError?: string;
  businessId: string;
  business: ClientBusinessProfile;
  subscription: BusinessSubscriptionSnapshot | undefined;
  actor: AuthenticatedActor | undefined;
  branches: ClientBranch[];
  departments: ClientDepartment[];
  departmentConfigs: ClientDepartmentConfig[];
  roles: ClientRole[];
  staff: ClientStaffMember[];
  shifts: ClientShift[];
  activity: BusinessActivityRecord[];
  settings: BusinessSettings | null;
  resourceStates: {
    branches: ResourceLoadState;
    departments: ResourceLoadState;
    staff: ResourceLoadState;
    roles: ResourceLoadState;
    subscription: ResourceLoadState;
    activity: ResourceLoadState;
  };
  refreshBranches: () => Promise<void>;
  refreshDepartments: () => Promise<void>;
  refreshStaff: () => Promise<void>;
  refreshRoles: () => Promise<void>;
  refreshSubscription: () => Promise<void>;
  refreshActivity: () => Promise<void>;
  refreshAll: () => Promise<void>;
  addBranch: (input: CreateBranchInput) => Promise<MutationResult>;
  addDepartment: (input: CreateDepartmentInput) => Promise<MutationResult>;
  updateDepartment: (id: string, input: UpdateDepartmentInput) => Promise<MutationResult>;
  addStaff: (input: CreateStaffInput) => Promise<MutationResult>;
  updateStaff: (membershipId: string, input: UpdateStaffAccessInput) => Promise<MutationResult>;
  updateStaffStatus: (
    membershipId: string,
    status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED'
  ) => Promise<MutationResult>;
  deleteStaff: (membershipId: string) => Promise<MutationResult>;
  addRole: (input: CreateRoleInput) => Promise<MutationResult>;
  updateRole: (roleId: string, input: UpdateRoleInput) => Promise<MutationResult>;
  deleteRole: (roleId: string) => Promise<MutationResult>;
}

const TenantContext = createContext<TenantContextValue | undefined>(undefined);

const DEFAULT_RESOURCE_STATE: ResourceLoadState = { status: 'idle' };

/**
 * @description Provides authenticated, tenant-isolated Client Admin state and API-backed operations.
 * @param {object} props - Provider props.
 * @param {React.ReactNode} props.children - Child subtree.
 * @param {ApiClient} [props.api] - Optional injected API client.
 * @returns {React.ReactElement} Provider element.
 */
export function TenantProvider({
  children,
  api: injectedApi,
}: {
  children: React.ReactNode;
  api?: ApiClient;
}): React.ReactElement {
  const auth = useAuth();
  const api = useMemo(() => injectedApi ?? createApiClient(), [injectedApi]);

  const sessionTenantId = auth.session?.tenantId ?? '';

  const actor: AuthenticatedActor | undefined = useMemo(() => {
    const session = auth.session;
    if (!session) return undefined;
    return {
      id: session.userId,
      fullName: session.displayName,
      email: session.email,
      designation: session.role,
      permissions: session.permissions,
    };
  }, [auth.session]);

  const authStatus: TenantContextValue['authStatus'] = useMemo(() => {
    if (auth.status === 'loading') return 'loading';
    if (auth.status === 'unavailable') return 'unavailable';
    if (auth.status === 'error') return 'error';
    if (!auth.session) return 'unauthenticated';
    if (!sessionTenantId) return 'no_tenant';
    return 'ready';
  }, [auth.status, auth.session, sessionTenantId]);

  const business: ClientBusinessProfile = useMemo(
    () => ({
      id: sessionTenantId || 'unscoped',
      // Never derive a display name from the tenant ID; the UI shows a neutral placeholder instead.
      name: auth.session?.tenantName?.trim() ?? '',
      logoUrl: auth.session?.tenantLogoUrl ?? undefined,
      email: '',
      phone: '',
      address: '',
      businessType: 'Bakery & Operations',
      status: 'active',
      createdAt: '',
      updatedAt: '',
    }),
    [sessionTenantId, auth.session?.tenantName, auth.session?.tenantLogoUrl]
  );

  const [branches, setBranches] = useState<ClientBranch[]>([]);
  const [departments, setDepartments] = useState<ClientDepartment[]>([]);
  const [roles, setRoles] = useState<ClientRole[]>([]);
  const [staff, setStaff] = useState<ClientStaffMember[]>([]);
  const [subscription, setSubscription] = useState<BusinessSubscriptionSnapshot | undefined>(undefined);
  const [activity, setActivity] = useState<BusinessActivityRecord[]>([]);

  const [branchesState, setBranchesState] = useState<ResourceLoadState>(DEFAULT_RESOURCE_STATE);
  const [departmentsState, setDepartmentsState] = useState<ResourceLoadState>(DEFAULT_RESOURCE_STATE);
  const [staffState, setStaffState] = useState<ResourceLoadState>(DEFAULT_RESOURCE_STATE);
  const [rolesState, setRolesState] = useState<ResourceLoadState>(DEFAULT_RESOURCE_STATE);
  const [subscriptionState, setSubscriptionState] = useState<ResourceLoadState>(DEFAULT_RESOURCE_STATE);
  const [activityState, setActivityState] = useState<ResourceLoadState>(DEFAULT_RESOURCE_STATE);

  const loadResource = useCallback(
    async <T,>(
      canRead: boolean,
      fetcher: () => Promise<T>,
      onSuccess: (data: T) => void,
      setState: React.Dispatch<React.SetStateAction<ResourceLoadState>>,
      fallbackMsg: string
    ) => {
      if (!sessionTenantId || authStatus !== 'ready') return;
      if (!canRead) {
        setState({ status: 'forbidden', error: 'You do not have permission to view this resource.' });
        return;
      }
      setState({ status: 'loading' });
      try {
        const data = await fetcher();
        onSuccess(data);
        setState({ status: 'ready' });
      } catch (err) {
        const kind = classifyClientAdminError(err);
        setState({
          status: kind === 'unauthorized' ? 'unauthorized' : kind === 'forbidden' ? 'forbidden' : 'error',
          error: getSafeClientAdminErrorMessage(err, fallbackMsg),
        });
      }
    },
    [sessionTenantId, authStatus]
  );

  const refreshBranches = useCallback(
    () =>
      loadResource(
        hasClientPermission(actor, CLIENT_PERMISSIONS.BRANCHES_VIEW),
        () => fetchBranches(api, sessionTenantId),
        setBranches,
        setBranchesState,
        'Failed to load branches.'
      ),
    [loadResource, actor, api, sessionTenantId]
  );

  const refreshDepartments = useCallback(
    () =>
      loadResource(
        hasClientPermission(actor, CLIENT_PERMISSIONS.DEPARTMENTS_VIEW),
        () => fetchDepartments(api, sessionTenantId),
        setDepartments,
        setDepartmentsState,
        'Failed to load departments.'
      ),
    [loadResource, actor, api, sessionTenantId]
  );

  const refreshStaff = useCallback(
    () =>
      loadResource(
        hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_VIEW),
        () => fetchStaff(api, sessionTenantId),
        setStaff,
        setStaffState,
        'Failed to load staff members.'
      ),
    [loadResource, actor, api, sessionTenantId]
  );

  const refreshRoles = useCallback(
    () =>
      loadResource(
        hasClientPermission(actor, CLIENT_PERMISSIONS.ROLES_VIEW),
        () => fetchRoles(api, sessionTenantId),
        setRoles,
        setRolesState,
        'Failed to load roles.'
      ),
    [loadResource, actor, api, sessionTenantId]
  );

  const refreshSubscription = useCallback(
    () =>
      loadResource(
        Boolean(actor?.permissions.includes('subscription:read')),
        () => fetchSubscription(api, sessionTenantId),
        (sub) => setSubscription(sub ?? undefined),
        setSubscriptionState,
        'Failed to load subscription details.'
      ),
    [loadResource, actor, api, sessionTenantId]
  );

  const refreshActivity = useCallback(
    () =>
      loadResource(
        hasClientPermission(actor, CLIENT_PERMISSIONS.REPORTS_VIEW),
        () => fetchAuditEvents(api, sessionTenantId, 50),
        setActivity,
        setActivityState,
        'Failed to load audit events.'
      ),
    [loadResource, actor, api, sessionTenantId]
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([
      refreshBranches(),
      refreshDepartments(),
      refreshStaff(),
      refreshRoles(),
      refreshSubscription(),
      refreshActivity(),
    ]);
  }, [refreshBranches, refreshDepartments, refreshStaff, refreshRoles, refreshSubscription, refreshActivity]);

  useEffect(() => {
    if (authStatus === 'ready' && sessionTenantId) {
      void refreshAll();
    } else {
      setBranches([]);
      setDepartments([]);
      setRoles([]);
      setStaff([]);
      setSubscription(undefined);
      setActivity([]);
    }
  }, [authStatus, sessionTenantId, refreshAll]);

  const runMutation = useCallback(
    async (action: () => Promise<void>, refresh: () => Promise<void>, fallback: string): Promise<MutationResult> => {
      try {
        await action();
        await refresh();
        return { success: true };
      } catch (err) {
        return { success: false, error: getSafeClientAdminErrorMessage(err, fallback) };
      }
    },
    []
  );

  const addBranch = useCallback(
    (input: CreateBranchInput) =>
      runMutation(() => createBranch(api, sessionTenantId, input).then(() => undefined), refreshBranches, 'Failed to create branch.'),
    [runMutation, api, sessionTenantId, refreshBranches]
  );

  const addDepartment = useCallback(
    (input: CreateDepartmentInput) =>
      runMutation(() => createDepartment(api, sessionTenantId, input).then(() => undefined), refreshDepartments, 'Failed to create department.'),
    [runMutation, api, sessionTenantId, refreshDepartments]
  );

  const updateDepartment = useCallback(
    (id: string, input: UpdateDepartmentInput) =>
      runMutation(() => updateDepartmentApi(api, sessionTenantId, id, input).then(() => undefined), refreshDepartments, 'Failed to update department.'),
    [runMutation, api, sessionTenantId, refreshDepartments]
  );

  const addStaff = useCallback(
    (input: CreateStaffInput) =>
      runMutation(() => createStaff(api, sessionTenantId, input).then(() => undefined), refreshStaff, 'Failed to add staff member.'),
    [runMutation, api, sessionTenantId, refreshStaff]
  );

  const updateStaff = useCallback(
    (membershipId: string, input: UpdateStaffAccessInput) =>
      runMutation(() => updateStaffAccess(api, sessionTenantId, membershipId, input), refreshStaff, 'Failed to update staff access.'),
    [runMutation, api, sessionTenantId, refreshStaff]
  );

  const updateStaffStatus = useCallback(
    (membershipId: string, status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED') =>
      runMutation(() => updateStaffStatusApi(api, sessionTenantId, membershipId, status), refreshStaff, 'Failed to update staff status.'),
    [runMutation, api, sessionTenantId, refreshStaff]
  );

  const deleteStaff = useCallback(
    (membershipId: string) =>
      runMutation(() => removeStaff(api, sessionTenantId, membershipId), refreshStaff, 'Failed to remove staff member.'),
    [runMutation, api, sessionTenantId, refreshStaff]
  );

  const addRole = useCallback(
    (input: CreateRoleInput) =>
      runMutation(() => createRole(api, sessionTenantId, input).then(() => undefined), refreshRoles, 'Failed to create role.'),
    [runMutation, api, sessionTenantId, refreshRoles]
  );

  const updateRole = useCallback(
    (roleId: string, input: UpdateRoleInput) =>
      runMutation(() => updateRoleApi(api, sessionTenantId, roleId, input).then(() => undefined), refreshRoles, 'Failed to update role.'),
    [runMutation, api, sessionTenantId, refreshRoles]
  );

  const deleteRole = useCallback(
    (roleId: string) =>
      runMutation(() => deleteRoleApi(api, sessionTenantId, roleId), refreshRoles, 'Failed to delete role.'),
    [runMutation, api, sessionTenantId, refreshRoles]
  );

  const value: TenantContextValue = {
    authStatus,
    authError: auth.error ?? undefined,
    businessId: sessionTenantId,
    business,
    subscription,
    actor,
    branches,
    departments,
    departmentConfigs: [],
    roles,
    staff,
    shifts: [],
    activity,
    settings: null,
    resourceStates: {
      branches: branchesState,
      departments: departmentsState,
      staff: staffState,
      roles: rolesState,
      subscription: subscriptionState,
      activity: activityState,
    },
    refreshBranches,
    refreshDepartments,
    refreshStaff,
    refreshRoles,
    refreshSubscription,
    refreshActivity,
    refreshAll,
    addBranch,
    addDepartment,
    updateDepartment,
    addStaff,
    updateStaff,
    updateStaffStatus,
    deleteStaff,
    addRole,
    updateRole,
    deleteRole,
  };

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

/**
 * @description Accesses the current authenticated Client Admin tenant context.
 * @returns {TenantContextValue} Tenant context value.
 * @throws {Error} When called outside `<TenantProvider>`.
 */
export function useTenant(): TenantContextValue {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant must be used within a TenantProvider');
  }
  return ctx;
}
