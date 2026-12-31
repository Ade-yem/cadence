/**
 * @file Pricing page with fixed accessible billing toggle, comparison matrix, and FAQ.
 */

import React, { useState } from 'react';
import { Check, X, ShieldCheck } from 'lucide-react';
import { InnerPageHero } from '../components/shared/InnerPageHero';
import { PricingCard } from '../components/shared/PricingCard';
import { FaqAccordion, type FaqItem } from '../components/shared/FaqAccordion';
import { FinalCtaBand } from '../components/shared/FinalCtaBand';
import { PRICING_PLANS } from '../data/pricing';
import { getAppUrl } from '../utils/appUrl';

const COMPARISON_ROWS = [
  { label: 'Departments & work centers', starter: 'Up to 2', growth: 'Up to 6', business: 'Unlimited' },
  { label: 'Team member accounts', starter: 'Up to 5', growth: 'Up to 20', business: 'Unlimited' },
  { label: 'Offline-first PWA sync', starter: true, growth: true, business: true },
  { label: 'Append-only stock & cash ledger', starter: true, growth: true, business: true },
  { label: 'Wholesale orders & credit accounts', starter: false, growth: true, business: true },
  { label: 'Inter-department transfer manifests', starter: false, growth: true, business: true },
  { label: 'Multi-branch consolidation', starter: false, growth: false, business: true },
  { label: 'ERP / accounting export packs', starter: false, growth: false, business: true },
  { label: 'Support tier', starter: 'Email (24–48h)', growth: 'Priority Chat', business: '24/7 Dedicated' },
] as const;

const PRICING_FAQS: readonly FaqItem[] = [
  {
    question: 'Do we need to buy new tablets or POS terminals?',
    answer:
      'No. Cadence runs smoothly in modern browsers on existing Android/iOS phones, tablets, and desktops keeping startup costs predictable.',
  },
  {
    question: 'Can we switch between monthly and annual billing later?',
    answer:
      'Yes. Upgrade, downgrade, or switch to annual billing (saving 20%) at any time from your organization settings.',
  },
  {
    question: 'What happens if we add more departments or staff mid-month?',
    answer:
      'Your team can expand seamlessly to the next tier with zero loss of shift history or ledger continuity.',
  },
];

function renderCellValue(val: string | boolean): React.ReactNode {
  if (typeof val === 'string') {
    return <span className="text-xs font-semibold text-oven-black sm:text-sm">{val}</span>;
  }
  return val ? (
    <span className="inline-flex items-center justify-center rounded-full bg-verdigris/15 text-verdigris size-6" aria-label="Included">
      <Check className="stroke-[2.5] size-3.5" />
    </span>
  ) : (
    <span className="inline-flex items-center justify-center rounded-full bg-ledger text-oven-black/35 size-6" aria-label="Not included">
      <X className="size-3.5" />
    </span>
  );
}

/**
 * @description Renders the Pricing page with tier cards, comparison table, and FAQ.
 * @returns {React.ReactElement} Pricing page view.
 */
export function Pricing(): React.ReactElement {
  const [isAnnual, setIsAnnual] = useState(true);

  return (
    <div className="bg-flour font-sans text-oven-black">
      <InnerPageHero
        eyebrow="Transparent Pricing"
        heading="Plans That Scale With Every Shift & Branch."
        description="No hidden per-terminal fees. Run Cadence on the phones and tablets your team already owns."
        backgroundImage="/images/hero-pricing-workspace.jpg"
        primaryCta={{ text: 'Get Started Free', href: getAppUrl('/register') }}
        secondaryCta={{ text: 'Schedule a Demo', href: '/contact?intent=demo' }}
      />

      <section className="border-b border-rule bg-ledger/40 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Fixed Billing Switch" zero wrap & crisp centered thumb */}
          <div className="mb-14 flex flex-wrap items-center justify-center gap-3">
            <span
              className={`text-sm font-semibold whitespace-nowrap ${
                !isAnnual ? 'text-oven-black' : 'text-oven-black/60'
              }`}
            >
              Monthly
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isAnnual}
              aria-label="Toggle annual billing for 20% savings"
              onClick={() => setIsAnnual((prev) => !prev)}
              className="relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full bg-verdigris p-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris focus-visible:ring-offset-2"
            >
              <span
                className={`inline-block size-6 transform rounded-full bg-flour shadow-sm transition-transform duration-200 ${
                  isAnnual ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
            <span
              className={`inline-flex items-center gap-2 text-sm font-semibold whitespace-nowrap ${
                isAnnual ? 'text-oven-black' : 'text-oven-black/60'
              }`}
            >
              <span>Annual</span>
              <span className="rounded-full border border-copper/25 bg-copper/10 px-2.5 py-0.5 text-xs font-bold whitespace-nowrap text-copper">
                Save 20%
              </span>
            </span>
          </div>

          <div className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-7 lg:grid-cols-3">
            {PRICING_PLANS.map((plan) => (
              <PricingCard key={plan.id} plan={plan} isAnnual={isAnnual} />
            ))}
          </div>

          <p className="mt-10 inline-flex w-full items-center justify-center gap-2 text-center text-xs text-oven-black/70 sm:text-sm">
            <ShieldCheck className="shrink-0 text-verdigris size-4" aria-hidden="true" />
            <span>Works on existing phones &amp; tablets · Cancel anytime · Zero hardware lock-in</span>
          </p>
        </div>
      </section>

      {/* Full Comparison Matrix */}
      <section className="border-b border-rule bg-flour py-20 sm:py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="mb-12 text-center" data-reveal>
            <p className="mb-2 text-xs font-bold tracking-widest text-verdigris uppercase">
              Compare Plans
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight text-oven-black sm:text-4xl">
              Side-by-Side Capability Matrix
            </h2>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-rule">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead className="border-b border-rule bg-ledger text-xs tracking-wider text-oven-black/75 uppercase">
                <tr>
                  <th className="px-5 py-4 font-bold">Feature</th>
                  <th className="text-center font-bold p-4">Starter</th>
                  <th className="text-center font-bold text-verdigris p-4">Growth</th>
                  <th className="text-center font-bold p-4">Business</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule bg-flour">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.label}>
                    <td className="px-5 py-3.5 font-medium text-oven-black/90">{row.label}</td>
                    <td className="px-4 py-3.5 text-center">{renderCellValue(row.starter)}</td>
                    <td className="bg-ledger/35 px-4 py-3.5 text-center">
                      {renderCellValue(row.growth)}
                    </td>
                    <td className="px-4 py-3.5 text-center">{renderCellValue(row.business)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <FaqAccordion
        heading="Pricing & Billing Questions"
        items={PRICING_FAQS}
      />

      <FinalCtaBand
        heading="Start With the Plan That Fits Today"
        description="Get started free online or talk with our team about multi-branch rollout pricing."
      />
    </div>
  );
}
