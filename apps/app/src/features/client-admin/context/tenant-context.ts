/**
 * @file Tenant context object, its value types and the `useTenant` hook.
 */

import { createContext, useContext } from 'react';
import type { ApiClient } from '@repo/ui/api/http';
import type { AuthenticatedActor } from '../../../components/layout/types';
import type {
  CreateBranchInput,
  CreateDepartmentInput,
  UpdateBranchDto,
  UpdateDepartmentInput,
  CreateStaffInput,
  UpdateStaffAccessInput,
  CreateRoleInput,
  UpdateRoleInput,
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
  /** Machine-readable error code, for pages that show specific follow-up actions. */
  code?: string;
}

export interface TenantContextValue {
  authStatus: 'loading' | 'unavailable' | 'unauthenticated' | 'no_tenant' | 'ready' | 'error';
  authError?: string;
  businessId: string;
  api: ApiClient;
  /** Bumped after each successful mutation so server-paged lists refetch. */
  revisions: { branches: number; departments: number; staff: number; roles: number };
  activityNextCursor: string | null;
  loadMoreActivity: () => Promise<MutationResult>;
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
  updateBranch: (id: string, patch: UpdateBranchDto) => Promise<MutationResult>;
  /** Enabled plan modules from `/me`. */
  enabledModules: string[];
  setBusinessIdentity: (name: string, logoUrl: string | null) => void;
  addDepartment: (input: CreateDepartmentInput) => Promise<MutationResult>;
  updateDepartment: (id: string, input: UpdateDepartmentInput) => Promise<MutationResult>;
  addStaff: (input: CreateStaffInput, idempotencyKey: string) => Promise<MutationResult>;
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

export const TenantContext = createContext<TenantContextValue | undefined>(undefined);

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
