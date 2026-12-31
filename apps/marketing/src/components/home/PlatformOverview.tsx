/**
 * @file Platform Overview capability grid linking cleanly to anchored feature sections.
 */

import React from 'react';
import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import {
  OverviewIllustrationBadge,
  type OverviewIllustrationType,
} from './OverviewIllustrationBadge';

interface OverviewFeature {
  id: string;
  illustrationType: OverviewIllustrationType;
  title: string;
  description: string;
  link: string;
}

const OVERVIEW_FEATURES: readonly OverviewFeature[] = [
  {
    id: 'business-operations',
    illustrationType: 'operations',
    title: 'Operations & Shifts',
    description:
      'Connect procurement, processing, dispatch, and sales into one structured shift rhythm with dual-signoff seals.',
    link: '/features#departments',
  },
  {
    id: 'inventory-management',
    illustrationType: 'inventory',
    title: 'Inventory & Stock Control',
    description:
      'Track raw materials, finished goods, batch transfers, and shrinkage with append-only movement journals.',
    link: '/features#inventory',
  },
  {
    id: 'sales-order-management',
    illustrationType: 'sales',
    title: 'Sales & Orders',
    description:
      'Handle walk-in POS, split cash/transfer/credit tenders, wholesale accounts, and manual push-to-dispatch queues.',
    link: '/features#sales',
  },
  {
    id: 'staff-department-management',
    illustrationType: 'staff',
    title: 'Staff & Role Boundaries',
    description:
      'Create custom departments and tenant-owned roles so production, cashiers, and dispatch stay strictly isolated.',
    link: '/features#staff',
  },
  {
    id: 'financial-tracking',
    illustrationType: 'finance',
    title: 'Financial Reconciliation',
    description:
      'Reconcile physical cash drawers, bank transfers, expenses, and shift deltas before anyone clocks out.',
    link: '/features#reconciliation',
  },
  {
    id: 'reports-insights',
    illustrationType: 'reports',
    title: 'Analytics & Exception Alerts',
    description:
      'Monitor yield efficiency, shrinkage trends, and gross margins on demand with noise-free discrepancy alerts.',
    link: '/features#analytics',
  },
] as const;

/**
 * @description Renders a responsive 6-module capability grid with zero duplicate focus traps.
 * @returns {React.ReactElement} Platform Overview section.
 */
export function HomePlatformOverview(): React.ReactElement {
  return (
    <section className="border-b border-rule bg-ledger/40 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-14 max-w-3xl text-center" data-reveal>
          <p className="mb-3 text-xs font-bold tracking-widest text-verdigris uppercase">
            Platform Modules
          </p>
          <h2 className="text-3xl leading-[1.14] font-extrabold tracking-tight text-oven-black sm:text-4xl lg:text-5xl">
            Six Connected Modules. One Source of Truth.
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-oven-black/75 sm:text-lg">
            Replace disconnected spreadsheets, paper ledgers, and chat threads with tightly linked
            operational workflows.
          </p>
        </div>

        <div data-reveal-group className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {OVERVIEW_FEATURES.map((item) => (
            <Link
              key={item.id}
              to={item.link}
              className="group flex flex-col justify-between rounded-3xl border border-rule bg-flour p-7 transition-all duration-200 hover:border-verdigris/60 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
            >
              <div>
                <div className="mb-5 flex items-start justify-between gap-4">
                  <OverviewIllustrationBadge
                    type={item.illustrationType}
                    className="!mx-0 !p-3 !size-16"
                  />
                  <span className="flex shrink-0 items-center justify-center rounded-full border border-rule bg-ledger/60 text-oven-black/60 transition-colors group-hover:border-verdigris group-hover:bg-verdigris group-hover:text-flour size-9">
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </span>
                </div>

                <h3 className="text-lg font-bold tracking-tight text-oven-black transition-colors group-hover:text-verdigris">
                  {item.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-oven-black/75">
                  {item.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
