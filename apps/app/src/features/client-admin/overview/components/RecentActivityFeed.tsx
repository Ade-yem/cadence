/**
 * @file Recent activity feed backed by `/api/v1/audit-events`.
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, ShoppingCart, Flame, Users, Shield, ArrowRight } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { SkeletonList } from '../../../../components/loading/Skeleton';
import { ErrorState } from '../../../../components/shared/ErrorState';
import { EmptyState } from '../../../../components/shared/EmptyState';

/**
 * @description Displays the latest tenant audit events with loading, error/retry, and empty states.
 * @returns {React.ReactElement} Recent activity feed element.
 */
export function RecentActivityFeed(): React.ReactElement {
  const { activity, resourceStates, refreshActivity } = useTenant();
  const state = resourceStates.activity;

  const getIcon = (type: string) => {
    switch (type) {
      case 'order':
      case 'sale':
        return <ShoppingCart className="w-4 h-4 text-verdigris" />;
      case 'production':
        return <Flame className="w-4 h-4 text-copper" />;
      case 'staff':
      case 'shift':
        return <Users className="w-4 h-4 text-status-balanced" />;
      default:
        return <Shield className="w-4 h-4 text-oven-black/60" />;
    }
  };

  return (
    <div className="rounded-2xl bg-white border border-rule shadow-2xs p-5 sm:p-6 flex flex-col justify-between font-sans">
      <div>
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E0D0]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-verdigris/10 text-verdigris border border-verdigris/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-oven-black">Recent Activity</h2>
              <p className="text-xs text-oven-black/60">
                Operational audit stream across your tenant
              </p>
            </div>
          </div>

          <Link
            to="/business/reports"
            className="text-xs font-semibold text-verdigris hover:text-verdigris-lift transition-colors flex items-center gap-1 group"
          >
            <span>View Full Log</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </Link>
        </div>

        <div className="mt-3">
          {state.status === 'loading' ? (
            <SkeletonList items={4} />
          ) : state.status === 'forbidden' ? (
            <ErrorState
              variant="unauthorized"
              title="Audit Log Restricted"
              description={state.error || 'You do not have permission to view audit events.'}
            />
          ) : state.status === 'error' || state.status === 'unauthorized' ? (
            <ErrorState
              variant={state.status === 'unauthorized' ? 'unauthorized' : 'server'}
              title="Failed to Load Activity"
              description={state.error || 'Unable to load recent audit events.'}
              onRetry={refreshActivity}
            />
          ) : activity.length === 0 ? (
            <EmptyState
              variant="no-activity"
              title="No Activity Recorded"
              description="Audit events for branches, departments, staff, and roles will appear here."
            />
          ) : (
            <div className="divide-y divide-[#E5E0D0]">
              {activity.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex items-start gap-3.5 hover:bg-flour/40 -mx-2 px-2 rounded-xl transition-colors"
                >
                  <div className="p-2 rounded-xl bg-flour border border-rule mt-0.5 shrink-0 shadow-2xs">
                    {getIcon(item.type)}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-oven-black truncate">{item.title}</p>
                      <span className="text-xs text-oven-black/50 shrink-0 font-medium">
                        {item.timestamp}
                      </span>
                    </div>
                    <p className="text-xs text-oven-black/70 mt-0.5">{item.description}</p>
                    <p className="text-[11px] text-oven-black/50 mt-1">Actor: {item.actorName}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
