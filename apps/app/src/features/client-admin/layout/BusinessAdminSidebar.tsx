/**
 * @file Collapsible and responsive navigation sidebar for the Client Admin Dashboard,
 * adopting the Platform Admin clean white rail with hover-expansion and mobile drawer.
 */

import React, { useState, useEffect } from 'react';
import { NavLink, Link } from 'react-router';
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
  ShoppingCart,
  Truck,
  Flame,
  CreditCard,
  Wallet,
  FileBarChart,
  Settings,
  PanelLeftClose,
  X,
} from 'lucide-react';
import type { LayoutNavGroup } from '../../../components/layout/types';
import { useTenant } from '../context/tenant-context';
import { formatRoleLabel, getBusinessDisplayName } from '../business-identity';
import cadenceLogoUrl from '@repo/ui/assets/logo-light.svg';
import cadenceMarkUrl from '@repo/ui/assets/favicon.svg';

export interface BusinessAdminSidebarProps {
  groups: LayoutNavGroup[];
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ICON_MAP: Record<string, React.ReactElement> = {
  LayoutDashboard: <LayoutDashboard className="w-5 h-5 shrink-0" />,
  Building2: <Building2 className="w-5 h-5 shrink-0" />,
  Store: <Store className="w-5 h-5 shrink-0" />,
  FolderTree: <FolderTree className="w-5 h-5 shrink-0" />,
  Sliders: <Sliders className="w-5 h-5 shrink-0" />,
  Users: <Users className="w-5 h-5 shrink-0" />,
  ShieldCheck: <ShieldCheck className="w-5 h-5 shrink-0" />,
  CalendarClock: <CalendarClock className="w-5 h-5 shrink-0" />,
  Package: <Package className="w-5 h-5 shrink-0" />,
  BadgePercent: <BadgePercent className="w-5 h-5 shrink-0" />,
  ShoppingCart: <ShoppingCart className="w-5 h-5 shrink-0" />,
  Truck: <Truck className="w-5 h-5 shrink-0" />,
  Flame: <Flame className="w-5 h-5 shrink-0" />,
  CreditCard: <CreditCard className="w-5 h-5 shrink-0" />,
  Wallet: <Wallet className="w-5 h-5 shrink-0" />,
  FileBarChart: <FileBarChart className="w-5 h-5 shrink-0" />,
  Settings: <Settings className="w-5 h-5 shrink-0" />,
};

interface SidebarBodyProps {
  groups: LayoutNavGroup[];
  isExpanded: boolean;
  isMobile: boolean;
  isCollapsed: boolean;
  onToggle?: () => void;
  onCloseMobile?: () => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
  isFloatingHover?: boolean;
}

function SidebarBody({
  groups,
  isExpanded,
  isMobile,
  isCollapsed,
  onToggle,
  onCloseMobile,
  onHoverStart,
  onHoverEnd,
  isFloatingHover = false,
}: SidebarBodyProps): React.ReactElement {
  const { business, subscription } = useTenant();

  return (
    <div
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      className={`flex flex-col h-full bg-white text-oven-black border-r border-rule font-sans select-none ${
        isMobile
          ? 'w-full rounded-none'
          : 'rounded-t-none md:rounded-tr-none md:rounded-br-2xl transition-all duration-200'
      } overflow-hidden ${isFloatingHover ? 'shadow-2xl ring-1 ring-oven-black/10' : 'shadow-xs'}`}
    >
      {/* Brand Header */}
      <div
        className={`h-20 flex items-center ${
          !isExpanded ? 'justify-center' : 'justify-between px-4'
        } border-b border-[#E5E0D0] shrink-0`}
      >
        <Link
          to="/business/dashboard"
          onClick={isMobile ? onCloseMobile : undefined}
          className="flex items-center gap-2.5 overflow-hidden rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
          aria-label="Cadence Dashboard"
        >
          {isExpanded ? (
            <img src={cadenceLogoUrl} alt="Cadence" className="h-9 w-auto rounded-md" />
          ) : (
            <img
              src={cadenceMarkUrl}
              alt="Cadence"
              className="w-8 h-8 rounded-lg shadow-xs shrink-0"
            />
          )}
        </Link>

        {isExpanded && (
          <div className="flex items-center gap-1">
            {!isMobile && onToggle && (
              <button
                type="button"
                onClick={onToggle}
                title={isCollapsed ? 'Pin expanded' : 'Collapse sidebar'}
                aria-label={isCollapsed ? 'Pin expanded' : 'Collapse sidebar'}
                className="p-1.5 text-oven-black/50 hover:text-oven-black hover:bg-flour rounded-lg transition-colors cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )}
            {isMobile && onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation"
                className="p-1.5 text-oven-black/60 hover:text-oven-black hover:bg-flour rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-4">
        {groups.map((group, groupIdx) => (
          <div key={group.groupTitle} className="space-y-1">
            {groupIdx > 0 && <div className="border-t border-[#E5E0D0] my-2.5 mx-1.5" />}
            {isExpanded && (
              <h2 className="px-3 pt-1 pb-1 text-xs font-bold tracking-wider text-oven-black/50">
                {group.groupTitle}
              </h2>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.end}
                    onClick={() => {
                      if (isMobile && onCloseMobile) onCloseMobile();
                      if (onHoverEnd) onHoverEnd();
                    }}
                    title={!isExpanded ? item.label : undefined}
                    className={({ isActive }) =>
                      `flex items-center ${
                        !isExpanded
                          ? 'justify-center w-11 h-11 mx-auto'
                          : 'justify-between px-3.5 py-2.5'
                      } rounded-xl text-[15px] transition-all ${
                        isActive
                          ? 'bg-ledger text-oven-black font-semibold shadow-2xs'
                          : 'text-oven-black/80 font-medium hover:text-oven-black hover:bg-flour'
                      }`
                    }
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {ICON_MAP[typeof item.icon === 'string' ? item.icon : 'LayoutDashboard'] || (
                        <LayoutDashboard className="w-5 h-5 shrink-0" />
                      )}
                      {isExpanded && <span className="truncate">{item.label}</span>}
                    </div>
                    {isExpanded && item.badge && (
                      <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-oven-black/10 text-oven-black shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Footer info in expanded mode */}
      {isExpanded && (
        <div className="p-3 border-t border-[#E5E0D0] bg-flour/30 text-xs text-oven-black/60 flex items-center justify-between">
          <div className="flex flex-col truncate pr-2">
            <span className="truncate font-semibold text-oven-black">
              {getBusinessDisplayName(business)}
            </span>
            {subscription && (
              <span className="text-[11px] text-oven-black/50">{subscription.planName} plan</span>
            )}
          </div>
          {subscription && (
            <span className="font-semibold text-verdigris tracking-wide text-[11px] bg-verdigris/10 px-2 py-0.5 rounded-full shrink-0">
              {formatRoleLabel(subscription.tier)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function BusinessAdminSidebar({
  groups,
  isCollapsed,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
}: BusinessAdminSidebarProps): React.ReactElement {
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && onCloseMobile) {
        onCloseMobile();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  const isDesktopExpanded = !isCollapsed || isHovered;
  const isFloatingHover = isCollapsed && isHovered;
  const sidebarWidth = isDesktopExpanded ? 'w-64' : 'w-16';

  return (
    <>
      {/* Desktop Sticky Rail (Hidden on mobile) */}
      <aside
        className={`hidden md:block shrink-0 transition-all duration-200 z-30 sticky top-0 h-screen ${sidebarWidth}`}
      >
        <SidebarBody
          groups={groups}
          isExpanded={isDesktopExpanded}
          isMobile={false}
          isCollapsed={isCollapsed}
          onToggle={onToggleCollapse}
          onCloseMobile={onCloseMobile}
          onHoverStart={() => {
            if (isCollapsed) setIsHovered(true);
          }}
          onHoverEnd={() => {
            if (isCollapsed) setIsHovered(false);
          }}
          isFloatingHover={isFloatingHover}
        />
      </aside>

      {/* Mobile Drawer (Hidden on desktop) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />

          {/* Drawer Content */}
          <div className="relative flex-1 flex flex-col max-w-xs w-full bg-white shadow-xl z-10">
            <SidebarBody
              groups={groups}
              isExpanded={true}
              isMobile={true}
              isCollapsed={false}
              onCloseMobile={onCloseMobile}
            />
          </div>
        </div>
      )}
    </>
  );
}
