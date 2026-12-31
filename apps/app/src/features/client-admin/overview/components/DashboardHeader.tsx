/**
 * @file Owner dashboard heading showing the business identity (ODX-01).
 */

import React from 'react';
import { BusinessMark } from './BusinessMark';

export const DASHBOARD_HEADING_ID = 'dashboard-heading';

export interface DashboardHeaderProps {
  businessName: string;
  logoUrl?: string;
  roleLabel?: string;
  planName?: string;
  /** Optional trailing content (e.g. compact quick actions on small screens). */
  actions?: React.ReactNode;
}

/**
 * @description Renders the business mark and name as the page heading with a plain-language subtitle.
 * @param {DashboardHeaderProps} props - Component props.
 * @returns {React.ReactElement} Header element.
 */
export function DashboardHeader({
  businessName,
  logoUrl,
  roleLabel,
  planName,
  actions,
}: DashboardHeaderProps): React.ReactElement {
  const subtitle = [roleLabel, planName ? `${planName} plan` : ''].filter(Boolean).join(' · ');

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
      <div className="flex min-w-0 items-center gap-3">
        <BusinessMark name={businessName} logoUrl={logoUrl} size="md" />
        <div className="min-w-0">
          <h1
            id={DASHBOARD_HEADING_ID}
            tabIndex={-1}
            className="truncate text-xl font-extrabold tracking-tight text-oven-black focus:outline-none sm:text-2xl"
          >
            {businessName}
          </h1>
          {subtitle && <p className="mt-0.5 text-xs text-oven-black/60 sm:text-sm">{subtitle}</p>}
        </div>
      </div>
      {actions}
    </div>
  );
}
