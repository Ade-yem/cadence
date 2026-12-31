/**
 * @file Unified search and filter toolbar adopting Platform Admin styling standards.
 */

import React from 'react';
import { Search } from 'lucide-react';

export interface SearchFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  statusFilter?: string;
  onStatusFilterChange?: (value: string) => void;
  statusOptions?: Array<{ label: string; value: string }>;
  children?: React.ReactNode;
}

export function SearchFilterBar({
  search,
  onSearchChange,
  searchPlaceholder = 'Search records by keyword, name, or code...',
  statusFilter,
  onStatusFilterChange,
  statusOptions = [
    { label: 'All Statuses', value: 'all' },
    { label: 'Active', value: 'active' },
    { label: 'Inactive', value: 'inactive' },
  ],
  children,
}: SearchFilterBarProps): React.ReactElement {
  return (
    <div className="flex flex-col items-stretch justify-between gap-3 rounded-2xl border border-rule bg-white p-3 font-sans shadow-xs sm:p-4 md:flex-row md:items-center">
      {/* Search Input */}
      <div className="relative flex-1">
        <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-oven-black/50" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label="Search records"
          className="w-full rounded-xl border border-rule bg-flour/50 py-2.5 pr-4 pl-10 text-sm text-oven-black transition-all placeholder:text-oven-black/50 focus:border-transparent focus:ring-2 focus:ring-verdigris focus:outline-none"
        />
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2.5">
        {onStatusFilterChange && (
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            aria-label="Filter by status"
            className="cursor-pointer rounded-xl border border-rule bg-flour/50 px-3.5 py-2.5 text-sm font-medium text-oven-black transition-all focus:border-transparent focus:ring-2 focus:ring-verdigris focus:outline-none"
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {children}
      </div>
    </div>
  );
}
