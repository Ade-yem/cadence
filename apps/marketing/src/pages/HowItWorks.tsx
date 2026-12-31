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
        primaryCta={{
          text: 'Get Started Free',
          href: import.meta.env.VITE_PUBLIC_APP_URL || '',
        }}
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

      {/* 5. Call to Action */}
      <section className="py-20 sm:py-24 bg-verdigris text-flour">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-6">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
            Ready to Streamline Your Daily Business Operations?
          </h2>
          <p className="text-base sm:text-lg text-flour/90 max-w-xl mx-auto leading-relaxed">
            Set up your organization, invite your team, and begin managing your operations in
            minutes.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <Button
              to={import.meta.env.VITE_PUBLIC_APP_URL || ''}
              variant="copper"
              size="lg"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              Get Started Free
            </Button>
            <Button
              to="/about"
              variant="secondary"
              size="lg"
              className="bg-flour text-verdigris hover:bg-ledger"
            >
              Learn More
            </Button>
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
