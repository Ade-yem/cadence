/**
 * @file Flagship Cadence homepage uniting dark precision hero, interactive UI demos,
 * editorial photography, FAQ, and conversion CTAs.
 */

import React from 'react';
import { HomeHero } from '../components/home/Hero';
import { OutcomeStrip } from '../components/home/OutcomeStrip';
import { RoleBoundaryExplorer } from '../components/home/RoleBoundaryExplorer';
import { ReconciliationDemo } from '../components/home/ReconciliationDemo';
import { HomePlatformOverview } from '../components/home/PlatformOverview';
import { OfflineAndIndustries } from '../components/home/OfflineAndIndustries';
import { HomeWhyChoose } from '../components/home/WhyChoose';
import { HomeWorkingProcess } from '../components/home/WorkingProcess';
import { FaqAccordion, type FaqItem } from '../components/shared/FaqAccordion';
import { FinalCtaBand } from '../components/shared/FinalCtaBand';

const HOME_FAQS: readonly FaqItem[] = [
  {
    question: 'Does Cadence really work when the internet goes down?',
    answer:
      'Yes. Cadence is engineered as an offline-first Progressive Web App. Orders, production runs, stock transfers, and shift handovers save locally with stable event IDs and sync automatically once connectivity returns without duplicating records.',
  },
  {
    question: 'Do we need special POS hardware or barcode scanners?',
    answer:
      'No. Your team can run Cadence on existing Android/iOS phones, tablets, laptops, or counter desktops. Every station gets a role-specific interface tailored to its screen size.',
  },
  {
    question: 'Can we customize departments and staff roles for our facility?',
    answer:
      'Yes. New workspaces start with a ready-made template (Store, Production, Dispatch, Reception), and owners can rename, add, or deactivate departments and custom roles anytime without engineering help.',
  },
  {
    question: 'How does Cadence prevent silent editing of past cash or stock records?',
    answer:
      'All inventory and financial movements are stored as append-only ledgers. Corrections use linked compensating entries with an audit trail rather than deleting or overwriting finalized shift history.',
  },
  {
    question: 'Is Cadence only for bakeries?',
    answer:
      'Commercial bakeries are our anchor reference workflow, and the exact same shift, batch, dispatch, and cash reconciliation engine adapts cleanly to food manufacturing, packaging hubs, retail chains, and warehouses.',
  },
];

/**
 * @description Renders the complete redesigned Cadence homepage.
 * @returns {React.ReactElement} Homepage view.
 */
export function Home(): React.ReactElement {
  return (
    <div className="bg-flour font-sans text-oven-black">
      <HomeHero />
      <OutcomeStrip />
      <RoleBoundaryExplorer />
      <ReconciliationDemo />
      <HomePlatformOverview />
      <OfflineAndIndustries />
      <HomeWhyChoose />
      <HomeWorkingProcess />

      {/* FINAL CALL TO ACTION */}
      <section className="py-20 sm:py-24 bg-verdigris text-flour border-b border-verdigris-lift">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-flour mb-6">
            Bring Your Entire Business Together
          </h2>

          <p className="text-base sm:text-lg text-flour/90 max-w-2xl mx-auto leading-relaxed mb-8">
            Manage inventory, sales, staff, finances, and daily operations from one platform.
            Simplify workflows, improve accountability, and stay in control with Cadence.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button
              to={import.meta.env.VITE_PUBLIC_APP_URL || ''}
              variant="copper"
              size="lg"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              Get Started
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
    </div>
  );
}
