import { AssignedAccess, canOpenStaffPath } from './policy';
import { useAuth, type Department } from '@repo/ui/auth/auth';
/** @file Shared staff shell; department pages supply only their own authorized UI. */
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import {
  LayoutDashboard,
  ClipboardList,
  Files,
  History,
  CalendarDays,
  UserRound,
  Menu,
  X,
  LogOut,
  ShieldCheck,
  PackagePlus,
  BookOpen,
  Wallet,
  ShoppingBasket,
  Boxes,
  Truck,
  Users,
  ReceiptText,
  ClipboardCheck,
  AlertTriangle,
  Clock3,
  MapPin,
  type LucideIcon,
} from 'lucide-react';
import { Logo } from '@repo/ui/component/Logo';
import { getStaffNavigation, type StaffAccess } from './access';
interface Props {
  base: string;
  department: string;
  children: ReactNode;
  dialog?: ReactNode;
  extraLinks?: { path: string; label: string }[];
  navigationLabels?: Record<string, string>;
  navigationLinks?: { path: string; label: string }[];
  /** Hide the pending-work link where no sync queue exists yet. */
  showSyncLink?: boolean;
}
const navigationIcons = {
  '/workspace': LayoutDashboard,
  '/workspace/tasks': ClipboardList,
  '/workspace/records': Files,
  '/workspace/history': History,
  '/workspace/schedule': CalendarDays,
  '/workspace/profile': UserRound,
};
type NavGroup = 'Overview' | 'Operations' | 'Directory' | 'Me';
const linkMeta: Record<string, { Icon: LucideIcon; group: NavGroup }> = {
  '': { Icon: LayoutDashboard, group: 'Overview' },
  '/receipts/new': { Icon: PackagePlus, group: 'Operations' },
  '/batches/new': { Icon: PackagePlus, group: 'Operations' },
  '/orders/new': { Icon: ReceiptText, group: 'Operations' },
  '/records': { Icon: BookOpen, group: 'Operations' },
  '/receipts': { Icon: BookOpen, group: 'Operations' },
  '/purchase-orders': { Icon: ClipboardList, group: 'Operations' },
  '/expenses': { Icon: Wallet, group: 'Operations' },
  '/transfers': { Icon: Truck, group: 'Operations' },
  '/fulfilment': { Icon: ReceiptText, group: 'Operations' },
  '/counts': { Icon: ClipboardCheck, group: 'Operations' },
  '/credits': { Icon: Wallet, group: 'Operations' },
  '/stock': { Icon: Boxes, group: 'Operations' },
  '/incidents': { Icon: AlertTriangle, group: 'Operations' },
  '/shift': { Icon: Clock3, group: 'Operations' },
  '/tasks': { Icon: ClipboardList, group: 'Operations' },
  '/catalogue': { Icon: ShoppingBasket, group: 'Directory' },
  '/suppliers': { Icon: Truck, group: 'Directory' },
  '/customers': { Icon: Users, group: 'Directory' },
  '/history': { Icon: History, group: 'Me' },
  '/schedule': { Icon: CalendarDays, group: 'Me' },
  '/profile': { Icon: UserRound, group: 'Me' },
};
const groupOrder: NavGroup[] = ['Overview', 'Operations', 'Directory', 'Me'];
const groupCaption: Record<NavGroup, string | null> = {
  Overview: null,
  Operations: 'Operations',
  Directory: 'Directory',
  Me: 'You',
};
/** Groups supplied links by purpose, keeping their order within each group. */
function groupLinks(base: string, links: { path: string; label: string }[]) {
  const withMeta = links.map((link) => ({
    ...link,
    ...(linkMeta[link.path.slice(base.length)] ?? { Icon: Files, group: 'Operations' as const }),
  }));
  return groupOrder
    .map((group) => ({ group, links: withMeta.filter((link) => link.group === group) }))
    .filter((entry) => entry.links.length > 0);
}
/**
 * @description Keeps the approved navigation, typography and layout identical across staff departments.
 * @param props Department-specific identity, access hints and page content; no auth is established here.
 * @returns Shared responsive staff presentation shell.
 */
export function StaffShell({
  base,
  department,
  children,
  dialog,
  extraLinks = [],
  navigationLabels = {},
  navigationLinks,
  showSyncLink = true,
}: Props) {
  const auth = useAuth();
  const [logoutError, setLogoutError] = useState('');
  const assigned = useContext(AssignedAccess);
  const effectiveAccess: StaffAccess = assigned ?? { enabledModules: [], permissions: [] };
  const name = auth.session?.displayName ?? '';
  const role = auth.session?.role ?? '';
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('');
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    document.getElementById('staff-content')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="sw-root">
      <a className="sw-skip" href="#staff-content">
        Skip to workspace content
      </a>
      {menuOpen && (
        <button
          className="sw-menu-backdrop"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside className={`sw-sidebar ${menuOpen ? 'is-open' : ''}`}>
        <Logo variant="dark" to={base} className="sw-brand" />
        <div className="sw-workspace-id">
          <span className="sw-workspace-symbol">
            <ClipboardList size={20} />
          </span>
          <div>
            <strong>{department}</strong>
            <p>{auth.session?.tenantName ?? 'Business workspace'}</p>
          </div>
        </div>
        {!navigationLinks && <p className="sw-nav-caption">My workspace</p>}
        <nav aria-label="Staff navigation" onClick={() => setMenuOpen(false)}>
          {navigationLinks
            ? groupLinks(base, navigationLinks).map(({ group, links }) => (
                <div className="sw-nav-group" key={group}>
                  {groupCaption[group] && (
                    <p className="sw-nav-caption" aria-hidden="true">
                      {groupCaption[group]}
                    </p>
                  )}
                  {links.map(({ path, label, Icon }) => (
                    <NavLink end={path === base} key={path} to={path}>
                      <Icon size={18} strokeWidth={1.6} aria-hidden="true" />
                      <span>{label}</span>
                    </NavLink>
                  ))}
                </div>
              ))
            : getStaffNavigation(effectiveAccess)
                .filter(
                  (item) =>
                    !assigned ||
                    canOpenStaffPath(
                      department.toLowerCase() as Department,
                      item.path.replace('/workspace', ''),
                      effectiveAccess
                    )
                )
                .map((item) => {
                  const Icon = navigationIcons[item.path as keyof typeof navigationIcons];
                  return (
                    <NavLink
                      end={item.path === '/workspace'}
                      key={item.path}
                      to={item.path.replace('/workspace', base)}
                    >
                      <Icon size={18} strokeWidth={1.6} />
                      <span>{navigationLabels[item.path] ?? item.label}</span>
                    </NavLink>
                  );
                })}
          {showSyncLink && effectiveAccess.enabledModules.length > 0 && (
            <NavLink to={`${base}/sync`}>
              <ShieldCheck size={18} />
              <span>Pending work & conflicts</span>
            </NavLink>
          )}
          {extraLinks
            .filter(
              (item) =>
                !assigned ||
                canOpenStaffPath(
                  department.toLowerCase() as Department,
                  item.path.slice(base.length),
                  effectiveAccess
                )
            )
            .map((item) => (
              <NavLink key={item.path} to={item.path}>
                <UserRound size={18} strokeWidth={1.6} />
                <span>{item.label}</span>
              </NavLink>
            ))}
        </nav>
        <div className="sw-sidebar-bottom">
          <div className="sw-person">
            <span className="sw-avatar">{initials}</span>
            <div>
              <strong>{name}</strong>
              <p>{role}</p>
            </div>
          </div>
          <button
            className="sw-exit"
            onClick={async () => {
              setLogoutError('');
              try {
                await auth.signOut();
              } catch {
                setLogoutError('Sign-out failed. Please retry.');
              }
            }}
          >
            <LogOut size={16} />
            Log out
          </button>
          {logoutError && <p role="alert">{logoutError}</p>}
        </div>
      </aside>
      <div className="sw-main">
        <header className="sw-topbar">
          <div>
            <button
              className="sw-icon-button sw-menu"
              aria-label={menuOpen ? 'Close staff navigation' : 'Open staff navigation'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
            <span className="sw-top-context">
              <MapPin size={16} aria-hidden="true" />
              {auth.session?.branchName}
            </span>
          </div>
          <div>
            <span className="sw-top-context">
              <Clock3 size={16} aria-hidden="true" />
              {department}
            </span>
            <time className="sw-top-date" dateTime={new Date().toISOString().slice(0, 10)}>
              {new Date().toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </time>
          </div>
        </header>
        <div className="sw-content" id="staff-content" tabIndex={-1}>
          {children}
        </div>
      </div>
      {dialog}
    </div>
  );
}
