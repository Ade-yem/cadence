/**
 * @file Public website footer component with balanced 5-column layout and direct support channels.
 */

import React from 'react';
import { Link } from 'react-router';
import { Mail, MapPin, Phone, MessageCircle, ArrowUpRight } from 'lucide-react';
import { Logo } from '@repo/ui/component/Logo';
import { FOOTER_SECTIONS } from '../../data/navigation';
import { CONTACT_INFO, getAppUrl } from '../../utils/appUrl';

const CURRENT_YEAR = new Date().getFullYear();

/**
 * @description Master footer for Cadence public pages with brand summary, sitemap, and direct contact links.
 * @returns {React.ReactElement} Footer element.
 */
export function Footer(): React.ReactElement {
  return (
    <footer className="border-t border-white/10 bg-dark-ground pt-16 pb-10 font-sans text-dark-paper">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 border-b border-white/10 pb-12 md:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column (3 cols) */}
          <div className="flex flex-col gap-4 lg:col-span-3">
            <Logo variant="dark" showTagline={true} />
            <p className="mt-1 max-w-sm text-sm leading-relaxed text-dark-paper/75">
              Offline-first operations and shift reconciliation for bakeries, food production,
              retail chains, and warehouses. One immutable ledger from procurement to handover.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-2">
              <a
                href={CONTACT_INFO.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-dark-verdigris/30 bg-verdigris/30 px-4 py-2 text-xs font-semibold text-flour transition-colors hover:bg-verdigris/50"
              >
                <MessageCircle className="text-dark-rye size-3.5" />
                <span>WhatsApp Support</span>
              </a>
              <a
                href={getAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-flour transition-colors hover:bg-white/12"
              >
                <span>Open App</span>
                <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          </div>

          {/* Sitemap Columns (5 cols total) */}
          {FOOTER_SECTIONS.map((section) => (
            <div key={section.title} className="flex flex-col gap-3 lg:col-span-2">
              <h3 className="text-xs font-bold tracking-wider text-dark-verdigris uppercase">
                {section.title}
              </h3>
              <ul className="flex flex-col gap-2.5">
                {section.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      to={link.href}
                      className="text-sm text-dark-paper/75 transition-colors hover:text-flour"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Direct Contact Column (3 cols) */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-3">
            <h3 className="text-xs font-bold tracking-wider text-dark-verdigris uppercase">
              Contact
            </h3>
            <ul className="flex flex-col gap-2.5 text-sm text-dark-paper/75">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 shrink-0 text-dark-copper size-4" aria-hidden="true" />
                <span>{CONTACT_INFO.location}</span>
              </li>
              <li>
                <a
                  href={CONTACT_INFO.phoneHref}
                  className="flex items-start gap-2 transition-colors hover:text-flour"
                >
                  <Phone className="mt-0.5 shrink-0 text-dark-copper size-4" aria-hidden="true" />
                  <span className="tabular-nums">{CONTACT_INFO.phoneDisplay}</span>
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${CONTACT_INFO.email}`}
                  className="flex items-start gap-2 transition-colors hover:text-flour"
                >
                  <Mail className="mt-0.5 shrink-0 text-dark-copper size-4" aria-hidden="true" />
                  <span className="break-all">{CONTACT_INFO.email}</span>
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-4 pt-6 text-xs text-dark-paper/55 sm:flex-row">
          <p>© {CURRENT_YEAR} Cadence. All rights reserved.</p>
          <p className="font-mono text-[11px] tracking-wide">
            OFFLINE-FIRST · APPEND-ONLY LEDGER · ZERO-TRUST ROLES
          </p>
        </div>
      </div>
    </footer>
  );
}
