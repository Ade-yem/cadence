/**
 * @file Dedicated How It Works page with 6-step vertical operational narrative
 * and dual-signoff shift handover diagram.
 */

import React from 'react';
import {
  Building2,
  LayoutGrid,
  UserCheck,
  PackageCheck,
  ReceiptText,
  Scale,
  ArrowRight,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { InnerPageHero } from '../components/shared/InnerPageHero';
import { FinalCtaBand } from '../components/shared/FinalCtaBand';
import { DETAILED_WORKFLOW_STEPS } from '../data/howItWorks';
import { getAppUrl } from '../utils/appUrl';

const ICON_MAP: Record<string, LucideIcon> = {
  Building2,
  LayoutGrid,
  UserCheck,
  PackageCheck,
  ReceiptText,
  Scale,
};

const HANDOVER_STAGES = [
  { step: '1', label: 'Outgoing Count', desc: 'Logs physical cash drawer & shelf stock' },
  { step: '2', label: 'Draft Handover', desc: 'Submits timestamped snapshot for review' },
  { step: '3', label: 'Independent Audit', desc: 'Incoming lead verifies counts on-device' },
  { step: '4', label: 'Shift Sealed', desc: 'Δ = 0 silent log · Δ ≠ 0 alerts owner in ≤30s' },
] as const;

/**
 * @description Renders the 6-step onboarding and shift handover guide.
 * @returns {React.ReactElement} How It Works page view.
 */
export function HowItWorks(): React.ReactElement {
  return (
    <div className="bg-flour font-sans text-oven-black">
      <InnerPageHero
        heading="From Business Setup to Daily Operations, Made Simple."
        description="Set up your business, organize departments, assign responsibilities, and manage daily operations from one connected platform."
        backgroundImage="/images/8576717.jpg"
        primaryCta={{ text: 'Get Started Free', href: getAppUrl('/register') }}
        secondaryCta={{
          text: 'Explore Features',
          href: '/features',
        }}
      />

      {/* 6-Step Vertical Timeline */}
      <section className="border-b border-rule py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
            {/* Sticky Left Context */}
            <div className="space-y-5 lg:sticky lg:top-28 lg:col-span-4">
              <p className="text-xs font-bold tracking-widest text-verdigris uppercase">
                Step-by-Step Rollout
              </p>
              <h2 className="text-3xl leading-[1.15] font-extrabold tracking-tight text-oven-black sm:text-4xl">
                Go Live Without Disrupting Active Shifts
              </h2>
              <p className="text-sm leading-relaxed text-oven-black/75 sm:text-base">
                Start with the seeded starter template and adapt each stage as your team settles in.
              </p>
              <div className="overflow-hidden rounded-2xl border border-rule shadow-md">
                <img
                  src="/images/editorial-offline-tablet.jpg"
                  alt="Tablet mounted on a stainless steel operations counter"
                  className="aspect-4/3 h-auto w-full object-cover"
                  loading="lazy"
                />
              </div>
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-verdigris">
                <WifiOff className="text-copper size-4" aria-hidden="true" />
                <span>Every step operates reliably even offline</span>
              </p>
            </div>

            {/* Right 6-Step List */}
            <div className="lg:col-span-8 space-y-5" data-reveal-group>
              {DETAILED_WORKFLOW_STEPS.map((step) => {
                const Icon = ICON_MAP[step.iconName] ?? Building2;
                return (
                  <article
                    key={step.step}
                    className="rounded-3xl bg-ledger/60 border border-rule p-6 sm:p-8 flex flex-col sm:flex-row gap-5"
                  >
                    <div className="flex sm:flex-col items-center sm:items-start gap-3 shrink-0">
                      <span className="w-12 h-12 rounded-2xl bg-flour border border-rule text-verdigris flex items-center justify-center shadow-2xs">
                        <Icon className="w-5 h-5" aria-hidden="true" />
                      </span>
                      <span className="font-mono text-xs font-bold text-copper">
                        STEP 0{step.step}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <h3 className="text-xl font-bold text-oven-black tracking-tight">
                        {step.title}
                      </h3>
                      <p className="text-sm font-semibold text-verdigris">{step.summary}</p>
                      <p className="text-sm text-oven-black/75 leading-relaxed">{step.details}</p>
                      <p className="pt-2 text-xs font-mono font-semibold text-oven-black/65">
                        Output: {step.deliverable}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Dual-Signoff Handover Flow */}
      <section className="border-b border-white/10 bg-dark-ground py-20 text-dark-paper sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-12 max-w-2xl" data-reveal>
            <p className="mb-2 text-xs font-bold tracking-widest text-dark-verdigris uppercase">
              Shift Rollover Engine
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight text-flour sm:text-4xl">
              How Dual-Signoff Handovers Protect Everyone
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            {HANDOVER_STAGES.map((stage, idx) => (
              <div
                key={stage.step}
                className="relative rounded-2xl border border-white/10 bg-dark-surface p-6"
              >
                <span className="font-mono text-xs font-bold text-dark-copper">
                  0{stage.step}
                </span>
                <h3 className="mt-2 text-base font-bold text-flour">{stage.label}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-dark-paper/75">{stage.desc}</p>
                {idx < HANDOVER_STAGES.length - 1 && (
                  <ArrowRight
                    className="absolute top-1/2 -right-2.5 z-10 hidden -translate-y-1/2 text-dark-verdigris md:block size-4"
                    aria-hidden="true"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      <FinalCtaBand
        heading="Ready to Seal Your First Balanced Shift?"
        description="Set up your facility in minutes or schedule a guided walkthrough with our team."
      />
    </div>
  );
}
