/** @file Shared staff shell; department pages supply only their own authorized UI. */
import { useContext, type ReactNode } from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Files,
  History,
  CalendarDays,
  CircleUserRound,
  UserRound,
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
  CookingPot,
  Store,
  type LucideIcon,
} from 'lucide-react';
import { useAuth, type Department } from '@repo/ui/auth/auth';
import { AppShell, type ShellGroup, type ShellLink } from '@repo/ui/kit';
import { AssignedAccess, canOpenStaffPath } from './policy';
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

type NavGroup = '' | 'Work' | 'Set up' | 'Records';

const linkMeta: Record<string, { Icon: LucideIcon; group: NavGroup }> = {
  '': { Icon: LayoutDashboard, group: '' },
  '/batches/new': { Icon: PackagePlus, group: 'Work' },
  '/orders/new': { Icon: ReceiptText, group: 'Work' },
  '/records': { Icon: BookOpen, group: 'Work' },
  '/purchase-orders': { Icon: Truck, group: 'Work' },
  '/batches': { Icon: CookingPot, group: 'Work' },
  '/finances': { Icon: Wallet, group: 'Work' },
  '/shifts': { Icon: Clock3, group: 'Work' },
  '/transfers': { Icon: Truck, group: 'Work' },
  '/fulfilment': { Icon: ReceiptText, group: 'Work' },
  '/counts': { Icon: ClipboardCheck, group: 'Work' },
  '/credits': { Icon: Wallet, group: 'Work' },
  '/customers': { Icon: Users, group: 'Work' },
  '/stock': { Icon: Boxes, group: 'Work' },
  '/incidents': { Icon: AlertTriangle, group: 'Work' },
  '/shift': { Icon: Clock3, group: 'Work' },
  '/tasks': { Icon: ClipboardList, group: 'Work' },
  '/catalogue': { Icon: ShoppingBasket, group: 'Set up' },
  '/suppliers': { Icon: Store, group: 'Set up' },
  '/history': { Icon: History, group: 'Records' },
  '/schedule': { Icon: CalendarDays, group: 'Records' },
};

const shortLabels: Record<string, string> = {
  '/transfers': 'Incoming',
  '/fulfilment': 'Fulfil',
  '/batches/new': 'New batch',
  '/counts': 'Count',
  '/catalogue': 'Catalogue',
};

/** What the phone shortcut bar shows: the first four of these that the person has. */
const shortcutOrder = [
  '',
  '/purchase-orders',
  '/transfers',
  '/fulfilment',
  '/stock',
  '/batches/new',
  '/finances',
  '/records',
  '/customers',
  '/shift',
  '/counts',
  '/catalogue',
];

/** Pages reached from another page, which stays marked in the navigation. */
const ALSO: Record<string, string[]> = {
  '/records': ['/orders/new'],
  '/purchase-orders': ['/deliveries'],
  '/shifts': ['/shift'],
};

const groupOrder: NavGroup[] = ['', 'Work', 'Set up', 'Records'];

/** Groups supplied links by purpose, keeping their order within each group. */
function buildNavGroups(
  base: string,
  managesCatalogue: boolean,
  links: { path: string; label: string }[]
): ShellGroup[] {
  const withMeta = links
    .map((link) => ({ ...link, page: link.path.slice(base.length) }))
    // Your profile is in the account menu.
    .filter(({ page }) => page !== '/profile')
    .map((link) => ({
      ...link,
      ...(linkMeta[link.page] ?? { Icon: Files, group: 'Work' as const }),
    }))
    // The manager sets these up; for everyone else they are where the work is.
    .map((link) =>
      ['/catalogue', '/customers'].includes(link.page)
        ? { ...link, group: managesCatalogue ? ('Set up' as const) : ('Work' as const) }
        : link
    );
  return groupOrder
    .map((group) => ({
      title: group,
      links: withMeta
        .filter((link) => link.group === group)
        .map(({ path, page, label, Icon }) => ({
          to: path,
          label,
          short: shortLabels[page] ?? (label === 'Batch records' ? 'Batches' : undefined),
          icon: <Icon aria-hidden="true" />,
          end: path === base,
          also: ALSO[page]?.map((other) => `${base}${other}`),
        })),
    }))
    .filter((entry) => entry.links.length > 0);
}

/**
 * @description Keeps the approved navigation, typography and layout identical across staff departments
 * by delegating to the shared AppShell.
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
  const assigned = useContext(AssignedAccess);
  const effectiveAccess: StaffAccess = assigned ?? { enabledModules: [], permissions: [] };

  const canManageCatalogue = !!navigationLinks?.some((link) => link.path === `${base}/suppliers`);
  const navGroups: ShellGroup[] = navigationLinks
    ? buildNavGroups(base, canManageCatalogue, navigationLinks)
    : [
        {
          title: 'My workspace',
          links: getStaffNavigation(effectiveAccess)
            .filter(
              (item) =>
                !assigned ||
                canOpenStaffPath(
                  department.toLowerCase() as Department,
                  item.path.replace('/workspace', ''),
                  effectiveAccess
                )
            )
            .map((item): ShellLink => {
              const Icon = navigationIcons[item.path as keyof typeof navigationIcons] ?? Files;
              const targetPath = item.path.replace('/workspace', base);
              return {
                label: navigationLabels[item.path] ?? item.label,
                to: targetPath,
                icon: <Icon aria-hidden="true" />,
                end: item.path === '/workspace',
              };
            }),
        },
      ];

  const extraItems: ShellLink[] = [];
  if (showSyncLink && effectiveAccess.enabledModules.length > 0) {
    extraItems.push({
      label: 'Pending work & conflicts',
      to: `${base}/sync`,
      icon: <ShieldCheck aria-hidden="true" />,
    });
  }
  for (const item of extraLinks) {
    if (
      !assigned ||
      canOpenStaffPath(
        department.toLowerCase() as Department,
        item.path.slice(base.length),
        effectiveAccess
      )
    ) {
      extraItems.push({
        label: item.label,
        to: item.path,
        icon: <UserRound aria-hidden="true" />,
      });
    }
  }
  if (extraItems.length > 0) {
    navGroups.push({
      title: 'Workspace',
      links: extraItems,
    });
  }

  return (
    <>
      <AppShell
        groups={navGroups}
        shortcuts={shortcutOrder.map((page) => `${base}${page}`)}
        navigationLabel="Staff navigation"
        organisation={{
          name: auth.session?.tenantName ?? 'Business workspace',
          place: auth.session?.branchName,
        }}
        person={{ name: auth.session?.displayName ?? '', role: department }}
        accountLinks={[
          {
            to: `${base}/profile`,
            label: 'Your profile',
            icon: <CircleUserRound size={18} aria-hidden="true" />,
          },
        ]}
        onSignOut={() => {
          void auth.signOut();
        }}
      >
        {children}
      </AppShell>
      {dialog}
    </>
  );
}
