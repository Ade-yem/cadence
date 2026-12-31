/**
 * @file Finview-styled Inner Page Banner Header with Dark Green surface, breadcrumbs, and floating editorial graphic badge.
 */

import React from 'react';
import { Link } from 'react-router';

export interface PageHeaderBannerProps {
  title: string;
  badge?: string;
  subtitle?: string;
  illustrationType?: 'teamwork' | 'analytics' | 'workflow' | 'pricing';
}

/**
 * @description Master dark header banner matching the Finview "About Us" page header.
 * @param {PageHeaderBannerProps} props Title and optional subtitle/badge.
 * @returns {React.ReactElement} Scalable banner component.
 */
export function PageHeaderBanner({
  title,
  subtitle,
}: PageHeaderBannerProps): React.ReactElement {
  return (
    <section className="relative overflow-hidden border-b border-verdigris-lift/30 bg-[#0C1716] pt-14 pb-16 text-[#E9E4D2] sm:py-20">
      {/* Subtle background glow */}
      <div
        className="pointer-events-none absolute -top-24 right-0 rounded-full bg-[#52C2C9]/10 blur-3xl size-96"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto flex max-w-7xl flex-col items-center justify-between gap-8 px-4 sm:px-6 md:flex-row lg:px-8">
        {/* Left: Breadcrumbs & Page Title */}
        <div className="space-y-3 text-center md:text-left">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#E9E4D2] sm:text-4xl lg:text-5xl">
            {title}
          </h1>

          {/* Breadcrumb links */}
          <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#E9E4D2]/60 sm:text-sm md:justify-start">
            <Link to="/" className="transition-colors hover:text-[#52C2C9]">
              Home
            </Link>
            <span>›</span>
            <span>Pages</span>
            <span>›</span>
            <span className="text-[#52C2C9]">{title}</span>
          </div>

          {subtitle && (
            <p className="max-w-xl pt-2 text-sm font-normal text-[#E9E4D2]/75 sm:text-base">
              {subtitle}
            </p>
          )}
        </div>

        {/* Right: Floating Vector Illustration in Dark Pill Badge matching Finview */}
        <div className="relative flex h-36 w-48 shrink-0 items-center justify-center rounded-3xl border border-[#52C2C9]/20 bg-oven-black p-4 shadow-lg sm:h-40 sm:w-56">
          <svg
            viewBox="0 0 200 140"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="select-none size-full"
          >
            {/* Background graph bars in copper & teal */}
            <rect x="25" y="80" width="10" height="35" rx="2" fill="#F09A5E" />
            <rect x="40" y="65" width="10" height="50" rx="2" fill="#52C2C9" />
            <rect x="55" y="50" width="10" height="65" rx="2" fill="#9BD46F" />
            {/* Table and talking professionals silhouette */}
            <path d="M75 110H175V115H75V110Z" fill="#E9E4D2" />
            <circle cx="100" cy="80" r="12" fill="#52C2C9" />
            <path d="M88 110C88 98 94 92 100 92C106 92 112 98 112 110" fill="#52C2C9" />
            <circle cx="150" cy="80" r="12" fill="#E9E4D2" />
            <path d="M138 110C138 98 144 92 150 92C156 92 162 98 162 110" fill="#E9E4D2" />
            {/* Laptop in center */}
            <rect x="118" y="98" width="16" height="12" rx="1.5" fill="#F09A5E" />
          </svg>
        </div>
      </div>
    </section>
  );
}
