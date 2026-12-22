/**
 * @file Mobile responsive slide-over sheet for filtering platform audit logs.
 */

import { Modal } from '@repo/ui/component/Modal';
import React from 'react';

import type { AuditFilterState } from '../../types';

export interface AuditMobileFiltersProps {
  /** Visibility status. */
  isOpen: boolean;
  /** Modal close callback. */
  onClose: () => void;
  /** Active filter state. */
  filters: AuditFilterState;
  /** Available module names. */
  modules: string[];
  /** Change callback. */
  onChange: (filters: AuditFilterState) => void;
  /** Reset callback. */
  onReset: () => void;
}

/**
 * @description Mobile filter sheet allowing touch-friendly filtering of audit events.
 * @param {AuditMobileFiltersProps} props - Component properties.
 * @returns {React.ReactElement | null} Sheet element or null when closed.
 */
export function AuditMobileFilters({
  isOpen,
  onClose,
  filters,
  modules,
  onChange,
  onReset,
}: AuditMobileFiltersProps): React.ReactElement | null {
  if (!isOpen) return null;

  return (
    <Modal open onClose={onClose} title="Filter Audit Logs" size="sm">
      {/* Module */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-oven-black/70 tracking-wider">Module</label>
        <select
          value={filters.module}
          onChange={(e) => onChange({ ...filters, module: e.target.value })}
          className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-rule bg-[#FDFCF7] text-oven-black"
        >
          <option value="all">All Modules</option>
          {modules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      {/* Status */}
      <div className="space-y-1.5">
        <label className="text-xs font-bold text-oven-black/70 tracking-wider">Status</label>
        <div className="grid grid-cols-3 gap-2">
          {(['all', 'success', 'warning', 'failure'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => onChange({ ...filters, status: st })}
              className={`py-2 px-2 text-xs font-semibold rounded-lg border capitalize transition-colors ${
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

      {/* Actions */}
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
