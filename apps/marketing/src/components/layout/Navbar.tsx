/**
 * @file Public website header and navigation bar with seamless dark/light awareness and valid app links.
 */

import React, { useState, useEffect } from 'react';
import { NavLink, useLocation, Link } from 'react-router';
import { Menu, X, ArrowUpRight, Calendar } from 'lucide-react';
import { Logo } from '@repo/ui/component/Logo';
import { PRIMARY_NAV_ITEMS } from '../../data/navigation';
import { getAppUrl } from '../../utils/appUrl';

/**
 * @description Sticky public navigation bar with desktop links, mobile drawer, and app launch actions.
 * @returns {React.ReactElement} Header navigation bar.
 */
export function Navbar(): React.ReactElement {
  const [isOpen, setIsOpen] = useState(false);
  const location = useLocation();
  const [prevPath, setPrevPath] = useState(location.pathname);

  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname);
    setIsOpen(false);
  }

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const appLoginUrl = getAppUrl('/login');
  const appHomeUrl = getAppUrl();

  return (
    <header className="sticky top-0 z-50 border-b border-rule/70 bg-flour/95 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-18 items-center justify-between sm:h-20">
          <div className="shrink-0">
            <Logo showTagline={false} />
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1 xl:gap-2" aria-label="Main Navigation">
            {PRIMARY_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.href}
                to={item.href}
                className={({ isActive }) =>
                  `px-3.5 py-2 text-sm font-semibold rounded-full transition-colors ${
                    isActive
                      ? 'text-verdigris font-bold'
                      : 'text-oven-black/80 hover:text-verdigris'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden lg:flex items-center gap-2 shrink-0">
            <Link
              to="/contact?intent=demo"
              className="inline-flex items-center gap-1.5 px-3 xl:px-4 py-2.5 rounded-full text-oven-black/85 hover:text-verdigris hover:bg-ledger text-sm font-semibold whitespace-nowrap transition-colors"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Book Demo</span>
            </Link>
            <a
              href={appHomeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 xl:px-5 py-2.5 rounded-full bg-verdigris text-flour text-sm font-semibold whitespace-nowrap hover:bg-verdigris-lift transition-colors shadow-xs"
            >
              <span>Launch App</span>
              <ArrowUpRight className="size-4" />
            </a>
          </div>

          <div className="flex items-center lg:hidden">
            <button
              type="button"
              onClick={() => setIsOpen((prev) => !prev)}
              className="cursor-pointer rounded-lg p-2 text-oven-black hover:bg-ledger focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
              aria-expanded={isOpen}
              aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              {isOpen ? <X className="size-6" /> : <Menu className="size-6" />}
            </button>
          </div>
        </div>
      </div>

      {isOpen && (
        <div
          className="fixed inset-0 top-[72px] z-40 bg-oven-black/45 backdrop-blur-sm sm:top-20 lg:hidden"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="flex flex-col gap-4 border-b border-rule bg-flour shadow-xl p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <nav className="flex flex-col gap-1" aria-label="Mobile Navigation">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.href}
                  to={item.href}
                  className={({ isActive }) =>
                    `px-4 py-3 rounded-full text-base font-semibold transition-colors ${
                      isActive ? 'bg-ledger text-verdigris' : 'text-oven-black hover:bg-ledger/60'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="flex flex-col gap-2.5 border-t border-rule pt-4">
              <Link
                to="/contact?intent=demo"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-rule bg-ledger px-5 py-3 text-sm font-semibold text-oven-black"
              >
                <Calendar className="text-copper size-4" />
                <span>Schedule a Demo</span>
              </Link>
              <a
                href={appLoginUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-rule bg-flour px-5 py-3 text-sm font-semibold text-oven-black"
              >
                <span>Sign In</span>
                <ArrowUpRight className="size-4" />
              </a>
              <a
                href={appHomeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-full bg-verdigris text-sm font-semibold text-flour"
              >
                <span>Launch App</span>
                <ArrowUpRight className="size-4" />
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
