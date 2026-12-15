/**
 * @file Recent activity feed backed by `/api/v1/audit-events`, written in plain language (ODX-05).
 */

import React, { useState } from 'react';
import { Link } from 'react-router';
import { Activity, ArrowRight } from 'lucide-react';
import { useTenant } from '../../context/tenant-context';
import { getBusinessDisplayName } from '../../business-identity';
import { describeActivity, formatRelativeTime } from '../activity-copy';
import { getActivityIcon } from '../activity-icons';
import type { BusinessActivityRecord } from '../../types';
import { SkeletonList } from '../../../../components/loading/Skeleton';
import { ErrorState } from '../../../../components/shared/ErrorState';
import { EmptyState } from '../../../../components/shared/EmptyState';

export interface ActivityListProps {
  records: BusinessActivityRecord[];
  businessName: string;
  now: Date;
  limit?: number;
}

/**
 * @description Renders activity records as readable sentences with relative times.
 * @param {ActivityListProps} props - Component props.
 * @returns {React.ReactElement} Activity list.
 */
export function ActivityList({
  records,
  businessName,
  now,
  limit,
}: ActivityListProps): React.ReactElement {
  const visible = limit === undefined ? records : records.slice(0, limit);
  return (
    <ul className="divide-y divide-[#E5E0D0]">
      {visible.map((item) => {
        const { sentence, category } = describeActivity(item, { businessName });
        const time = formatRelativeTime(item.timestamp, now);
        return (
          <li
            key={item.id}
            className="py-3.5 flex items-start gap-3.5 hover:bg-flour/40 -mx-2 px-2 rounded-xl transition-colors"
          >
            <div
              className="p-2 rounded-xl bg-flour border border-rule shrink-0 shadow-2xs"
              aria-hidden="true"
            >
              {getActivityIcon(category)}
            </div>
            <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 pt-1">
              <p className="text-sm font-medium text-oven-black">{sentence}</p>
              <time
                dateTime={item.timestamp}
                title={time.full || undefined}
                className="text-xs text-oven-black/50 shrink-0 font-medium"
              >
                {time.label}
              </time>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * @description Displays the latest tenant activity with loading, error/retry, and empty states.
 * @returns {React.ReactElement} Recent activity feed element.
 */
export function RecentActivityFeed(): React.ReactElement {
  const { activity, business, resourceStates, refreshActivity } = useTenant();
  const state = resourceStates.activity;
  const [now] = useState(() => new Date());

  return (
    <div className="rounded-2xl bg-white border border-rule shadow-2xs p-5 sm:p-6 flex flex-col justify-between font-sans">
      <div>
        <div className="flex items-center justify-between pb-4 border-b border-[#E5E0D0]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-verdigris/10 text-verdigris border border-verdigris/20">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-oven-black">Recent activity</h2>
              <p className="text-xs text-oven-black/60">
                What has been happening across your business
              </p>
            </div>
          </div>

          <Link
            to="/business/reports"
            className="text-xs font-semibold text-verdigris hover:text-verdigris-lift transition-colors flex items-center gap-1 group"
          >
            <span>View full log</span>
            <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </Link>
        </div>

        <div className="mt-3">
          {state.status === 'loading' ? (
            <SkeletonList items={4} />
          ) : state.status === 'forbidden' ? (
            <ErrorState
              variant="unauthorized"
              title="Activity restricted"
              description={state.error || 'You do not have permission to view recent activity.'}
            />
          ) : state.status === 'error' || state.status === 'unauthorized' ? (
            <ErrorState
              variant={state.status === 'unauthorized' ? 'unauthorized' : 'server'}
              title="Failed to load activity"
              description={state.error || 'Unable to load recent activity.'}
              onRetry={refreshActivity}
            />
          ) : activity.length === 0 ? (
            <EmptyState
              variant="no-activity"
              title="No activity yet"
              description="Changes to your branches, departments, staff, and roles will appear here."
            />
          ) : (
            <ActivityList
              records={activity}
              businessName={getBusinessDisplayName(business)}
              now={now}
              limit={5}
            />
          )}
        </div>
      </div>
    </div>
  );
}
