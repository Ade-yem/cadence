/**
 * @file Master top navigation bar for all authenticated interfaces with actor dropdown and responsive triggers.
 */

import React from 'react';
import { Menu } from 'lucide-react';
import { UserAccountDropdown } from './UserAccountDropdown';
import type { AuthenticatedTopbarProps } from './types';

/**
 * @description Master authenticated topbar presenting title hierarchy, contextual actions, and user account menu.
 * @param {AuthenticatedTopbarProps} props - Topbar configurations.
 * @returns {React.ReactElement} Topbar React element.
 * @example
 * ```tsx
 * <AuthenticatedTopbar actor={actor} title="Shift Management" onToggleMobileSidebar={handleOpen} />
 * ```
 */
export function AuthenticatedTopbar({
  actor,
  onToggleMobileSidebar,
  title,
  breadcrumbs,
  actions,
  onSignOut,
  onProfileClick,
  profilePath,
}: AuthenticatedTopbarProps): React.ReactElement {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-rule bg-white/95 px-4 font-sans backdrop-blur-xs sm:px-6">
      {/* Left: Mobile trigger & Page Title / Breadcrumbs */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          aria-label="Open sidebar menu"
          className="rounded-md p-1.5 text-oven-black/70 transition-colors hover:bg-flour hover:text-oven-black focus:ring-2 focus:ring-verdigris focus:outline-none md:hidden"
        >
          <Menu className="size-5" />
        </button>

        <div>
          {title && (
            <h1 className="text-base font-bold tracking-tight text-oven-black sm:text-lg">
              {title}
            </h1>
          )}
          {breadcrumbs && breadcrumbs.length > 0 && (
            <nav aria-label="Breadcrumb" className="mt-0.5 flex items-center gap-1.5 text-sm text-oven-black/70">
              {breadcrumbs.map((crumb, idx) => (
                <span key={idx} className="flex items-center gap-1.5">
                  {idx > 0 && <span>/</span>}
                  {crumb.to ? (
                    <a href={crumb.to} className="transition-colors hover:text-verdigris">
                      {crumb.label}
                    </a>
                  ) : (
                    <span className="font-semibold text-oven-black">{crumb.label}</span>
                  )}
                </span>
              ))}
            </nav>
          )}
        </div>
      </div>

      {/* Right: Actions Slot & User Account Dropdown */}
      <div className="flex items-center gap-2 sm:gap-4">
        {actions && <div className="flex items-center gap-2">{actions}</div>}

        <div className="hidden h-6 w-px bg-[#E5E0D0] sm:block" />

        <UserAccountDropdown
          actor={actor}
          onSignOut={onSignOut}
          onProfileClick={onProfileClick}
          profilePath={profilePath}
        />
      </div>
    </header>
  );
}
