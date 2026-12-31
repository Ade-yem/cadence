/**
 * @file Master layout shell for the Cadence Client Admin Dashboard,
 * wiring dynamic navigation and the welcome splash into the shared AppShell.
 */

import React, { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  LayoutDashboard,
  Building2,
  Store,
  FolderTree,
  Sliders,
  Users,
  ShieldCheck,
  CalendarClock,
  Package,
  BadgePercent,
  BookOpen,
  ShoppingCart,
  Truck,
  Flame,
  CreditCard,
  Wallet,
  FileBarChart,
  ScrollText,
  Settings,
  User,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@repo/ui/auth/auth';
import { AppShell } from '@repo/ui/kit';
import { getClientAdminNavGroups } from './nav-config';
import { useTenant } from '../context/tenant-context';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { applyDocumentTitle, formatRoleLabel, getBusinessDisplayName } from '../business-identity';
import { useWelcomeSplash } from '../overview/useWelcomeSplash';
import { WelcomeSplash } from '../overview/components/WelcomeSplash';
import { DASHBOARD_HEADING_ID } from '../overview/components/DashboardHeader';

export interface BusinessAdminLayoutProps {
  children?: React.ReactNode;
}

const ICONS: Record<string, LucideIcon> = {
  LayoutDashboard,
  Building2,
  Store,
  FolderTree,
  Sliders,
  Users,
  ShieldCheck,
  CalendarClock,
  Package,
  BadgePercent,
  BookOpen,
  ShoppingCart,
  Truck,
  Flame,
  CreditCard,
  Wallet,
  FileBarChart,
  ScrollText,
  Settings,
  User,
};

const PHONE_SHORTCUTS = [
  '/business/dashboard',
  '/business/operations/orders',
  '/business/operations/inventory',
  '/business/operations/expenses',
];

export function BusinessAdminLayout({ children }: BusinessAdminLayoutProps): React.ReactElement {
  const { subscription, actor, authStatus, business, businessId, enabledModules } = useTenant();
  const auth = useAuth();
  const navigate = useNavigate();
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
  const businessName = getBusinessDisplayName(business);

  useEffect(() => applyDocumentTitle(document, `${businessName} Dashboard`), [businessName]);

  // Hand focus to the dashboard heading once the splash has been dismissed.
  useEffect(() => {
    if (previousPhase.current === 'leaving' && splash.phase === 'done') {
      document.getElementById(DASHBOARD_HEADING_ID)?.focus();
    }
    previousPhase.current = splash.phase;
  }, [splash.phase]);

  const handleSignOut = async () => {
    try {
      await auth.signOut();
      navigate('/login', { replace: true });
    } catch {
      // Stay on this page: going to /login with a live session would only bounce back.
    }
  };

  const navGroups = getClientAdminNavGroups({
    subscription,
    permissions: actor?.permissions ?? [],
    enabledModules,
  });

  return (
    <>
      <div inert={splashActive || undefined} aria-hidden={splashActive || undefined}>
        <AppShell
          groups={navGroups.map((group) => ({
            title: group.groupTitle,
            links: group.items.map((item) => {
              const Icon = ICONS[String(item.icon)] ?? Package;
              return {
                to: item.path,
                label: item.label,
                icon: <Icon aria-hidden="true" />,
                end: item.end,
              };
            }),
          }))}
          shortcuts={PHONE_SHORTCUTS}
          navigationLabel="Main"
          organisation={{ name: businessName, place: 'All branches', logoUrl: business.logoUrl }}
          person={{ name: actor?.fullName ?? '', role: formatRoleLabel(actor?.designation ?? '') }}
          accountLinks={
            hasClientPermission(actor, CLIENT_PERMISSIONS.SETTINGS_VIEW)
              ? [
                  {
                    to: '/business/settings',
                    label: 'Settings',
                    icon: <Settings size={18} aria-hidden="true" />,
                  },
                ]
              : []
          }
          onSignOut={() => void handleSignOut()}
        >
          {children || <Outlet />}
        </AppShell>
      </div>
      <WelcomeSplash
        phase={splash.phase}
        businessName={businessName}
        logoUrl={business.logoUrl}
        onSkip={splash.skip}
        onFadeEnd={splash.finishFade}
      />
    </>
  );
}
