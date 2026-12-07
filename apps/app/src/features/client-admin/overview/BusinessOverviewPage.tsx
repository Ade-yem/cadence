/**
 * @file Owner dashboard: business identity, compact quick actions, structure metrics,
 * operational placeholders, and plain-language recent activity.
 */

import React, { useEffect } from 'react';
import { Store, FolderTree, Users, ShieldCheck } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { MetricCard } from '../components/MetricCard';
import { DashboardHeader } from './components/DashboardHeader';
import { QuickActionRail } from './components/QuickActionRail';
import { getQuickActions } from './quick-actions';
import { applyDocumentTitle, formatRoleLabel, getBusinessDisplayName } from '../business-identity';
import { SalesTrendCard } from './components/SalesTrendCard';
import { StockAlertsCard } from './components/StockAlertsCard';
import { RecentActivityFeed } from './components/RecentActivityFeed';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { SkeletonCard } from '../../../components/loading/Skeleton';
import { ErrorState } from '../../../components/shared/ErrorState';

/**
 * @description Renders the Client Admin Business Overview page using live tenant API counts.
 * @returns {React.ReactElement} Overview dashboard element.
 */
export function BusinessOverviewPage(): React.ReactElement {
  const {
    business,
    subscription,
    branches,
    departments,
    staff,
    roles,
    actor,
    resourceStates,
    refreshAll,
  } = useTenant();

  const businessName = getBusinessDisplayName(business);

  useEffect(() => applyDocumentTitle(document, `${businessName} · Cadence`), [businessName]);

  if (!hasClientPermission(actor, CLIENT_PERMISSIONS.OVERVIEW_VIEW)) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.OVERVIEW_VIEW} />;
  }

  const isLoading =
    resourceStates.branches.status === 'loading' ||
    resourceStates.departments.status === 'loading' ||
    resourceStates.staff.status === 'loading' ||
    resourceStates.roles.status === 'loading';

  const hasError =
    resourceStates.branches.status === 'error' &&
    resourceStates.departments.status === 'error' &&
    resourceStates.staff.status === 'error';

  const quickActions = getQuickActions({
    permissions: actor?.permissions ?? [],
    isMultiBranchSupported: subscription?.isMultiBranchSupported ?? false,
  });

  return (
    <div className="font-sans lg:grid lg:grid-cols-[minmax(0,1fr)_3.5rem] lg:gap-6 lg:items-start">
      <div className="space-y-6 min-w-0">
        <DashboardHeader
          businessName={businessName}
          logoUrl={business.logoUrl}
          roleLabel={formatRoleLabel(actor?.designation)}
          planName={subscription?.planName}
          actions={
            quickActions.length > 0 ? (
              <div className="lg:hidden">
                <QuickActionRail actions={quickActions} orientation="horizontal" />
              </div>
            ) : undefined
          }
        />

        {hasError ? (
          <ErrorState
            variant="server"
            title="Unable to load your business summary"
            description="We could not load your branch, department, and staff counts. Please try again."
            onRetry={refreshAll}
          />
        ) : isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              label="Branches"
              value={branches.length}
              subtitle={
                resourceStates.branches.status === 'forbidden'
                  ? 'Restricted by permissions'
                  : subscription
                    ? `${branches.length} of ${subscription.maxBranches} plan limit`
                    : 'Registered locations'
              }
              icon={<Store className="w-5 h-5" />}
            />

            <MetricCard
              label="Departments"
              value={departments.length}
              subtitle={
                resourceStates.departments.status === 'forbidden'
                  ? 'Restricted by permissions'
                  : `${departments.filter((d) => d.status === 'active').length} active units`
              }
              icon={<FolderTree className="w-5 h-5" />}
            />

            <MetricCard
              label="Staff Members"
              value={staff.length}
              subtitle={
                resourceStates.staff.status === 'forbidden'
                  ? 'Restricted by permissions'
                  : subscription
                    ? `${staff.length} of ${subscription.maxStaff} plan seats`
                    : 'Active memberships'
              }
              icon={<Users className="w-5 h-5" />}
            />

            <MetricCard
              label="Roles Configured"
              value={roles.length}
              subtitle={
                resourceStates.roles.status === 'forbidden'
                  ? 'Restricted by permissions'
                  : `${roles.filter((r) => !r.isSystem).length} custom roles`
              }
              icon={<ShieldCheck className="w-5 h-5" />}
            />
          </div>
        )}

        {/* Charts & Alerts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <SalesTrendCard />
          </div>
          <div className="lg:col-span-1">
            <StockAlertsCard />
          </div>
        </div>

        {/* Recent Activity Feed */}
        <RecentActivityFeed />
      </div>

      {quickActions.length > 0 && (
        <div className="hidden lg:block lg:sticky lg:top-6">
          <QuickActionRail actions={quickActions} orientation="vertical" />
        </div>
      )}
    </div>
  );
}
