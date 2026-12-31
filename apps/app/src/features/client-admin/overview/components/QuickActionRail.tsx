/**
 * @file Compact, permission-filtered quick-action icon rail (ODX-04).
 */

import React from 'react';
import { Link } from 'react-router';
import { FolderPlus, UserPlus, CalendarPlus, Store, Building2 } from 'lucide-react';
import type { QuickAction, QuickActionId } from '../quick-actions';

const ICONS: Record<QuickActionId, React.ReactNode> = {
  departments: <FolderPlus className="size-[18px] text-verdigris" />,
  staff: <UserPlus className="size-[18px] text-status-balanced" />,
  shifts: <CalendarPlus className="size-[18px] text-copper" />,
  branches: <Store className="size-[18px] text-verdigris" />,
  profile: <Building2 className="size-[18px] text-copper" />,
};

export interface QuickActionRailProps {
  actions: QuickAction[];
  orientation: 'vertical' | 'horizontal';
  className?: string;
}

/**
 * @description Renders quick actions as small icon links with accessible names and tooltips.
 * Renders nothing when no action is permitted.
 * @param {QuickActionRailProps} props - Component props.
 * @returns {React.ReactElement | null} Rail element or null.
 */
export function QuickActionRail({
  actions,
  orientation,
  className = '',
}: QuickActionRailProps): React.ReactElement | null {
  if (actions.length === 0) return null;
  const vertical = orientation === 'vertical';
  const tooltipPosition = vertical
    ? 'right-full mr-2 top-1/2 -translate-y-1/2'
    : 'top-full mt-2 left-1/2 -translate-x-1/2';

  return (
    <nav
      aria-label="Quick actions"
      data-orientation={orientation}
      className={`${vertical ? 'flex flex-col rounded-2xl border border-rule bg-white p-1.5 shadow-2xs' : 'flex flex-row flex-wrap'} gap-2 ${className}`}
    >
      {actions.map((action) => {
        const tooltipId = `quick-action-${orientation}-${action.id}`;
        return (
          <Link
            key={action.id}
            to={action.path}
            aria-label={action.label}
            aria-describedby={tooltipId}
            className="group relative grid size-10 place-items-center rounded-xl border border-rule bg-flour shadow-2xs transition-colors hover:border-[#C8C2AD] hover:bg-[#EFEBDB] focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
          >
            {ICONS[action.id]}
            <span
              id={tooltipId}
              role="tooltip"
              className={`pointer-events-none absolute ${tooltipPosition} z-20 rounded-md bg-oven-black px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100`}
            >
              {action.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
