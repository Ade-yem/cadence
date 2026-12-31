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
      <FaqAccordion
        heading="Questions Operations Teams Ask First"
        description="Straight answers on offline reliability, hardware, roles, and setup."
        items={HOME_FAQS}
      />
      <FinalCtaBand
        heading="Bring Every Shift Under One Ledger"
        description="Set up your workspace, isolate department access, and seal your first balanced shift today."
      />
    </div>
  );
}
