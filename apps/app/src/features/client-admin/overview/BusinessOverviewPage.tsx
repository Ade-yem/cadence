/**
 * @file Client Business Overview Dashboard displaying live tenant structure metrics
 * and operational analytics status.
 */

import React from 'react';
import { Store, FolderTree, Users, ShieldCheck, Info } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { MetricCard } from '../components/MetricCard';
import { QuickActionsBar } from './components/QuickActionsBar';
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

  return (
    <div className="space-y-6 font-sans">
      {/* Business Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#10201F] tracking-tight">
              {business.name}
            </h1>
            {subscription && (
              <span className="px-2.5 py-0.5 rounded-full text-2xs font-bold uppercase tracking-wider bg-[#0B5C63]/10 text-[#0B5C63] border border-[#0B5C63]/20">
                {subscription.planName}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#10201F]/60 mt-0.5">
            Tenant ID: <span className="font-mono">{business.id}</span>
            {actor?.designation ? ` • Role: ${actor.designation}` : ''}
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-[#D9D3C0] shadow-2xs text-xs font-medium text-[#10201F]/70 self-start sm:self-auto">
          <Info className="w-3.5 h-3.5 text-[#0B5C63]" />
          <span>Structure synced with live tenant API; operational KPIs awaiting API</span>
        </div>
      </div>

      {/* Quick Actions */}
      <QuickActionsBar />

      {hasError ? (
        <ErrorState
          variant="server"
          title="Unable to Load Tenant Summary"
          description="We could not retrieve tenant structure counts from the API."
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
  );
}
