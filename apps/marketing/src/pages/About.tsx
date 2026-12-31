/**
 * @file About Us page highlighting Cadence's mission, core ledger principles, and industry focus.
 */

import React from 'react';
import { InnerPageHero } from '../components/shared/InnerPageHero';
import { AboutTrustSection } from '../components/shared/AboutTrustSection';
import { FinalCtaBand } from '../components/shared/FinalCtaBand';
import { getAppUrl } from '../utils/appUrl';

const PAIN_POINTS = [
  {
    title: 'The Shift Blame Loop',
    desc: 'Outgoing and incoming crews argue over when stock went missing because nobody sealed counts at rollover.',
  },
  {
    title: 'Dispatch Leaks',
    desc: 'Products leave the storeroom before payment verification or without a linked order queue.',
  },
  {
    title: 'Owner Blindness',
    desc: 'Founders stay chained to the floor because remote visibility means trusting edited spreadsheets.',
  },
  {
    title: 'Network Fragility',
    desc: 'Cloud-only POS tools halt completely during everyday internet interruptions.',
  },
] as const;

/**
 * @description Renders the redesigned About page with zero duplicated imagery.
 * @returns {React.ReactElement} About page view.
 */
export function About(): React.ReactElement {
  return (
    <div className="bg-flour font-sans text-oven-black">
      <InnerPageHero
        heading="Better Operations. Better Business Management."
        description="Learn how Cadence connects business operations, departments, teams, and records in one centralized platform."
        backgroundImage="/images/magnific_flatdesignbusinesscommunicationconcept5268376243_lJoFq9sgv9.png"
        primaryCta={{
          text: 'Get Started Free',
          href: import.meta.env.VITE_PUBLIC_APP_URL || '',
        }}
        secondaryCta={{
          text: 'Explore Features',
          href: '/features',
        }}
      />

      {/* Origin / Why We Built Cadence */}
      <section className="border-b border-rule bg-flour py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5" data-reveal>
              <p className="text-xs font-bold tracking-widest text-verdigris uppercase">
                Why We Built Cadence
              </p>
              <h2 className="text-3xl leading-[1.15] font-extrabold tracking-tight text-oven-black sm:text-4xl">
                Four Problems Every Shift-Based Owner Knows Too Well
              </h2>
              <p className="text-base leading-relaxed text-oven-black/75">
                Commercial bakeries showed us the toughest real-world test: perishable inventory,
                multiple shifts, cash and bank transfers, wholesale credit, and spotty networks. If
                our ledger holds up there, it holds up anywhere.
              </p>
            </div>

      {/* 3. About Us / Trusted Platform (4 Value Points + Central Specialist Illustration) */}
      <AboutTrustSection />

      {/* 5. Our Working Process (4 Cards + Character Illustration) */}
      <HomeWorkingProcess />

      {/* 7. Final Call to Action */}
      <section className="py-20 sm:py-24 bg-verdigris text-flour">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-6">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
            Ready to Connect Your Business Operations?
          </h2>
          <p className="text-base sm:text-lg text-flour/90 max-w-xl mx-auto leading-relaxed">
            Join growing businesses across retail, manufacturing, and commerce that maintain clarity
            across inventory intake, daily production, and sales.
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
              to="/contact"
              variant="secondary"
              size="lg"
              className="bg-flour text-verdigris hover:bg-ledger"
            >
              Contact Us
            </Button>
          </div>
        </div>
      </section>

      <AboutTrustSection />

      <FinalCtaBand
        heading="Ready to Connect Every Department?"
        description="Join shift-based teams bringing calm, auditable clarity to inventory, production, and cash."
      />
    </div>
  );
}
