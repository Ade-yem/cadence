import type { BaseRoleKey } from '@repo/shared';
import type { PermissionKey } from '../access-control/permissions.js';

export interface ActorContext {
  requestId: string;
  authUserId: string;
  membershipId: string;
  tenantId: string;
  /** @deprecated Use `roleCode` and `baseRoleKey` instead. */
  role: string;
  roleCode: string;
  baseRoleKey: BaseRoleKey;
  roleName: string;
  branchIds: readonly string[];
  departmentIds: readonly string[];
  activeBranchId?: string;
  activeDepartmentId?: string;
  permissions: ReadonlySet<PermissionKey>;
}
