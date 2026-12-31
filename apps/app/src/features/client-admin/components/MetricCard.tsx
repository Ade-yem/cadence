/**
 * @file KPI metric card adopting the Platform Admin design standards.
 */

import React from 'react';
import { ArrowUpRight, ArrowDownRight, Activity } from 'lucide-react';

export interface MetricCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: string;
  trendDirection?: 'up' | 'down' | 'neutral';
  targetPath?: string;
}

export function MetricCard({
  label,
  value,
  subtitle,
  icon,
  trend,
  trendDirection = 'neutral',
}: MetricCardProps): React.ReactElement {
  return (
    <div className="group flex h-full flex-col justify-between rounded-2xl border border-rule bg-white p-5 font-sans shadow-2xs transition-all duration-200 hover:border-[#C8C2AD] hover:shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-oven-black/70 transition-colors group-hover:text-oven-black">
          {label}
        </span>
        <div className="rounded-xl border border-[#E5E0D0] bg-flour p-2.5 text-verdigris shadow-2xs transition-colors group-hover:bg-[#EFEBDB]">
          {icon || <Activity className="size-5 text-verdigris" />}
        </div>
      </div>

      <div className="mt-4">
        <div className="text-2xl font-extrabold tracking-tight text-oven-black sm:text-3xl">
          {value}
        </div>
        <div className="mt-1 flex items-center gap-2">
          {trend && (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-semibold ${
                trendDirection === 'up'
                  ? 'bg-emerald-50 text-emerald-800'
                  : trendDirection === 'down'
                  ? 'bg-rose-50 text-rose-800'
                  : 'bg-ledger text-oven-black/70'
              }`}
            >
              {trendDirection === 'up' && <ArrowUpRight className="size-3" />}
              {trendDirection === 'down' && <ArrowDownRight className="size-3" />}
              {trend}
            </span>
          )}
          {subtitle && (
            <span className="truncate text-xs text-oven-black/60">
              {subtitle}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
