/**
 * @file Client Admin top navigation bar matching the Platform Admin topbar layout,
 * incorporating page title, business name, status pill, notifications, and profile.
 */

import React, { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Menu, Bell } from 'lucide-react';
import { UserAccountDropdown } from '../../../components/layout/UserAccountDropdown';
import { useAuth } from '../../integration/auth';
import { useTenant } from '../context/TenantContext';
import { formatRoleLabel } from '../business-identity';

export interface BusinessAdminTopbarProps {
  /** Callback to trigger mobile sidebar toggle. */
  onToggleSidebar: () => void;
}

/**
 * @description Topbar for the Client Business Admin dashboard displaying mobile menu trigger,
 * notifications, and user profile.
 * Strictly scoped to the authenticated tenant (no cross-tenant data leaks).
 * @param {BusinessAdminTopbarProps} props - Topbar properties.
 * @returns {React.ReactElement} Business topbar element.
 */
export function BusinessAdminTopbar({ onToggleSidebar }: BusinessAdminTopbarProps): React.ReactElement {
  const navigate = useNavigate();
  const auth = useAuth();
  const { actor } = useTenant();

  const handleSignOut = async () => {
    try {
      await auth.signOut();
      navigate('/login', { replace: true });
    } catch {
      // Keep the user on the current route if sign-out fails rather than bouncing to /login with an active session.
    }
  };

  const normalizedActor = useMemo(() => {
    if (!actor) return undefined;
    const roleLabel = formatRoleLabel(actor.designation);
    return {
      ...actor,
      designation: roleLabel || actor.designation,
      roleBadge: actor.roleBadge ? formatRoleLabel(actor.roleBadge) : undefined,
    };
  }, [actor]);

  return (
    <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-[#E5E0D0] bg-white/95 p-4 font-sans backdrop-blur-xs sm:px-6 md:px-8">
      {/* Left: Mobile Trigger & Route Title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Open sidebar menu"
          className="rounded-lg p-2 text-oven-black/70 transition-colors hover:bg-flour hover:text-oven-black focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris md:hidden"
        >
          <Menu className="size-5" />
        </button>
      </div>

      {/* Right: Notifications & Profile */}
      <div className="flex shrink-0 items-center gap-2.5 sm:gap-3.5">
        {/* Notifications Icon Button (no fabricated unread badge) */}
        {/* Todo - Implement notifications */}
        <button
          type="button"
          aria-label="View notifications"
          className="relative cursor-pointer rounded-lg p-2 text-oven-black/70 transition-colors hover:bg-flour hover:text-oven-black focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
        >
          <Bell className="size-8" />
        </button>

        {normalizedActor && (
          <>
            <span className="h-8 w-px bg-[#E5E0D0]" aria-hidden="true" />
            <UserAccountDropdown
              actor={normalizedActor}
              onSignOut={handleSignOut}
              showEmail={false}
              showChevron={true}
              profilePath="/business/profile"
            />
          </>
        )}
      </div>
    </header>
  );
}
