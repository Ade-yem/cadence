/**
 * @file Business Profile page displaying authenticated tenant identity and subscription summary.
 */

import React from 'react';
import { Building2, CreditCard, Info } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { SkeletonCard } from '../../../components/loading/Skeleton';
import { ErrorState } from '../../../components/shared/ErrorState';

/**
 * @description Renders authenticated tenant context and subscription summary without fabricated profile fields.
 * @returns {React.ReactElement} Business Profile page.
 */
export function BusinessProfilePage(): React.ReactElement {
  const { business, subscription, actor, resourceStates, refreshSubscription } = useTenant();

  if (!hasClientPermission(actor, CLIENT_PERMISSIONS.PROFILE_VIEW)) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.PROFILE_VIEW} />;
  }

  const subState = resourceStates.subscription;

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Business Profile"
        description="Authenticated tenant identity and subscription limits."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[#E5E0D0]">
            <div className="p-2.5 rounded-xl bg-verdigris/10 text-verdigris">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-oven-black">Tenant Session Context</h2>
              <p className="text-xs text-oven-black/60">Resolved from authenticated session</p>
            </div>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-xs font-semibold text-oven-black/60">Tenant ID</dt>
              <dd className="font-mono text-xs text-oven-black">{business.id}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-xs font-semibold text-oven-black/60">Signed-in User</dt>
              <dd className="text-xs font-semibold text-oven-black">{actor?.fullName || '—'}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-xs font-semibold text-oven-black/60">Role</dt>
              <dd className="text-xs font-semibold text-verdigris">{actor?.designation || '—'}</dd>
            </div>
          </dl>

          <div className="p-3.5 rounded-xl bg-flour border border-[#D9D3C0]/60 text-xs text-oven-black/70 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-verdigris shrink-0 mt-0.5" />
            <span>
              Business profile metadata editing (legal name, contact email, phone, address, and logo)
              is awaiting a backend `GET/PATCH /api/v1/tenants/current` endpoint.
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[#E5E0D0]">
            <div className="p-2.5 rounded-xl bg-[#A9501A]/10 text-[#A9501A]">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-oven-black">Subscription Plan</h2>
              <p className="text-xs text-oven-black/60">Current tenant plan and capacity limits</p>
            </div>
          </div>

          {subState.status === 'loading' ? (
            <SkeletonCard />
          ) : subState.status === 'error' ? (
            <ErrorState
              variant="server"
              title="Failed to Load Subscription"
              description={subState.error || 'Could not retrieve subscription details.'}
              onRetry={refreshSubscription}
            />
          ) : !subscription ? (
            <p className="text-xs text-oven-black/70">
              No active subscription record returned for this tenant.
            </p>
          ) : (
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-xs font-semibold text-oven-black/60">Plan</dt>
                <dd className="text-xs font-bold text-oven-black">{subscription.planName}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs font-semibold text-oven-black/60">Tier</dt>
                <dd className="text-xs font-bold text-verdigris">{subscription.tier}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs font-semibold text-oven-black/60">Max Branches</dt>
                <dd className="text-xs font-semibold text-oven-black">{subscription.maxBranches}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs font-semibold text-oven-black/60">Max Staff</dt>
                <dd className="text-xs font-semibold text-oven-black">{subscription.maxStaff}</dd>
              </div>
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
