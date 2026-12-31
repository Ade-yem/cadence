/**
 * @file Business Admin wrapper around the shared ManagerCatalogue component.
 */
import React, { useMemo } from 'react';
import type { StaffSession } from '@repo/ui/auth/auth';
import { ManagerCatalogue } from '../../staff-workspace/live/manager/CataloguePage';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';

export function AdminCataloguePage(): React.ReactElement {
  const { api, actor, business, businessId, branches, departments } = useTenant();

  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.INVENTORY_VIEW);

  const live = useMemo(() => {
    const firstBranch = branches[0];
    const firstDept = departments[0];
    const session: StaffSession = {
      userId: actor?.id ?? '',
      email: actor?.email ?? '',
      displayName: actor?.fullName ?? '',
      role: actor?.designation ?? 'OWNER',
      tenantId: businessId,
      tenantName: business.name,
      branchId: firstBranch?.id ?? '',
      branchName: firstBranch?.name ?? 'All branches',
      department: 'procurement',
      departmentId: firstDept?.id ?? '',
      departmentType: firstDept?.type ?? 'MANAGER',
      expiresAt: Date.now() + 3600_000,
      accountStatus: 'ACTIVE',
      subscriptionStatus: 'ACTIVE',
      enabledModules: [],
      planModules: [],
      permissions: [...(actor?.permissions ?? [])],
    };
    return { api, session, scope: { tenantId: businessId } };
  }, [actor, api, branches, business.name, businessId, departments]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.INVENTORY_VIEW} />;
  }

  return <ManagerCatalogue context={live} />;
}
