/**
 * @file Client Admin top navigation bar matching the Platform Admin topbar layout,
 * incorporating page title, business name, status pill, notifications, and profile.
 */

import React, { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { Menu, Bell } from 'lucide-react';
import { UserAccountDropdown } from '../../../components/layout/UserAccountDropdown';
import { useAuth } from '../../integration/auth';
import { useTenant } from '../context/tenant-context';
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
export function BusinessAdminTopbar({
  onToggleSidebar,
}: BusinessAdminTopbarProps): React.ReactElement {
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
    <header className="sticky top-0 z-20 py-4 h-20 bg-white/95 backdrop-blur-xs border-b border-[#E5E0D0] px-4 sm:px-6 md:px-8 flex items-center justify-between font-sans">
      {/* Left: Mobile Trigger & Route Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Open sidebar menu"
          className="md:hidden p-2 rounded-lg text-oven-black/70 hover:text-oven-black hover:bg-flour transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Right: Notifications & Profile */}
      <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
        {/* Notifications Icon Button (no fabricated unread badge) */}
        {/* Todo - Implement notifications */}
        <button
          type="button"
          aria-label="View notifications"
          className="relative p-2 rounded-lg text-oven-black/70 hover:text-oven-black hover:bg-flour transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris cursor-pointer"
        >
          <Bell className="w-8 h-8" />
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
