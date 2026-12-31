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
    <section className="relative py-24 sm:py-32 bg-flour border-b border-rule overflow-hidden">
      {/* Decorative top-right currency watermark matching Finview template */}
      <div
        className="hidden md:flex absolute top-12 right-12 w-14 h-14 rounded-full border border-rule/80 items-center justify-center text-oven-black/20 select-none pointer-events-none"
        aria-hidden="true"
      >
        <span className="text-2xl font-serif">§</span>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header with Finview 4-dot star badge */}
        <div className="max-w-3xl mx-auto text-center">
          <div className="inline-flex items-center gap-2 mb-4">
            <svg className="w-4 h-4 text-copper" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="2" r="1.5" fill="#A9501A" />
              <circle cx="14" cy="8" r="1.5" fill="#0B5C63" />
              <circle cx="8" cy="14" r="1.5" fill="#A9501A" />
              <circle cx="2" cy="8" r="1.5" fill="#0B5C63" />
            </svg>
            <span className="text-sm sm:text-base font-semibold text-verdigris tracking-wide">
              Platform Overview
            </span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-oven-black tracking-tight leading-[1.18]">
            Empowering Your Business with Real-Time Operations and Control
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-oven-black/75 sm:text-lg">
            Replace disconnected spreadsheets, paper ledgers, and chat threads with tightly linked
            operational workflows.
          </p>
        </div>

      {/* Infinite Self-Smooth Marquee Slider Track with Gradient Masks */}
      <div className="relative mt-16 sm:mt-20 overflow-hidden w-full">
        {/* Edge fade gradients for elegant seamless transition */}
        <div
          className="pointer-events-none absolute left-0 top-0 bottom-0 w-16 sm:w-28 bg-linear-to-r from-flour to-transparent z-10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute right-0 top-0 bottom-0 w-16 sm:w-28 bg-linear-to-l from-flour to-transparent z-10"
          aria-hidden="true"
        />

        {/* Continuous Animated Marquee Track */}
        <div className="animate-marquee-scroll flex gap-6 px-4 py-4">
          {MARQUEE_ITEMS.map((item, idx) => (
            <TiltCard key={`${item.id}-${idx}`}>
              <div className="shrink-0 w-75 sm:w-87.5 lg:w-95 group bg-ledger/60 hover:bg-ledger rounded-3xl p-8 border border-rule/90 hover:border-verdigris/60 transition-all duration-300 flex flex-col justify-between items-center text-center shadow-xs hover:shadow-md cursor-grab active:cursor-grabbing select-none h-full">
                <div>
                  {/* Visual Vector Illustration in Circular Badge */}
                  <div className="mb-7">
                    <OverviewIllustrationBadge type={item.illustrationType} />
                  </div>

                  {/* Card Title with Clear Typography */}
                  <h3 className="text-xl font-bold text-oven-black tracking-tight group-hover:text-verdigris transition-colors min-h-14 flex items-center justify-center">
                    {item.title}
                  </h3>

                  {/* Description with readable font size and high contrast */}
                  <p className="mt-3.5 text-sm sm:text-[15px] leading-relaxed text-oven-black/75">
                    {item.description}
                  </p>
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
