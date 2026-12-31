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
        eyebrow="About Cadence"
        heading="Built to End Guesswork on Busy Operational Floors."
        description="We built Cadence so growing shift-based businesses can trust every stock count, every batch yield, and every closing cash drawer without babysitting the register."
        backgroundImage="/images/hero-about-team.jpg"
        primaryCta={{ text: 'Get Started Free', href: getAppUrl('/register') }}
        secondaryCta={{ text: 'Explore Features', href: '/features' }}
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

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-7" data-reveal-group>
              {PAIN_POINTS.map((point, idx) => (
                <div
                  key={point.title}
                  className="space-y-2 rounded-2xl border border-rule bg-ledger/70 p-6"
                >
                  <span className="font-mono text-xs font-bold text-copper">0{idx + 1}</span>
                  <h3 className="text-lg font-bold text-oven-black">{point.title}</h3>
                  <p className="text-sm leading-relaxed text-oven-black/75">{point.desc}</p>
                </div>
              ))}
            </div>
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
