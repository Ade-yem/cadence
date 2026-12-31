/**
 * @file Privacy Policy page with compact dark header and sticky table of contents.
 */

import React from 'react';
import { CONTACT_INFO } from '../utils/appUrl';

const SECTIONS = [
  {
    id: 'introduction',
    title: '1. Introduction',
    body: 'Cadence respects your privacy and is committed to protecting the operational data of our business subscribers and their employees. This Privacy Policy describes how we collect, store, and process information when you use our public website and SaaS platform.',
  },
  {
    id: 'collection',
    title: '2. Information We Collect',
    body: 'When your business registers for an account, we collect operational information including business names, branch physical addresses, designated manager contact information, and staff profile handles. Operational event logs such as inventory adjustments, production batch records, and shift cash drawer balance declarations are recorded to maintain the integrity of your business ledger.',
  },
  {
    id: 'isolation',
    title: '3. Multi-Tenant Data Isolation',
    body: 'Cadence enforces strict multi-tenant boundaries. Operational data, production specifications, sales figures, and employee logs belonging to one business tenant are strictly isolated and cannot be accessed by other tenants.',
  },
  {
    id: 'retention',
    title: '4. Data Retention & Ledgers',
    body: 'Because Cadence functions as an operational audit system, financial and stock movement entries are maintained in append-only records to guarantee reconciliation auditability throughout your active subscription.',
  },
] as const;

/**
 * @description Renders the public Privacy Policy page.
 * @returns {React.ReactElement} Privacy policy view.
 */
export function PrivacyPolicy(): React.ReactElement {
  return (
    <div className="bg-flour font-sans text-oven-black">
      <section className="border-b border-white/10 bg-dark-ground py-16 text-flour sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <p className="mb-3 font-mono text-xs tracking-widest text-dark-verdigris uppercase">
            Legal · Last Updated December 2026
          </p>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Privacy Policy</h1>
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
                  5. Inquiries &amp; Contact
                </a>
              </li>
            </ul>
          </aside>

          <article className="max-w-[65ch] space-y-8 text-sm leading-relaxed text-oven-black/80 sm:text-base lg:col-span-8">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id} className="scroll-mt-28">
                <h2 className="mb-2 text-xl font-bold text-oven-black sm:text-2xl">{s.title}</h2>
                <p>{s.body}</p>
              </section>
            ))}

            <section id="contact" className="scroll-mt-28 rounded-2xl border border-rule bg-ledger p-6">
              <h2 className="mb-2 text-xl font-bold text-oven-black">5. Inquiries &amp; Contact</h2>
              <p>
                Questions regarding our data handling procedures may be directed to{' '}
                <a
                  href={`mailto:${CONTACT_INFO.privacyEmail}`}
                  className="font-semibold text-verdigris underline"
                >
                  {CONTACT_INFO.privacyEmail}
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
