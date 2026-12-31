/**
 * @file Reusable user account dropdown menu displaying actor profile, designation, and sign out.
 */

import React, { useState, useRef, useEffect } from 'react';
import { User, LogOut, ChevronDown, ShieldCheck, Building, MapPin } from 'lucide-react';
import type { UserAccountDropdownProps } from './types';
import { useAuth } from '@repo/ui/auth/auth';

/**
 * @description Accessible user dropdown menu displaying authenticated actor profile and session actions.
 * @param {UserAccountDropdownProps} props - Dropdown properties.
 * @returns {React.ReactElement} User account dropdown element.
 * @example
 * ```tsx
 * <UserAccountDropdown actor={currentActor} onSignOut={handleSignOut} />
 * ```
 */
export function UserAccountDropdown({
  actor,
  onSignOut,
  onProfileClick,
  profilePath = '/workspace/profile',
  isOpen: controlledIsOpen,
  showEmail = false,
  showChevron = true,
}: UserAccountDropdownProps): React.ReactElement {
  const auth = useAuth();
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isDropdownOpen = controlledIsOpen !== undefined ? controlledIsOpen : internalIsOpen;

  // Dismiss on Escape key press
  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInternalIsOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDropdownOpen]);

  // Dismiss on outside click
  useEffect(() => {
    if (!isDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setInternalIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isDropdownOpen]);

  const initials =
    actor.initials ||
    actor.fullName
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

  const handleSignOutClick = async () => {
    setInternalIsOpen(false);
    if (onSignOut) {
      await onSignOut();
      return;
    }
    if (auth.status !== 'unavailable') {
      await auth.signOut();
    }
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
  };

  const handleProfileClick = () => {
    setInternalIsOpen(false);
    if (onProfileClick) onProfileClick();
    else if (profilePath && typeof window !== 'undefined') window.location.href = profilePath;
  };

  return (
    <div className="relative inline-block text-left font-sans" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        id="user-menu-button"
        aria-haspopup="menu"
        aria-expanded={isDropdownOpen}
        onClick={() => setInternalIsOpen((prev) => !prev)}
        className="flex cursor-pointer items-center gap-2.5 rounded-full p-1 transition-colors hover:bg-flour focus:ring-2 focus:ring-verdigris focus:outline-none sm:rounded-lg"
      >
        {/* Avatar circle with online status indicator */}
        <div className="relative shrink-0">
          {actor.avatarUrl ? (
            <img
              src={actor.avatarUrl}
              alt={actor.fullName}
              className="size-8 rounded-full object-cover shadow-xs ring-1 ring-verdigris/25"
            />
          ) : showEmail ? (
            <div className="flex size-8 items-center justify-center rounded-full bg-[#E5E7EB] text-xs font-semibold text-[#4B5563] shadow-xs">
              <User className="size-4.5 text-[#9CA3AF]" />
              <span className="sr-only">{initials}</span>
            </div>
          ) : (
            <div className="flex size-8 items-center justify-center rounded-full bg-verdigris text-xs font-bold text-flour shadow-xs ring-1 ring-verdigris/25">
              {initials}
            </div>
          )}
          <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-[#22C55E] ring-2 ring-white" />
        </div>

        {/* Actor Info (Hidden on small mobile) */}
        <div className="hidden sm:flex flex-col text-left max-w-45 md:max-w-55">
          <span className="text-xs sm:text-sm font-semibold text-oven-black leading-tight truncate">
            {actor.fullName}
          </span>
          <span className="mt-0.5 truncate text-[11px] leading-tight font-medium text-oven-black/60">
            {showEmail && actor.email ? actor.email : actor.designation}
          </span>
          {showEmail && actor.email && actor.designation && (
            <span className="sr-only">{actor.designation}</span>
          )}
        </div>

        {showChevron && (
          <ChevronDown
            className={`w-4 h-4 text-oven-black/50 transition-transform duration-150 hidden sm:block ${
              isDropdownOpen ? 'rotate-180 text-verdigris' : ''
            }`}
          />
        )}
      </button>

      {/* Dropdown Menu Panel */}
      {isDropdownOpen && (
        <div
          role="menu"
          aria-labelledby="user-menu-button"
          className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl bg-white border border-rule shadow-lg py-2 z-50 animate-fade-in focus:outline-none"
        >
          {/* Header Profile Section */}
          <div className="border-b border-[#E5E0D0] bg-[#F9F7F1]/50 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-verdigris text-sm font-bold text-flour shadow-xs">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-oven-black">{actor.fullName}</p>
                <p className="truncate text-xs text-oven-black/70">{actor.email}</p>
              </div>
            </div>

            {/* Designation / Role Badge */}
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded border border-verdigris/20 bg-verdigris/10 px-2.5 py-0.5 text-xs font-bold tracking-wider text-verdigris">
                <ShieldCheck className="size-3.5 text-verdigris" />
                {actor.roleBadge || actor.designation}
              </span>
            </div>

            {/* Optional Tenant & Branch */}
            {(actor.tenantName || actor.branchName) && (
              <div className="mt-2.5 space-y-1 border-t border-[#E5E0D0]/60 pt-2 text-xs text-oven-black/80">
                {actor.tenantName && (
                  <div className="flex items-center gap-1.5 truncate">
                    <Building className="w-3.5 h-3.5 text-copper shrink-0" />
                    <span className="truncate">{actor.tenantName}</span>
                  </div>
                )}
                {actor.branchName && (
                  <div className="flex items-center gap-1.5 truncate">
                    <MapPin className="size-3.5 shrink-0 text-verdigris" />
                    <span className="truncate">{actor.branchName}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action Links */}
          <div className="py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={handleProfileClick}
              className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-oven-black transition-colors hover:bg-flour"
            >
              <User className="size-4 text-verdigris" />
              <span>Profile Details</span>
            </button>
          </div>

          {/* Sign Out Action */}
          <div className="border-t border-[#E5E0D0] pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOutClick}
              className="w-full text-left px-4 py-2.5 text-sm text-status-unbalanced hover:bg-[#FDF2F2] flex items-center gap-2.5 transition-colors cursor-pointer font-semibold"
            >
              <LogOut className="w-4 h-4 text-status-unbalanced" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
