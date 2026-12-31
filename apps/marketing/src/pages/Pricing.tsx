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
        heading="The Right Plan for Your Business."
        description="Choose a plan that supports your operational needs and gives your team the tools to work efficiently."
        backgroundImage="/images/4880311.jpg"
        primaryCta={{
          text: 'Get Started',
          href: import.meta.env.VITE_PUBLIC_APP_URL || '',
        }}
        secondaryCta={{
          text: 'Contact Sales',
          href: '/contact',
        }}
      />

      <section className="border-b border-rule bg-ledger/40 py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* Fixed Billing Switch" zero wrap & crisp centered thumb */}
          <div className="mb-14 flex flex-wrap items-center justify-center gap-3">
            <span
              className={`text-sm font-semibold ${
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
                className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-flour shadow-md ring-0 transition duration-200 ease-in-out ${
                  isAnnual ? 'translate-x-7' : 'translate-x-0'
                }`}
              />
            </button>
            <span
              className={`text-sm font-semibold flex items-center gap-1.5 ${
                isAnnual ? 'text-oven-black' : 'text-oven-black/60'
              }`}
            >
              <span>Annual Billing</span>
              <span className="px-2.5 py-0.5 rounded-full bg-copper/10 text-copper text-xs font-bold border border-copper/30">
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

      {/* 4. CTA */}
      <section className="py-20 sm:py-24 bg-verdigris text-flour">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-6">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
            Ready to Empower Your Operations Team?
          </h2>
          <p className="text-base sm:text-lg text-flour/90 max-w-xl mx-auto leading-relaxed">
            Choose the plan that suits your operational volume and start gaining clarity across all
            shifts.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <Button
              to={import.meta.env.VITE_PUBLIC_APP_URL || ''}
              variant="copper"
              size="lg"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              Get Started Now
            </Button>
            <Button
              to="/contact"
              variant="secondary"
              size="lg"
              className="bg-flour text-verdigris hover:bg-ledger"
            >
              Contact Sales
            </Button>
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
