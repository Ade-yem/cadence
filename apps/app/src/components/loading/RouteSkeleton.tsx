/**
 * @file Top-level route loading skeleton components with dashboard, management, detail, and general variants.
 */

import React from 'react';

export type RouteSkeletonVariant = 'dashboard' | 'management' | 'detail' | 'general';

export interface RouteSkeletonProps {
  /** Skeleton layout pattern suited for the target view. Defaults to 'general'. */
  variant?: RouteSkeletonVariant;
  /** Optional custom class name applied to container. */
  className?: string;
}

/**
 * @description Accessible loading skeleton placeholders displayed during lazy route loading and route transitions.
 * @param {RouteSkeletonProps} props - Component properties.
 * @returns {React.ReactElement} Route loading skeleton element.
 * @example
 * ```tsx
 * <RouteSkeleton variant="dashboard" />
 * ```
 */
export function RouteSkeleton({
  variant = 'general',
  className = '',
}: RouteSkeletonProps): React.ReactElement {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading page content"
      data-skeleton-variant={variant}
      className={`w-full space-y-6 p-4 font-sans sm:p-6 lg:p-8 ${className}`}
    >
      <span className="sr-only">Loading page content...</span>

      {/* Render variant specific skeleton structure */}
      {variant === 'dashboard' && <DashboardSkeleton />}
      {variant === 'management' && <ManagementSkeleton />}
      {variant === 'detail' && <DetailSkeleton />}
      {variant === 'general' && <GeneralSkeleton />}
    </div>
  );
}

/**
 * @description Skeleton layout for dashboard screens (KPI stat cards, chart box, and table).
 */
function DashboardSkeleton(): React.ReactElement {
  return (
    <div className="animate-pulse space-y-6 motion-reduce:animate-none">
      {/* Page Title & Subtitle skeleton */}
      <div className="space-y-2">
        <div className="h-7 w-48 rounded-lg bg-[#EFEBDB] sm:w-64" />
        <div className="h-4 w-72 rounded-md bg-[#EFEBDB]/70 sm:w-96" />
      </div>

      {/* 4 Stats KPI Cards Grid */}
      <div
        data-testid="skeleton-kpi-grid"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="space-y-3 rounded-2xl border border-rule bg-white p-5 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <div className="h-4 w-24 rounded bg-[#EFEBDB]" />
              <div className="size-8 rounded-xl bg-[#EFEBDB]/80" />
            </div>
            <div className="h-8 w-32 rounded-lg bg-[#EFEBDB]" />
            <div className="h-3 w-20 rounded bg-[#EFEBDB]/60" />
          </div>
        ))}
      </div>

      {/* Primary Analytics Chart Card */}
      <div
        data-testid="skeleton-chart"
        className="space-y-4 rounded-2xl border border-rule bg-white p-6 shadow-2xs"
      >
        <div className="flex items-center justify-between">
          <div className="h-5 w-40 rounded bg-[#EFEBDB]" />
          <div className="h-8 w-28 rounded-full bg-[#EFEBDB]/70" />
        </div>
        <div className="h-56 w-full rounded-xl border border-dashed border-rule bg-[#EFEBDB]/40 sm:h-64" />
      </div>

      {/* Recent Activity / Table Card */}
      <div
        data-testid="skeleton-table"
        className="space-y-4 rounded-2xl border border-rule bg-white p-6 shadow-2xs"
      >
        <div className="h-5 w-48 rounded bg-[#EFEBDB]" />
        <div className="space-y-3">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex h-10 w-full items-center gap-4 rounded-lg bg-[#EFEBDB]/50 px-4">
              <div className="h-4 w-1/4 rounded bg-[#EFEBDB]" />
              <div className="h-4 w-1/4 rounded bg-[#EFEBDB]" />
              <div className="h-4 w-1/4 rounded bg-[#EFEBDB]" />
              <div className="h-4 w-1/4 rounded bg-[#EFEBDB]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * @description Skeleton layout for management lists and directory pages (filter bar and table).
 */
function ManagementSkeleton(): React.ReactElement {
  return (
    <div className="animate-pulse space-y-6 motion-reduce:animate-none">
      {/* Header with action button placeholder */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-7 w-48 rounded-lg bg-[#EFEBDB]" />
          <div className="h-4 w-72 rounded-md bg-[#EFEBDB]/70" />
        </div>
        <div className="h-10 w-36 self-start rounded-full bg-[#EFEBDB] sm:self-auto" />
      </div>

      {/* Filter and Search Bar */}
      <div
        data-testid="skeleton-filter-bar"
        className="flex flex-col gap-3 rounded-2xl border border-rule bg-white p-4 shadow-2xs sm:flex-row"
      >
        <div className="h-10 flex-1 rounded-xl bg-[#EFEBDB]/60" />
        <div className="h-10 w-32 rounded-xl bg-[#EFEBDB]/60" />
        <div className="h-10 w-28 rounded-xl bg-[#EFEBDB]/60" />
      </div>

      {/* Data Table */}
      <div
        data-testid="skeleton-table"
        className="space-y-3 rounded-2xl border border-rule bg-white p-6 shadow-2xs"
      >
        <div className="h-10 w-full rounded-lg bg-[#EFEBDB]/70" />
        {[1, 2, 3, 4, 5].map((row) => (
          <div key={row} className="flex h-12 w-full items-center gap-4 rounded-lg bg-[#EFEBDB]/40 px-4">
            <div className="size-8 rounded-full bg-[#EFEBDB]" />
            <div className="h-4 flex-1 rounded bg-[#EFEBDB]" />
            <div className="h-4 w-28 rounded bg-[#EFEBDB]" />
            <div className="h-6 w-20 rounded-full bg-[#EFEBDB]" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * @description Skeleton layout for detail pages with multi-column information panels.
 */
function DetailSkeleton(): React.ReactElement {
  return (
    <div className="animate-pulse space-y-6 motion-reduce:animate-none">
      {/* Header with back button breadcrumb */}
      <div className="space-y-2">
        <div className="h-4 w-32 rounded bg-[#EFEBDB]/80" />
        <div className="h-8 w-64 rounded-lg bg-[#EFEBDB]" />
      </div>

      {/* Two Column Panels */}
      <div
        data-testid="skeleton-info-panels"
        className="grid grid-cols-1 gap-6 lg:grid-cols-3"
      >
        {/* Main information card */}
        <div className="space-y-5 rounded-2xl border border-rule bg-white p-6 shadow-2xs lg:col-span-2">
          <div className="h-5 w-40 rounded bg-[#EFEBDB]" />
          <div className="space-y-3">
            <div className="h-4 w-full rounded bg-[#EFEBDB]/60" />
            <div className="h-4 w-5/6 rounded bg-[#EFEBDB]/60" />
            <div className="h-4 w-4/6 rounded bg-[#EFEBDB]/60" />
          </div>
          <div
            data-testid="skeleton-content-section"
            className="space-y-3 border-t border-rule/60 pt-4"
          >
            <div className="h-4 w-32 rounded bg-[#EFEBDB]" />
            <div className="h-28 w-full rounded-xl bg-[#EFEBDB]/30" />
          </div>
        </div>

        {/* Sidebar metadata panel */}
        <div className="h-fit space-y-4 rounded-2xl border border-rule bg-white p-6 shadow-2xs">
          <div className="h-5 w-32 rounded bg-[#EFEBDB]" />
          <div className="space-y-3">
            <div className="h-8 w-full rounded-lg bg-[#EFEBDB]/50" />
            <div className="h-8 w-full rounded-lg bg-[#EFEBDB]/50" />
            <div className="h-8 w-full rounded-lg bg-[#EFEBDB]/50" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * @description Default general page skeleton with header and content placeholders.
 */
function GeneralSkeleton(): React.ReactElement {
  return (
    <div className="animate-pulse space-y-6 motion-reduce:animate-none">
      {/* Header */}
      <div data-testid="skeleton-general-header" className="space-y-2">
        <div className="h-8 w-56 rounded-lg bg-[#EFEBDB]" />
        <div className="h-4 w-80 rounded-md bg-[#EFEBDB]/70" />
      </div>

      {/* Content box */}
      <div
        data-testid="skeleton-general-body"
        className="space-y-4 rounded-2xl border border-rule bg-white p-8 shadow-2xs"
      >
        <div className="h-5 w-44 rounded bg-[#EFEBDB]" />
        <div className="space-y-3">
          <div className="h-4 w-full rounded bg-[#EFEBDB]/60" />
          <div className="h-4 w-11/12 rounded bg-[#EFEBDB]/60" />
          <div className="h-4 w-4/5 rounded bg-[#EFEBDB]/60" />
        </div>
        <div className="h-40 w-full rounded-xl bg-[#EFEBDB]/30" />
      </div>
    </div>
  );
}
