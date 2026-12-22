/**
 * @file Mobile responsive slide-over drawer for filtering subscription plans.
 */

import { Modal } from '@repo/ui/component/Modal';
import React from 'react';

import type { PlanFilterState } from '../../types';

export interface PlanMobileFiltersProps {
  /** Visibility state of mobile filter drawer. */
  isOpen: boolean;
  /** Callback fired to close filter drawer. */
  onClose: () => void;
  /** Current filter parameter state. */
  filters: PlanFilterState;
  /** Callback to update filter values. */
  onChange: (filters: PlanFilterState) => void;
  /** Reset all filters. */
  onReset: () => void;
}

/**
 * @description Drawer sheet providing mobile touch-friendly plan filtering controls.
 * @param {PlanMobileFiltersProps} props - Component props.
 * @returns {React.ReactElement | null} Drawer element or null if closed.
 */
export function PlanMobileFilters({
  isOpen,
  onClose,
  filters,
  onChange,
  onReset,
}: PlanMobileFiltersProps): React.ReactElement | null {
  if (!isOpen) return null;

  return (
    <Modal open onClose={onClose} title="Filter Plans" size="sm">
      {/* Status Filter */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-oven-black/70 tracking-wider">Status</label>
        <div className="grid grid-cols-3 gap-2">
          {(['all', 'active', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onChange({ ...filters, status: st })}
              className={`py-2 px-3 text-xs font-semibold rounded-lg border capitalize transition-colors ${
                filters.status === st
                  ? 'bg-verdigris text-white border-verdigris'
                  : 'bg-[#FDFCF7] text-oven-black border-rule'
              }`}
            >
              {st === 'all' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Billing Period Filter */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-oven-black/70 tracking-wider">
          Billing Period
        </label>
        <div className="grid grid-cols-2 gap-2">
          {(['all', 'monthly', 'quarterly', 'annual'] as const).map((period) => (
            <button
              key={period}
              type="button"
              onClick={() => onChange({ ...filters, billingPeriod: period })}
              className={`py-2 px-3 text-xs font-semibold rounded-lg border capitalize transition-colors ${
                filters.billingPeriod === period
                  ? 'bg-verdigris text-white border-verdigris'
                  : 'bg-[#FDFCF7] text-oven-black border-rule'
              }`}
            >
              {period === 'all' ? 'All Periods' : period}
            </button>
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-3 pt-3 border-t border-rule">
        <button
          type="button"
          onClick={onReset}
          className="flex-1 py-2.5 px-4 text-xs font-bold rounded-lg border border-rule text-oven-black/80 hover:bg-flour"
        >
          Reset Filters
        </button>
        <button
          type="button"
          onClick={onClose}
          className="flex-1 py-2.5 px-4 text-xs font-bold rounded-lg bg-verdigris text-white hover:bg-verdigris/90 shadow-xs"
        >
          Apply Filters
        </button>
      </div>
    </Modal>
  );
}
