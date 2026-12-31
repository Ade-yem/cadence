/**
 * @file Unified status badge component matching Platform Admin status pill design.
 */

import React from 'react';
import { CheckCircle2, AlertOctagon, Clock } from 'lucide-react';

export interface StatusBadgeProps {
  status: 'active' | 'inactive' | 'pending' | 'suspended';
  label?: string;
}

export function StatusBadge({ status, label }: StatusBadgeProps): React.ReactElement {
  const display = label || status.charAt(0).toUpperCase() + status.slice(1);

  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CBE2C4] bg-[#EBF3E8] px-2.5 py-1 text-xs font-semibold text-status-balanced">
        <CheckCircle2 className="size-3.5 text-status-balanced" />
        <span>{display}</span>
      </span>
    );
  }

  if (status === 'suspended' || status === 'inactive') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F8C8C8] bg-[#FDECEC] px-2.5 py-1 text-xs font-semibold text-[#DF1B22]">
        <AlertOctagon className="size-3.5 text-[#DF1B22]" />
        <span>{display}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A] bg-[#FEF6E7] px-2.5 py-1 text-xs font-semibold text-[#D97706]">
      <Clock className="size-3.5 text-[#D97706]" />
      <span>{display}</span>
    </span>
  );
}
