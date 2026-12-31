/**
 * @file Terms of Service page with compact dark header and sticky table of contents.
 */

import React from 'react';
import { CONTACT_INFO } from '../utils/appUrl';

const SECTIONS = [
  {
    id: 'acceptance',
    title: '1. Acceptance of Terms',
    body: 'By accessing or registering for the Cadence platform, you agree to comply with these Terms of Service. If you are registering on behalf of a commercial enterprise, retailer, manufacturer, or corporate entity, you represent that you possess the authority to bind that entity.',
  },
  {
    id: 'ledger',
    title: '2. Operational Ledger Responsibility',
    body: 'Cadence provides mathematical reconciliation tools for inventory, production, and cash drawers. Users remain responsible for accurate physical inventory counts, correct bill-of-materials ratios, and genuine staff credential management.',
  },
  {
    id: 'roles',
    title: '3. Role Governance & Access Boundaries',
    body: 'Business owners and managers are responsible for designating appropriate operational roles (Owner, Manager, Staff) and maintaining departmental permissions so that sensitive financial records remain restricted to authorized individuals.',
  },
  {
    id: 'availability',
    title: '4. Service Availability',
    body: 'While Cadence incorporates an offline-first architecture to sustain operations during local network interruptions, cloud sync and remote reporting depend on internet connectivity. We commit to maintaining high service availability standards.',
  },
] as const;

/**
 * @description Renders the Terms of Service page.
 * @returns {React.ReactElement} Terms of Service view.
 */
export function TermsOfService(): React.ReactElement {
  return (
    <div className="bg-flour font-sans text-oven-black">
      <section className="border-b border-white/10 bg-dark-ground py-16 text-flour sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <p className="mb-3 font-mono text-xs tracking-widest text-dark-verdigris uppercase">
            Legal · Last Updated December 2026
          </p>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Terms of Service</h1>
        </div>
      </section>

      <section className="border-b border-rule py-16 sm:py-20">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <aside className="self-start lg:sticky lg:top-28 lg:col-span-4">
            <p className="mb-3 text-xs font-bold tracking-wider text-oven-black/60 uppercase">
              Contents
            </p>
            <ul className="space-y-2 border-l border-rule pl-4 text-sm">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="text-oven-black/75 transition-colors hover:text-verdigris"
                  >
                    {s.title}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="#contact"
                  className="text-oven-black/75 transition-colors hover:text-verdigris"
                >
                  5. Contact Information
                </a>
              </li>
            </ul>
          </aside>

          <article className="prose prose-sm max-w-none space-y-6 text-sm text-oven-black/80 leading-relaxed">
            <section>
              <h2 className="text-xl font-bold text-oven-black mb-2">1. Acceptance of Terms</h2>
              <p>
                By accessing or registering for the Cadence platform, you agree to comply with these
                Terms of Service. If you are registering on behalf of a commercial enterprise,
                retailer, manufacturer, or corporate entity, you represent that you possess the
                authority to bind that entity.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-oven-black mb-2">
                2. Operational Ledger Responsibility
              </h2>
              <p>
                Cadence provides mathematical reconciliation tools for inventory, production, and
                cash drawers. Users remain responsible for accurate physical inventory counts,
                correct bill-of-materials ratios, and genuine staff credential management.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-oven-black mb-2">
                3. Role Governance & Access Boundaries
              </h2>
              <p>
                Business owners and managers are responsible for designating appropriate operational
                roles (Owner, Manager, Staff) and maintaining departmental permissions so that
                sensitive financial records remain restricted to authorized individuals.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-oven-black mb-2">4. Service Availability</h2>
              <p>
                While Cadence incorporates an offline-first architecture to sustain operations
                during local network interruptions, cloud sync and remote reporting depend on
                internet connectivity. We commit to maintaining high service availability standards.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-bold text-oven-black mb-2">5. Contact Information</h2>
              <p>
                For questions regarding terms or enterprise licensing agreements, please contact{' '}
                <a
                  href={`mailto:${CONTACT_INFO.legalEmail}`}
                  className="font-semibold text-verdigris underline"
                >
                  {CONTACT_INFO.legalEmail}
                </a>
                .
              </p>
            </section>
          </article>
        </div>
      </section>
    </div>
  );
}
