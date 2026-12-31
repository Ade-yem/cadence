/**
 * @file Split-screen authentication layout (editorial hero + elevated form card) shared by the Cadence frontend apps.
 */

import React from 'react';
import heroUrl from '../assets/auth-hero.webp';
import { Logo } from './Logo.js';

export interface AuthSplitLayoutProps {
  /** Card heading, rendered as the page's h1. */
  title: string;
  /** Short helper text under the heading. */
  subtitle?: string;
  /** Optional pill shown beside the heading (for example the selected plan). */
  badge?: React.ReactNode;
  /** Headline shown over the hero artwork. */
  heroHeadline?: string;
  /** Supporting line shown under the hero headline. */
  heroSubline?: string;
  /** Card width: `md` for sign in, `lg` for longer forms. */
  size?: 'md' | 'lg';
  /** Form content. */
  children: React.ReactNode;
  /** Links rendered below the form (switch between sign in and register, recovery). */
  footer?: React.ReactNode;
}

/**
 * @description Two-column auth layout. The hero column collapses above the card on small screens.
 * Brand marks always come from the shared Logo component.
 * @param {AuthSplitLayoutProps} props - Layout content.
 * @returns {React.ReactElement} Page layout.
 */
export function AuthSplitLayout({
  title,
  subtitle,
  badge,
  heroHeadline = 'Your business workflow, optimized in one place.',
  heroSubline = 'Run your business with zero blind spots.',
  size = 'md',
  children,
  footer,
}: AuthSplitLayoutProps): React.ReactElement {
  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 items-stretch bg-surface text-on-surface font-sans antialiased selection:bg-secondary-container selection:text-on-secondary-container">
      {/* Editorial showcase panel */}
      <section className="lg:col-span-6 relative overflow-hidden bg-[#0E1614] flex flex-col justify-between p-gutter-lg lg:p-gutter-xl min-h-[320px] lg:min-h-screen">
        <img
          src={heroUrl}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover anim-ken-burns pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#0E1614]/85 via-[#0E1614]/20 to-[#0E1614]/95 pointer-events-none"
        />

        <header className="relative z-10 anim-fade-up-1">
          <Logo variant="dark" size="lg" showTagline />
        </header>

        <div className="relative z-10 flex flex-col gap-gutter-lg mt-auto pt-section">
          <div className="anim-fade-up-2 flex flex-col gap-gutter-sm max-w-md">
            <p className="font-display text-display-lg-mobile lg:text-display-lg text-[#F4F1EA] text-balance">
              {heroHeadline}
            </p>
            <p className="font-sans text-body-lg text-[#B5C2BD] text-pretty">{heroSubline}</p>
          </div>
        </div>
      </section>

      {/* Form column */}
      <main className="lg:col-span-6 flex flex-col justify-between p-gutter-lg lg:p-gutter-xl">
        <div
          className={`w-full ${size === 'lg' ? 'max-w-lg' : 'max-w-md'} mx-auto my-auto py-gutter-lg anim-fade-up-card`}
        >
          <article className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-lg sm:p-gutter-xl shadow-sm flex flex-col gap-gutter-lg">
            <header className="flex flex-col gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-start justify-between gap-gutter-md">
                  <h1 className="font-display text-headline-lg text-on-surface">{title}</h1>
                  {badge}
                </div>
                <div
                  className="w-12 h-1 rounded-full bg-copper-accent anim-underline"
                  aria-hidden="true"
                />
              </div>
              {subtitle && (
                <p className="font-sans text-body-md text-on-surface-variant text-balance">
                  {subtitle}
                </p>
              )}
            </header>

            {children}

            {footer && (
              <footer className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-outline-variant font-sans text-body-md text-on-surface-variant">
                {footer}
              </footer>
            )}
          </article>
        </div>

        <footer className="w-full max-w-md mx-auto flex flex-wrap items-center justify-between gap-gutter-xs text-on-surface-variant anim-fade-up-3">
          <span className="font-sans text-label-md">&copy; 2026 Cadence Ops</span>
        </footer>
      </main>
    </div>
  );
}
