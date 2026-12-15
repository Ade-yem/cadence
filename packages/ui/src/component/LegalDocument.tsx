/**
 * @file Long-form legal document page (Terms of Service, Privacy Policy) in the Cadence Ops style.
 */

import React, { useEffect, useState } from 'react';
import type { LegalContent } from '../content/legal.js';
import { Logo } from './Logo.js';

export interface LegalDocumentProps {
  content: LegalContent;
  /** Back navigation rendered in the header (for example a router Link). */
  backLink?: React.ReactNode;
  /** Links to sibling legal pages rendered in the footer. */
  footerLinks?: React.ReactNode;
}

/**
 * @description Renders a legal document with an in-page table of contents that highlights the section being read.
 * @param {LegalDocumentProps} props - Document content and navigation slots.
 * @returns {React.ReactElement} Legal page.
 */
export function LegalDocument({
  content,
  backLink,
  footerLinks,
}: LegalDocumentProps): React.ReactElement {
  const [activeId, setActiveId] = useState<string>(content.sections[0]?.id ?? '');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length > 0) {
          visible.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: '-15% 0px -70% 0px' }
    );
    content.sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [content]);

  return (
    <div className="min-h-screen bg-surface text-on-surface font-sans antialiased selection:bg-secondary-container selection:text-on-secondary-container">
      <header className="border-b border-outline-variant bg-surface-container-lowest/80 backdrop-blur supports-[backdrop-filter]:bg-surface-container-lowest/70 sticky top-0 z-20">
        <div className="mx-auto max-w-6xl px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-md">
          <Logo />
          {backLink}
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-gutter-lg">
        <section className="pt-section pb-gutter-xl anim-fade-up-1">
          <p className="font-mono text-mono-sm uppercase tracking-widest text-on-surface-variant">
            Legal
          </p>
          <h1 className="mt-gutter-sm font-display text-display-lg-mobile lg:text-display-lg text-on-surface">
            {content.title}
          </h1>
          <div
            className="mt-gutter-sm h-1 w-12 rounded-full bg-copper-accent anim-underline"
            aria-hidden="true"
          />
          <p className="mt-gutter-md max-w-2xl font-sans text-body-lg text-on-surface-variant text-pretty">
            {content.intro}
          </p>
          <p className="mt-gutter-md font-mono text-mono-sm text-on-surface-variant">
            Last updated <time>{content.updated}</time>
          </p>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl pb-section">
          {/* Table of contents */}
          <aside className="lg:col-span-4 anim-fade-up-2">
            <nav
              aria-label={`${content.title} contents`}
              className="lg:sticky lg:top-24 rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-md"
            >
              <p className="px-gutter-sm pb-gutter-sm font-sans text-label-md text-on-surface-variant">
                On this page
              </p>
              <ol className="flex flex-col gap-gutter-xs">
                {content.sections.map((section, i) => {
                  const active = section.id === activeId;
                  return (
                    <li key={section.id}>
                      <a
                        href={`#${section.id}`}
                        aria-current={active ? 'true' : undefined}
                        className={`flex items-baseline gap-gutter-sm rounded-md px-gutter-sm py-gutter-xs font-sans text-body-md transition-colors duration-150 ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          active
                            ? 'bg-secondary-container text-on-secondary-container'
                            : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                        }`}
                      >
                        <span className="font-mono text-mono-sm tabular-nums opacity-70">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span>{section.title}</span>
                      </a>
                    </li>
                  );
                })}
              </ol>
            </nav>
          </aside>

          {/* Document body */}
          <main className="lg:col-span-8 flex flex-col gap-gutter-lg anim-fade-up-3">
            <div className="rounded-xl bg-sage-tint text-sage-ink p-gutter-lg">
              <h2 className="font-display text-title-lg">In short</h2>
              <ul className="mt-gutter-sm flex flex-col gap-gutter-sm font-sans text-body-md">
                {content.summary.map((point) => (
                  <li key={point} className="flex gap-gutter-sm">
                    <span
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-current"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-gutter-md font-sans text-label-md opacity-80">
                This summary is for convenience. The full text below is what applies.
              </p>
            </div>

            <article className="rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-xl">
              {content.sections.map((section, i) => (
                <section key={section.id} id={section.id} className="scroll-mt-24">
                  <h2 className="flex items-baseline gap-gutter-sm font-display text-headline-md text-on-surface">
                    <span className="font-mono text-mono-sm tabular-nums text-copper-accent">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    {section.title}
                  </h2>
                  <div className="mt-gutter-sm flex flex-col gap-gutter-sm font-sans text-body-lg text-on-surface-variant">
                    {section.body.map((block, j) =>
                      Array.isArray(block) ? (
                        <ul
                          key={j}
                          className="flex flex-col gap-gutter-xs pl-gutter-md list-disc marker:text-copper-accent"
                        >
                          {block.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <p key={j} className="text-pretty">
                          {block}
                        </p>
                      )
                    )}
                  </div>
                </section>
              ))}
            </article>
          </main>
        </div>
      </div>

      <footer className="border-t border-outline-variant">
        <div className="mx-auto max-w-6xl px-gutter-lg py-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md font-sans text-label-md text-on-surface-variant">
          <span>&copy; 2026 Cadence Ops</span>
          <nav aria-label="Legal" className="flex items-center gap-gutter-lg">
            {footerLinks}
          </nav>
        </div>
      </footer>
    </div>
  );
}
