/**
 * @file Master authenticated application layout unifying sidebar, topbar, and page content frame.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { AuthenticatedSidebar } from './AuthenticatedSidebar';
import { AuthenticatedTopbar } from './AuthenticatedTopbar';
import type { AuthenticatedAppLayoutProps } from './types';

/**
 * @description Master authenticated application shell coordinating responsive sidebar collapsing, topbar, and viewport scrolling.
 * @param {AuthenticatedAppLayoutProps} props - Layout child components and configuration.
 * @returns {React.ReactElement} Master application layout element.
 * @example
 * ```tsx
 * <AuthenticatedAppLayout actor={user} navGroups={OWNER_NAV_GROUPS}>
 *   <DashboardView />
 * </AuthenticatedAppLayout>
 * ```
 */
const SIDEBAR_STORAGE_KEY = 'tb_sidebar_collapsed';

export function AuthenticatedAppLayout({
  actor,
  navGroups,
  children,
  title,
  breadcrumbs,
  brandTitle = 'CADENCE',
  brandSubtitle,
  brandHomeHref = '/',
  navigationLabel,
  topbarActions,
  sidebarFooterSlot,
  onSignOut,
  onProfileClick,
  profilePath,
}: AuthenticatedAppLayoutProps): React.ReactElement {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
      } catch {
        return false;
      }
    }
    return false;
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    mainRef.current?.focus({ preventScroll: true });
    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
  }, [pathname]);

  const handleToggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  return (
    <div className="flex h-screen bg-flour text-oven-black overflow-hidden font-sans">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:rounded-lg focus:bg-white focus:text-oven-black focus:shadow-lg focus:ring-2 focus:ring-verdigris"
      >
        Skip to workspace content
      </a>
      {/* Shared Responsive Sidebar */}
      <AuthenticatedSidebar
        actor={actor}
        groups={navGroups}
        isCollapsed={isCollapsed}
        onToggleCollapse={handleToggleCollapse}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        brandTitle={brandTitle}
        brandSubtitle={brandSubtitle}
        brandHomeHref={brandHomeHref}
        navigationLabel={navigationLabel}
        footerSlot={sidebarFooterSlot}
      />

      {/* Main Content Area */}
      <div
        ref={scrollContainerRef}
        className="flex-1 flex flex-col min-w-0 max-w-full overflow-y-auto overflow-x-hidden"
      >
        <AuthenticatedTopbar
          actor={actor}
          title={title}
          breadcrumbs={breadcrumbs}
          actions={topbarActions}
          onToggleMobileSidebar={() => setMobileOpen(true)}
          onSignOut={onSignOut}
          onProfileClick={onProfileClick}
          profilePath={profilePath}
        />

        <main
          ref={mainRef}
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 sm:p-6 lg:p-8 max-w-380 mx-auto w-full min-w-0 focus:outline-none"
        >
          {children || <Outlet />}
        </main>
      </div>
    </div>
  );
}
