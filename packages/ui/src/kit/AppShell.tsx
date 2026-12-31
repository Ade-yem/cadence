/**
 * @file The frame around every signed-in page: sidebar on a computer, top bar and shortcut bar on a
 * phone. Pages supply their links; the shell never decides what someone may see.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { ChevronsUpDown, LogOut, Menu } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { CadenceMark } from '../component/Logo.js';
import { Modal } from '../component/Modal.js';
import { IconButton } from './actions.js';

export interface ShellLink {
  to: string;
  label: string;
  /** One word for the phone shortcut bar, where a long label would be cut off. */
  short?: string;
  icon: React.ReactNode;
  /** Only this exact address counts as the page. For an overview whose address starts all others. */
  end?: boolean;
  /** Other addresses that belong to this page, for example "/orders/new" for Orders. */
  also?: readonly string[];
  /** How many things are waiting there. */
  count?: number;
}
export interface ShellGroup {
  /** Leave empty for the first group. */
  title: string;
  links: readonly ShellLink[];
}
export interface AppShellProps {
  groups: readonly ShellGroup[];
  /** Up to four addresses for the phone shortcut bar. Defaults to the first four links. */
  shortcuts?: readonly string[];
  navigationLabel?: string;
  organisation: { name: string; place?: string; logoUrl?: string };
  person: { name: string; role: string };
  /** Links in the menu that opens from the person's name. */
  accountLinks: readonly { to: string; label: string; icon: React.ReactNode }[];
  onSignOut: () => void;
  children: React.ReactNode;
}

const initials = (name: string, length: number) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .slice(0, length)
    .join('')
    .toUpperCase();

const within = (path: string, link: ShellLink) =>
  [link.to, ...(link.also ?? [])].some(
    (address) => path === address || (!link.end && path.startsWith(`${address}/`))
  );

/** The business logo, or its initials when there is none or it does not load. */
export function OrganisationMark({
  name,
  logoUrl,
}: {
  name: string;
  logoUrl?: string;
}): React.ReactElement {
  const [failed, setFailed] = useState<string>();
  return logoUrl && failed !== logoUrl ? (
    <img className="cd-org-mark" src={logoUrl} alt="" onError={() => setFailed(logoUrl)} />
  ) : (
    <span className="cd-org-mark" aria-hidden="true">
      {initials(name, 2)}
    </span>
  );
}

function Account({
  person,
  accountLinks,
  onSignOut,
  onNavigate,
}: Pick<AppShellProps, 'person' | 'accountLinks' | 'onSignOut'> & {
  onNavigate?: () => void;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, [open]);

  return (
    <div
      ref={root}
      className="cd-account"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="cd-account-open"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
      >
        <span className="cd-face" aria-hidden="true">
          {initials(person.name, 1)}
        </span>
        <span className="cd-account-name">
          <b>{person.name}</b>
          <span>{person.role}</span>
        </span>
        <ChevronsUpDown size={16} aria-hidden="true" />
      </button>
      <IconButton label="Log out" icon={<LogOut size={18} />} onClick={onSignOut} />
      {open && (
        <ul id={menuId} className="cd-account-menu">
          {accountLinks.map((link) => (
            <li key={link.to}>
              <Link
                to={link.to}
                onClick={() => {
                  setOpen(false);
                  onNavigate?.();
                }}
              >
                {link.icon}
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Organisation({ name, place, logoUrl }: AppShellProps['organisation']): React.ReactElement {
  return (
    <div className="cd-org">
      <OrganisationMark name={name} logoUrl={logoUrl} />
      <div>
        <b>{name}</b>
        {place && <span>{place}</span>}
      </div>
    </div>
  );
}

export function AppShell({
  groups,
  shortcuts,
  navigationLabel = 'Main',
  organisation,
  person,
  accountLinks,
  onSignOut,
  children,
}: AppShellProps): React.ReactElement {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const firstPage = useRef(true);
  const path = pathname.replace(/\/+$/, '') || '/';

  // A new page starts at the top, and a screen reader starts reading there.
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    document.documentElement.scrollTop = 0;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  const links = groups.flatMap((group) => group.links);
  // The most specific address wins, so "/departments/config" does not also light up "/departments".
  const current = links
    .filter((link) => within(path, link))
    .sort((a, b) => b.to.length - a.to.length)[0];
  const quick = shortcuts
    ? shortcuts.flatMap((to) => links.find((link) => link.to === to) ?? []).slice(0, 4)
    : links.slice(0, 4);

  const navigation = (label: string, onNavigate?: () => void) => (
    <nav className="cd-nav" aria-label={label}>
      {groups.map((group) => (
        <div key={group.title || 'first'}>
          {group.title && <h2>{group.title}</h2>}
          <ul>
            {group.links.map((link) => (
              <li key={link.to}>
                <Link
                  to={link.to}
                  aria-current={link === current ? 'page' : undefined}
                  onClick={onNavigate}
                >
                  {link.icon}
                  {link.label}
                  {!!link.count && (
                    <span className="cd-nav-count">
                      {link.count} <span className="sr-only">waiting</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
  const account = { person, accountLinks, onSignOut };

  return (
    <div className="cd-shell">
      <a href="#main-content" className="cd-skip">
        Skip to page content
      </a>
      <aside className="cd-sidebar">
        <CadenceMark />
        <Organisation {...organisation} />
        {navigation(navigationLabel)}
        <Account {...account} />
      </aside>
      <header className="cd-topbar">
        <CadenceMark note={organisation.name} />
      </header>
      <main ref={main} id="main-content" tabIndex={-1}>
        {children}
      </main>
      <nav className="cd-shortcuts" aria-label="Shortcuts">
        {quick.map((link) => (
          <Link key={link.to} to={link.to} aria-current={link === current ? 'page' : undefined}>
            {link.icon}
            <span>{link.short ?? link.label}</span>
          </Link>
        ))}
        <button type="button" aria-haspopup="dialog" onClick={() => setMenuOpen(true)}>
          <Menu size={22} aria-hidden="true" />
          <span>Menu</span>
        </button>
      </nav>
      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu" placement="left">
        <div className="cd-menu-sheet">
          <Organisation {...organisation} />
          {navigation('All pages', () => setMenuOpen(false))}
          <Account {...account} onNavigate={() => setMenuOpen(false)} />
        </div>
      </Modal>
    </div>
  );
}
