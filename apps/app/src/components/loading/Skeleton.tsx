/**
 * @file Standardized reusable Skeleton loading placeholders matching Cadence design tokens.
 * Provides structural skeletons for cards, tables, lists, forms, profiles, details, and charts.
 * Complies with reduced-motion preferences (motion-reduce:animate-none) and accessibility requirements.
 */

import React from 'react';

export interface BaseSkeletonProps {
  /** Optional custom CSS classes. */
  className?: string;
}

export interface SkeletonCardProps extends BaseSkeletonProps {
  /** Number of cards to render in a responsive grid. Defaults to 1. */
  count?: number;
}

export interface SkeletonTableProps extends BaseSkeletonProps {
  /** Number of body rows to display. Defaults to 5. */
  rows?: number;
  /** Number of table columns. Defaults to 4. */
  columns?: number;
  /** Whether to show a search/filter bar skeleton above the table. Defaults to true. */
  hasToolbar?: boolean;
}

export interface SkeletonListProps extends BaseSkeletonProps {
  /** Number of list items. Defaults to 5. */
  items?: number;
  /** Whether items include an avatar placeholder. Defaults to false. */
  hasAvatar?: boolean;
}

export interface SkeletonFormProps extends BaseSkeletonProps {
  /** Number of form input field rows. Defaults to 4. */
  fields?: number;
  /** Whether to render a submit button placeholder. Defaults to true. */
  hasButton?: boolean;
}

export interface SkeletonChartProps extends BaseSkeletonProps {
  /** Height in pixels of chart canvas placeholder. Defaults to 260. */
  height?: number;
}

/**
 * @description Accessible loading placeholder for KPI stats cards and summary widgets.
 * @param {SkeletonCardProps} props - Configuration.
 * @returns {React.ReactElement} Card skeleton element.
 */
export function SkeletonCard({
  count = 1,
  className = '',
}: SkeletonCardProps): React.ReactElement {
  const cards = Array.from({ length: count }, (_, i) => i);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading card content"
      className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 ${className}`}
    >
      <span className="sr-only">Loading card content...</span>
      {cards.map((idx) => (
        <div
          key={idx}
          data-skeleton="card"
          className="animate-pulse space-y-3.5 rounded-2xl border border-rule bg-white p-5 font-sans shadow-2xs motion-reduce:animate-none"
        >
          <div className="flex items-center justify-between">
            <div className="h-3.5 w-24 rounded-md bg-[#EFEBDB]" />
            <div className="size-9 rounded-xl bg-[#EFEBDB]/70" />
          </div>
          <div className="h-8 w-28 rounded-lg bg-[#EFEBDB]" />
          <div className="h-3 w-36 rounded bg-[#EFEBDB]/60" />
        </div>
      ))}
    </div>
  );
}

/**
 * @description Loading placeholder for tabular data, matching column and row dimensions.
 * @param {SkeletonTableProps} props - Table configuration.
 * @returns {React.ReactElement} Table skeleton element.
 */
export function SkeletonTable({
  rows = 5,
  columns = 4,
  hasToolbar = true,
  className = '',
}: SkeletonTableProps): React.ReactElement {
  const rowList = Array.from({ length: rows }, (_, i) => i);
  const colList = Array.from({ length: columns }, (_, i) => i);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading table data"
      data-skeleton="table"
      className={`animate-pulse space-y-4 font-sans motion-reduce:animate-none ${className}`}
    >
      <span className="sr-only">Loading table data...</span>

      {/* Toolbar skeleton */}
      {hasToolbar && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rule bg-white p-4 shadow-xs">
          <div className="h-10 w-full max-w-sm rounded-xl bg-[#EFEBDB]/60" />
          <div className="h-10 w-32 shrink-0 rounded-xl bg-[#EFEBDB]/60" />
        </div>
      )}

      {/* Table container */}
      <div className="overflow-hidden rounded-2xl border border-rule bg-white shadow-xs">
        {/* Table Header */}
        <div className="flex items-center gap-4 border-b border-rule bg-[#EFEBDB]/40 px-4 py-3.5">
          {colList.map((col) => (
            <div
              key={col}
              data-skeleton-col
              className="h-3.5 flex-1 rounded bg-[#EFEBDB]"
            />
          ))}
        </div>

        {/* Table Rows */}
        <div className="divide-y divide-rule/40">
          {rowList.map((row) => (
            <div
              key={row}
              data-skeleton-row
              className="flex items-center gap-4 px-4 py-3.5"
            >
              {colList.map((col) => (
                <div
                  key={col}
                  className="h-4 flex-1 rounded bg-[#EFEBDB]/60"
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * @description Loading placeholder for vertical activity feeds, lists, or timeline items.
 * @param {SkeletonListProps} props - Configuration.
 * @returns {React.ReactElement} List skeleton element.
 */
export function SkeletonList({
  items = 5,
  hasAvatar = false,
  className = '',
}: SkeletonListProps): React.ReactElement {
  const listItems = Array.from({ length: items }, (_, i) => i);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading list items"
      data-skeleton="list"
      className={`animate-pulse space-y-4 rounded-2xl border border-rule bg-white p-5 font-sans shadow-xs motion-reduce:animate-none ${className}`}
    >
      <span className="sr-only">Loading list items...</span>
      {listItems.map((idx) => (
        <div
          key={idx}
          data-skeleton-item
          className="flex items-center gap-3.5 border-b border-rule/40 pb-3 last:border-b-0 last:pb-0"
        >
          {hasAvatar && (
            <div
              data-skeleton-avatar
              className="size-10 shrink-0 rounded-xl bg-[#EFEBDB]"
            />
          )}
          <div className="flex-1 space-y-1.5">
            <div className="h-4 w-40 rounded bg-[#EFEBDB]" />
            <div className="h-3 w-56 rounded bg-[#EFEBDB]/60" />
          </div>
          <div className="h-3.5 w-16 rounded bg-[#EFEBDB]/50" />
        </div>
      ))}
    </div>
  );
}

/**
 * @description Loading placeholder for form inputs, textareas, and submission controls.
 * @param {SkeletonFormProps} props - Configuration.
 * @returns {React.ReactElement} Form skeleton element.
 */
export function SkeletonForm({
  fields = 4,
  hasButton = true,
  className = '',
}: SkeletonFormProps): React.ReactElement {
  const fieldList = Array.from({ length: fields }, (_, i) => i);

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading form"
      data-skeleton="form"
      className={`animate-pulse space-y-5 font-sans motion-reduce:animate-none ${className}`}
    >
      <span className="sr-only">Loading form fields...</span>
      {fieldList.map((idx) => (
        <div key={idx} data-skeleton-field className="space-y-1.5">
          <div className="h-3.5 w-28 rounded bg-[#EFEBDB]" />
          <div className="h-10 w-full rounded-xl border border-rule/60 bg-[#EFEBDB]/50" />
        </div>
      ))}

      {hasButton && (
        <div data-skeleton-submit className="flex justify-end gap-2.5 pt-2">
          <div className="h-10 w-24 rounded-full bg-[#EFEBDB]/60" />
          <div className="h-10 w-32 rounded-full bg-[#EFEBDB]" />
        </div>
      )}
    </div>
  );
}

/**
 * @description Loading placeholder for business and staff user profile screens.
 * @param {BaseSkeletonProps} props - Configuration.
 * @returns {React.ReactElement} Profile skeleton element.
 */
export function SkeletonProfile({ className = '' }: BaseSkeletonProps): React.ReactElement {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading profile"
      data-skeleton="profile"
      className={`animate-pulse space-y-6 font-sans motion-reduce:animate-none ${className}`}
    >
      <span className="sr-only">Loading profile...</span>

      {/* Header & Avatar card */}
      <div className="flex items-center gap-5 rounded-3xl border border-rule bg-white p-6 shadow-xs">
        <div
          data-skeleton-profile-avatar
          className="size-20 shrink-0 rounded-2xl bg-[#EFEBDB]"
        />
        <div className="flex-1 space-y-2">
          <div className="h-6 w-48 rounded-lg bg-[#EFEBDB]" />
          <div className="h-4 w-32 rounded bg-[#EFEBDB]/70" />
        </div>
      </div>

      {/* Metadata grid */}
      <div
        data-skeleton-profile-fields
        className="grid grid-cols-1 gap-5 rounded-3xl border border-rule bg-white p-6 shadow-xs md:grid-cols-2"
      >
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="space-y-1.5">
            <div className="h-3 w-20 rounded bg-[#EFEBDB]/70" />
            <div className="h-5 w-48 rounded-md bg-[#EFEBDB]" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * @description Loading placeholder for deep entity detail screens with breadcrumbs and tabs.
 * @param {BaseSkeletonProps} props - Configuration.
 * @returns {React.ReactElement} Detail skeleton element.
 */
export function SkeletonDetail({ className = '' }: BaseSkeletonProps): React.ReactElement {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading detail view"
      data-skeleton="detail"
      className={`animate-pulse space-y-6 font-sans motion-reduce:animate-none ${className}`}
    >
      <span className="sr-only">Loading detail content...</span>

      {/* Breadcrumb & Header */}
      <div data-skeleton-detail-header className="space-y-3">
        <div className="h-3.5 w-36 rounded bg-[#EFEBDB]" />
        <div className="flex items-center justify-between">
          <div className="h-7 w-60 rounded-lg bg-[#EFEBDB]" />
          <div className="h-9 w-28 rounded-full bg-[#EFEBDB]" />
        </div>
      </div>

      {/* Detail Content Boxes */}
      <div data-skeleton-detail-content className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 rounded-3xl border border-rule bg-white p-6 shadow-xs lg:col-span-2">
          <div className="h-5 w-40 rounded bg-[#EFEBDB]" />
          <div className="space-y-2">
            <div className="h-4 w-full rounded bg-[#EFEBDB]/60" />
            <div className="h-4 w-5/6 rounded bg-[#EFEBDB]/60" />
          </div>
        </div>
        <div className="space-y-4 rounded-3xl border border-rule bg-white p-6 shadow-xs">
          <div className="h-5 w-28 rounded bg-[#EFEBDB]" />
          <div className="h-10 w-full rounded-xl bg-[#EFEBDB]/60" />
        </div>
      </div>
    </div>
  );
}

/**
 * @description Loading placeholder for operational and analytical charts.
 * @param {SkeletonChartProps} props - Configuration.
 * @returns {React.ReactElement} Chart skeleton element.
 */
export function SkeletonChart({
  height = 260,
  className = '',
}: SkeletonChartProps): React.ReactElement {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading chart"
      data-skeleton="chart"
      className={`animate-pulse space-y-4 rounded-2xl border border-rule bg-white p-6 font-sans shadow-xs motion-reduce:animate-none ${className}`}
    >
      <span className="sr-only">Loading chart data...</span>
      <div className="flex items-center justify-between">
        <div className="h-5 w-40 rounded bg-[#EFEBDB]" />
        <div className="h-7 w-24 rounded-full bg-[#EFEBDB]/70" />
      </div>
      <div
        style={{ height: `${height}px` }}
        className="flex w-full items-end justify-between gap-3 rounded-xl border border-dashed border-rule bg-[#EFEBDB]/30 p-6"
      >
        {[40, 70, 45, 90, 60, 80, 50].map((h, i) => (
          <div
            key={i}
            style={{ height: `${h}%` }}
            className="w-full rounded-t-md bg-[#EFEBDB]/60"
          />
        ))}
      </div>
    </div>
  );
}
