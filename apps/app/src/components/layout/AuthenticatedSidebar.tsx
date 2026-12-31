/**
 * @file Reusable authenticated application sidebar with clean minimal white styling, hover-to-expand rail on desktop, and dedicated slide-in drawer on mobile.
 */

import React, { useState, useEffect } from 'react';
import { NavLink, Link } from 'react-router';
import {
  LayoutDashboard,
  TrendingUp,
  Building2,
  CreditCard,
  Layers,
  Receipt,
  Users,
  LifeBuoy,
  Bell,
  Settings,
  PanelLeftClose,
  X,
  ClipboardList,
  Files,
  History,
  CalendarDays,
  UserRound,
  Store,
  DollarSign,
  Package,
  FileText,
  Clock,
  Sparkles,
  Shield,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import { filterNavGroupsByPermissions } from './permission-filter';
import type { AuthenticatedSidebarProps, LayoutNavItem } from './types';

const ICON_REGISTRY: Record<string, React.ReactElement> = {
  LayoutDashboard: <LayoutDashboard className="size-5 shrink-0" />,
  TrendingUp: <TrendingUp className="size-5 shrink-0" />,
  Building2: <Building2 className="size-5 shrink-0" />,
  CreditCard: <CreditCard className="size-5 shrink-0" />,
  Layers: <Layers className="size-5 shrink-0" />,
  Receipt: <Receipt className="size-5 shrink-0" />,
  Users: <Users className="size-5 shrink-0" />,
  LifeBuoy: <LifeBuoy className="size-5 shrink-0" />,
  Bell: <Bell className="size-5 shrink-0" />,
  Settings: <Settings className="size-5 shrink-0" />,
  ClipboardList: <ClipboardList className="size-5 shrink-0" />,
  Files: <Files className="size-5 shrink-0" />,
  History: <History className="size-5 shrink-0" />,
  CalendarDays: <CalendarDays className="size-5 shrink-0" />,
  UserRound: <UserRound className="size-5 shrink-0" />,
  Store: <Store className="size-5 shrink-0" />,
  DollarSign: <DollarSign className="size-5 shrink-0" />,
  Package: <Package className="size-5 shrink-0" />,
  FileText: <FileText className="size-5 shrink-0" />,
  Clock: <Clock className="size-5 shrink-0" />,
  Sparkles: <Sparkles className="size-5 shrink-0" />,
  Shield: <Shield className="size-5 shrink-0" />,
  ShieldAlert: <ShieldAlert className="size-5 shrink-0" />,
  Lock: <Lock className="size-5 shrink-0" />,
};

function renderItemIcon(icon: LayoutNavItem['icon']): React.ReactElement {
  if (React.isValidElement(icon)) return icon;
  if (typeof icon === 'string' && ICON_REGISTRY[icon]) return ICON_REGISTRY[icon];
  return <Sparkles className="size-5 shrink-0" />;
}

interface SidebarBodyProps {
  actor: AuthenticatedSidebarProps['actor'];
  visibleGroups: ReturnType<typeof filterNavGroupsByPermissions>;
  isExpanded: boolean;
  isMobile: boolean;
  isCollapsed: boolean;
  onToggleCollapse?: () => void;
  onCloseMobile?: () => void;
  brandTitle: string;
  brandSubtitle?: string;
  brandHomeHref: string;
  footerSlot?: React.ReactNode;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
  isFloatingHover?: boolean;
}

/**
 * @description Renders internal sidebar brand, scope badge, and navigation items.
 * @param {SidebarBodyProps} props - Internal sidebar properties.
 * @returns {React.ReactElement} Internal sidebar element.
 */
function SidebarBody({
  actor,
  visibleGroups,
  isExpanded,
  isMobile,
  isCollapsed,
  onToggleCollapse,
  onCloseMobile,
  brandTitle,
  brandSubtitle,
  brandHomeHref,
  footerSlot,
  onHoverStart,
  onHoverEnd,
  isFloatingHover = false,
}: SidebarBodyProps): React.ReactElement {
  return (
    <div
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      className={`flex h-full flex-col border-r border-rule bg-white font-sans text-oven-black select-none ${isMobile
        ? 'w-full rounded-none'
        : 'rounded-t-2xl transition-all duration-200 md:rounded-r-2xl'
        } overflow-hidden ${isFloatingHover ? 'shadow-2xl ring-1 ring-oven-black/10' : 'shadow-xs'}`}
    >
      {/* Brand Header */}
      <div
        className={`flex h-14 items-center ${!isExpanded ? 'justify-center' : 'justify-between px-4'
          } shrink-0 border-b border-[#E5E0D0]`}
      >
        <Link
          to={brandHomeHref}
          onClick={isMobile ? onCloseMobile : undefined}
          className="flex items-center gap-2.5 overflow-hidden"
        >
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-verdigris text-flour shadow-xs">
            <svg
              className="size-4"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <path
                d="M4 15C4 10.5 7.5 7 12 7C16.5 7 20 10.5 20 15C20 16 19 17 18 17H6C5 17 4 16 4 15Z"
                fill="#F6F3EA"
              />
              <path
                d="M9 13V10M12 13V9M15 13V10"
                stroke="#A9501A"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </div>
          {isExpanded && (
            <div className="flex flex-col leading-none">
              <div className="flex items-center text-sm font-extrabold tracking-tight uppercase">
                <span className="sr-only">{brandTitle}</span>
                <span className="text-verdigris">CADENCE</span>
                <span className="ml-1 text-[#A9501A]">PLATFORM</span>
              </div>
              {brandSubtitle && (
                <span className="mt-0.5 inline-block w-fit rounded bg-verdigris/10 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-verdigris">
                  {brandSubtitle}
                </span>
              )}
            </div>
          )}
        </Link>

        {isExpanded && (
          <div className="flex items-center gap-1">
            {!isMobile && onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                title={isCollapsed ? 'Pin expanded' : 'Collapse sidebar'}
                aria-label={isCollapsed ? 'Pin expanded' : 'Collapse sidebar'}
                className="cursor-pointer rounded-lg p-1.5 text-oven-black/50 transition-colors hover:bg-flour hover:text-oven-black"
              >
                <PanelLeftClose className="size-4" />
              </button>
            )}
            {isMobile && onCloseMobile && (
              <button
                type="button"
                aria-label="Close navigation"
                onClick={onCloseMobile}
                className="cursor-pointer rounded-lg p-1.5 text-oven-black/60 transition-colors hover:bg-flour hover:text-oven-black"
              >
                <X className="size-5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tenant & Branch Scope Badge */}
      {isExpanded && (actor.tenantName || actor.branchName) && (
        <div className="shrink-0 border-b border-[#E5E0D0] bg-[#F9F7F1] px-4 py-2 text-xs">
          {actor.tenantName && (
            <div className="truncate leading-tight font-bold text-oven-black">
              {actor.tenantName}
            </div>
          )}
          {actor.branchName && (
            <div className="mt-0.5 truncate text-[11px] font-semibold text-verdigris">
              {actor.branchName}
            </div>
          )}
        </div>
      )}

      {/* Navigation Groups */}
      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-4">
        {visibleGroups.map((group, groupIdx) => (
          <div key={`${group.groupTitle}-${groupIdx}`} className="space-y-1">
            {groupIdx > 0 && <div className="mx-1.5 my-2.5 border-t border-[#E5E0D0]" />}
            {isExpanded && (
              <h2 className="px-3 py-1 text-xs font-bold tracking-wider text-oven-black/50">
                {group.groupTitle}
              </h2>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.end}
                    title={!isExpanded ? item.label : undefined}
                    onClick={() => {
                      if (isMobile && onCloseMobile) onCloseMobile();
                      if (onHoverEnd) onHoverEnd();
                    }}
                    className={({ isActive }) =>
                      `flex items-center ${!isExpanded
                        ? 'justify-center w-11 h-11 mx-auto'
                        : 'justify-between px-3.5 py-2.5'
                      } rounded-xl text-[15px] transition-all ${isActive
                        ? 'bg-[#EFEBDB] text-oven-black font-semibold shadow-2xs'
                        : 'text-oven-black/80 font-medium hover:text-oven-black hover:bg-flour'
                      }`
                    }
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {renderItemIcon(item.icon)}
                      {isExpanded && <span className="truncate">{item.label}</span>}
                    </div>
                    {isExpanded && item.badge && (
                      <span className="shrink-0 rounded-full bg-oven-black/10 px-2 py-0.5 text-xs font-semibold text-oven-black">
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

      {/* Optional Custom Footer Slot */}
      {footerSlot && (
        <div className="shrink-0 space-y-2 border-t border-[#E5E0D0] bg-[#F9F7F1]/40 p-3">
          {footerSlot}
        </div>
      )}
    </div>
  );
}

/**
 * @description Master authenticated sidebar with hover-expansion in collapsed rail mode, increased typography, and dedicated mobile drawer.
 * @param {AuthenticatedSidebarProps} props - Component properties.
 * @returns {React.ReactElement} Reusable sidebar component.
 */
export function AuthenticatedSidebar({
  actor,
  groups,
  isCollapsed,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  brandTitle = 'CADENCE',
  brandSubtitle,
  brandHomeHref = '/',
  footerSlot,
}: AuthenticatedSidebarProps): React.ReactElement {
  const [isHovered, setIsHovered] = useState(false);
  const visibleGroups = filterNavGroupsByPermissions(groups, actor.permissions);

  // Background scroll lock and escape key dismissal for mobile drawer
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

  // Desktop hover expansion state
  const isDesktopExpanded = !isCollapsed || isHovered;
  const isFloatingHover = isCollapsed && isHovered;
  const sidebarWidth = isDesktopExpanded ? 'w-64' : 'w-16';

  return (
    <>
      {/* Desktop Sticky Rail (Hidden on mobile) */}
      <aside
        className={`sticky top-0 z-30 hidden h-screen shrink-0 transition-all duration-200 md:block ${sidebarWidth}`}
      >
        <SidebarBody
          actor={actor}
          visibleGroups={visibleGroups}
          isExpanded={isDesktopExpanded}
          isMobile={false}
          isCollapsed={isCollapsed}
          onToggleCollapse={onToggleCollapse}
          onCloseMobile={onCloseMobile}
          brandTitle={brandTitle}
          brandSubtitle={brandSubtitle}
          brandHomeHref={brandHomeHref}
          footerSlot={footerSlot}
          onHoverStart={() => {
            if (isCollapsed) setIsHovered(true);
          }}
          onHoverEnd={() => {
            if (isCollapsed) setIsHovered(false);
          }}
          isFloatingHover={isFloatingHover}
        />
      </aside>

      {/* Dedicated Mobile Navigation Drawer (Hidden on desktop) */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation drawer"
          className="fixed inset-0 z-50 flex md:hidden"
        >
          {/* Backdrop Overlay */}
          <div
            className="fixed inset-0 bg-oven-black/40 backdrop-blur-xs transition-opacity duration-300"
            onClick={onCloseMobile}
            aria-hidden="true"
          />

          {/* Slide-In Drawer Panel: always expanded with full icons and labels */}
          <div className="relative z-50 flex w-72 max-w-[85vw] flex-1 translate-x-0 transform flex-col bg-white shadow-2xl transition-transform duration-300 sm:w-80">
            <SidebarBody
              actor={actor}
              visibleGroups={visibleGroups}
              isExpanded={true}
              isMobile={true}
              isCollapsed={false}
              onCloseMobile={onCloseMobile}
              brandTitle={brandTitle}
              brandSubtitle={brandSubtitle}
              brandHomeHref={brandHomeHref}
              footerSlot={footerSlot}
            />
          </div>
        </div>
      )}
    </>
  );
}
