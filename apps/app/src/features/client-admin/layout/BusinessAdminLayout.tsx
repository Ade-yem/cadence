/**
 * @file Master layout shell for the Cadence Client Admin Dashboard,
 * wiring dynamic navigation, stateful sidebar collapsing, and the main page content frame.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { BusinessAdminSidebar } from './BusinessAdminSidebar';
import { BusinessAdminTopbar } from './BusinessAdminTopbar';
import { getClientAdminNavGroups } from './nav-config';
import { useTenant } from '../context/tenant-context';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { applyDocumentTitle, getBusinessDisplayName, getGreeting } from '../business-identity';
import { useWelcomeSplash } from '../overview/useWelcomeSplash';
import { WelcomeSplash } from '../overview/components/WelcomeSplash';
import { DASHBOARD_HEADING_ID } from '../overview/components/DashboardHeader';

export interface BusinessAdminLayoutProps {
  children?: React.ReactNode;
}

const SIDEBAR_STORAGE_KEY = 'cadence_biz_sidebar_collapsed';

export function BusinessAdminLayout({ children }: BusinessAdminLayoutProps): React.ReactElement {
  const { subscription, actor, authStatus, business, businessId, enabledModules } = useTenant();
  const location = useLocation();
  const onDashboard = /\/business\/dashboard\/?$/.test(location.pathname);
  const splash = useWelcomeSplash({
    tenantId: businessId,
    enabled:
      authStatus === 'ready' &&
      onDashboard &&
      hasClientPermission(actor, CLIENT_PERMISSIONS.OVERVIEW_VIEW),
  });
  const splashActive = splash.phase === 'visible' || splash.phase === 'leaving';
  const previousPhase = useRef(splash.phase);
  const [splashOpenedAt] = useState(() => new Date());
  const businessName = getBusinessDisplayName(business);

  useEffect(() => applyDocumentTitle(document, `${businessName} Dashboard`), [businessName]);

  // Hand focus to the dashboard heading once the splash has been dismissed.
  useEffect(() => {
    if (previousPhase.current === 'leaving' && splash.phase === 'done') {
      document.getElementById(DASHBOARD_HEADING_ID)?.focus();
    }
    previousPhase.current = splash.phase;
  }, [splash.phase]);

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

  const navGroups = getClientAdminNavGroups({
    subscription,
    permissions: actor?.permissions ?? [],
    enabledModules,
  });

  return (
    <>
      <div
        className="flex h-screen bg-flour text-oven-black overflow-hidden font-sans"
        inert={splashActive || undefined}
        aria-hidden={splashActive || undefined}
      >
        {/* Sidebar Navigation */}
        <BusinessAdminSidebar
          groups={navGroups}
          isCollapsed={isCollapsed}
          onToggleCollapse={handleToggleCollapse}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />

        {/* Main Content Viewport */}
        <div className="flex-1 flex flex-col min-w-0 max-w-full overflow-y-auto overflow-x-hidden">
          <BusinessAdminTopbar onToggleSidebar={() => setMobileOpen(true)} />

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full min-w-0">
            {children || <Outlet />}
          </main>
        </div>
      </div>
      <WelcomeSplash
        phase={splash.phase}
        businessName={getBusinessDisplayName(business)}
        logoUrl={business.logoUrl}
        greeting={getGreeting(splashOpenedAt, actor?.fullName)}
        onSkip={splash.skip}
        onFadeEnd={splash.finishFade}
      />
    </>
  );
}
