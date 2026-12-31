/**
 * @file Interactive 8-step operational lifecycle explorer with live deliverable detail bar.
 */

import React, { useState } from 'react';
import { CheckCircle2, ArrowRight } from 'lucide-react';
import { Button } from '../shared/Button';

interface WorkingStep {
  step: string;
  title: string;
  summary: string;
  deliverable: string;
  role: string;
}

const WORKING_STEPS: readonly WorkingStep[] = [
  {
    step: '01',
    title: 'Business Setup',
    summary: 'Configure branches, base currency, tax rules, and shift schedules in minutes.',
    deliverable: 'Verified multi-branch workspace',
    role: 'Owner',
  },
  {
    step: '02',
    title: 'Departments & Roles',
    summary: 'Map floor zones and assign tenant-owned roles with strict read/write isolation.',
    deliverable: 'Custom RBAC permission matrix',
    role: 'Owner / Admin',
  },
  {
    step: '03',
    title: 'Inventory & Procurement',
    summary: 'Log supplier arrivals, unit costs, low-stock thresholds, and petty-cash expenses.',
    deliverable: 'Append-only raw stock journal',
    role: 'Shift Manager',
  },
  {
    step: '04',
    title: 'Production Runs',
    summary: 'Record raw material drawdowns, finished batch counts, and scrap without showing cash.',
    deliverable: 'Pending transfer manifest',
    role: 'Production Lead',
  },
  {
    step: '05',
    title: 'Sales & Orders',
    summary: 'Process retail or wholesale orders with split tenders and explicit push-to-dispatch.',
    deliverable: 'Paid order & tender ledger',
    role: 'Cashier / Reception',
  },
  {
    step: '06',
    title: 'Dispatch Fulfillment',
    summary: 'Accept incoming batches, pack pushed orders, and decrement shelf counts accurately.',
    deliverable: 'Verified fulfillment count',
    role: 'Dispatch Officer',
  },
  {
    step: '07',
    title: 'Dual-Signoff Handover',
    summary: 'Outgoing and incoming leads independently count stock and cash before sealing.',
    deliverable: 'Signed shift reconciliation seal',
    role: 'Outgoing & Incoming Leads',
  },
  {
    step: '08',
    title: 'Alerts & Analytics',
    summary: 'Surface real variance alerts in ≤30 seconds while keeping daily operations noise-free.',
    deliverable: 'Audit-ready executive digest',
    role: 'Owner / Controller',
  },
] as const;

/**
 * @description Renders an interactive 8-step grid that reveals operational context on selection.
 * @returns {React.ReactElement} Working process section.
 */
export function HomeWorkingProcess(): React.ReactElement {
  const [activeStepId, setActiveStepId] = useState('01');
  const activeStep = WORKING_STEPS.find((s) => s.step === activeStepId) ?? WORKING_STEPS[0];

  return (
    <section className="relative pt-24 sm:pt-32 pb-28 sm:pb-36 bg-flour border-b border-rule overflow-hidden">
      {/* Background */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 sm:h-52 bg-ledger/50 border-t border-rule/40"
        aria-hidden="true"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Section Heading */}
        <div className="max-w-3xl mx-auto text-center mb-14 sm:mb-20">
          <div className="inline-flex items-center gap-2 mb-4">
            <svg className="w-4 h-4 text-copper" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <circle cx="8" cy="2" r="1.5" fill="#A9501A" />
              <circle cx="14" cy="8" r="1.5" fill="#0B5C63" />
              <circle cx="8" cy="14" r="1.5" fill="#A9501A" />
              <circle cx="2" cy="8" r="1.5" fill="#0B5C63" />
            </svg>

            <span className="text-sm sm:text-base font-semibold text-verdigris tracking-wide">
              Our Working Process
            </span>
          </div>

          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-oven-black tracking-tight leading-[1.18]">
            Everything Your Business Needs to Stay Organized
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-oven-black/75 sm:text-lg">
            Select any stage to inspect who owns it and the exact ledger record it produces.
          </p>
        </div>

        {/* Process Cards with Transmission Flow Lines */}
        <div
          data-reveal-group
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-10 lg:gap-y-12 px-6 sm:px-8 lg:px-0 relative"
        >
          {/* Desktop (lg) Wrap-around Transmission Line: Card 04 -> Card 05 */}
          <div
            className="hidden lg:block pointer-events-none absolute inset-0 z-20"
            aria-hidden="true"
          >
            <div className="absolute top-14.75 left-full w-8 h-[calc(50%-59px)] border-t-2 border-r-2 border-b-2 border-verdigris/55 rounded-r-3xl" />
            <div className="absolute top-1/2 -translate-y-px inset-x-0 h-0.5 bg-linear-to-l from-verdigris/55 via-copper/60 to-verdigris/55" />
            <div className="absolute top-1/2 -left-8 w-8 h-21 border-t-2 border-l-2 border-b-2 border-verdigris/55 rounded-l-3xl">
              <span className="absolute -bottom-1.25 right-0 translate-x-1 w-2 h-2 rounded-full bg-copper shadow-xs" />
            </div>
          </div>

          {WORKING_STEPS.map((item, index) => {
            const isActive = activeStep === item.step;
            const isNotLast = index < WORKING_STEPS.length - 1;
            const isNotLastInLgRow = (index + 1) % 4 !== 0;
            const isNotLastInSmRow = (index + 1) % 2 !== 0;

            return (
              <div key={item.step} className="relative flex flex-col h-full">
                {/* Horizontal Transmission Line between adjacent cards in the same row */}
                {isNotLast && (
                  <div
                    className={`hidden ${isNotLastInSmRow ? 'sm:flex' : ''} ${
                      isNotLastInLgRow ? 'lg:flex' : 'lg:hidden'
                    } items-center absolute top-13 -right-5 w-5 h-4 z-20 pointer-events-none`}
                    aria-hidden="true"
                  >
                    <div className="w-full h-0.5 bg-linear-to-r from-verdigris/60 via-copper/60 to-verdigris/60 relative flex items-center justify-end">
                      <span className="w-2 h-2 rounded-full bg-copper shadow-xs translate-x-1" />
                    </div>
                  </div>
                )}

                {/* Mobile (< sm) Wrap-around Transmission Line between every consecutive card */}
                {isNotLast && (
                  <div
                    className="sm:hidden pointer-events-none absolute inset-0 z-20"
                    aria-hidden="true"
                  >
                    <div className="absolute top-14.75 -bottom-5 left-full w-5 border-t-2 border-r-2 border-b-2 border-verdigris/55 rounded-r-2xl" />
                    <div className="absolute -bottom-5 inset-x-0 h-0.5 bg-linear-to-l from-verdigris/55 via-copper/60 to-verdigris/55" />
                    <div className="absolute top-[calc(100%+18px)] -left-5 w-5 h-20.5 border-t-2 border-l-2 border-b-2 border-verdigris/55 rounded-l-2xl">
                      <span className="absolute -bottom-1.25 right-0 translate-x-1 w-2 h-2 rounded-full bg-copper shadow-xs" />
                    </div>
                  </div>
                )}

                {/* Tablet (sm..lg) Wrap-around Transmission Line at end of 2-card rows (02->03, 04->05, 06->07) */}
                {isNotLast && !isNotLastInSmRow && (
                  <div
                    className="hidden sm:block lg:hidden pointer-events-none absolute top-0 bottom-0 right-0 w-[calc(200%+1.25rem)] z-20"
                    aria-hidden="true"
                  >
                    <div className="absolute top-14.75 -bottom-5 left-full w-6 border-t-2 border-r-2 border-b-2 border-verdigris/55 rounded-r-3xl" />
                    <div className="absolute -bottom-5 inset-x-0 h-[2px] bg-linear-to-l from-verdigris/55 via-copper/60 to-verdigris/55" />
                    <div className="absolute top-[calc(100%+18px)] -left-6 w-6 h-[82px] border-t-2 border-l-2 border-b-2 border-verdigris/55 rounded-l-3xl">
                      <span className="absolute -bottom-[5px] right-0 translate-x-1 w-2 h-2 rounded-full bg-copper shadow-xs" />
                    </div>
                  </div>
                )}

                <TiltCard className="h-full">
                  <button
                    type="button"
                    onClick={() => setActiveStep(item.step)}
                    aria-pressed={isActive}
                    className={`group w-full h-full rounded-3xl p-6 sm:p-7 transition-all duration-300 flex flex-col items-center text-center relative shadow-sm min-h-[290px] ${
                      isActive
                        ? 'bg-flour border-2 border-oven-black ring-1 ring-oven-black/10 -translate-y-1'
                        : 'bg-flour/95 border border-rule hover:border-oven-black/50 hover:bg-flour'
                    }`}
                  >
                    {/* Icon */}
                    <div className="relative mb-7 mt-2">
                      <div className="w-[88px] h-[88px] rounded-full border-2 border-dashed border-rule group-hover:border-verdigris/60 p-2 flex items-center justify-center bg-ledger/70 transition-transform duration-300 group-hover:scale-105">
                        <div className="w-16 h-16 rounded-full bg-flour border border-rule/60 flex items-center justify-center shadow-sm">
                          <svg
                            viewBox="0 0 36 36"
                            fill="none"
                            stroke="currentColor"
                            className="w-7 h-7 text-verdigris"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            {ICONS[item.icon as keyof typeof ICONS]}
                          </svg>
                        </div>
                      </div>

                      {/* Number */}
                      <span className="absolute top-0 right-0 w-6 h-6 rounded-full bg-verdigris text-flour text-[11px] font-bold flex items-center justify-center shadow-sm">
                        {item.step}
                      </span>
                    </div>

                    {/* Title */}
                    <h3 className="text-lg font-bold text-oven-black tracking-tight group-hover:text-verdigris transition-colors mb-3">
                      {item.title}
                    </h3>

                    {/* Description */}
                    <p className="text-xs sm:text-[13px] text-oven-black/70 leading-relaxed">
                      {item.description}
                    </p>

                    {/* Active Indicator */}
                    <span
                      className={`mt-auto pt-5 text-xs font-semibold transition-colors ${
                        isActive
                          ? 'text-verdigris'
                          : 'text-oven-black/40 group-hover:text-verdigris'
                      }`}
                    ></span>
                  </button>
                </TiltCard>
              </div>
            );
          })}
        </div>

        {/* Active Step Detail Bar */}
        <div className="mt-6 flex flex-col justify-between gap-4 rounded-2xl border border-rule bg-flour p-6 shadow-xs md:flex-row md:items-center">
          <div className="flex items-start gap-3.5">
            <span className="flex shrink-0 items-center justify-center rounded-full bg-verdigris/10 text-verdigris size-9">
              <CheckCircle2 className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="font-mono text-xs font-bold tracking-wider text-copper uppercase">
                Step {activeStep.step} Deliverable · {activeStep.role}
              </p>
              <p className="mt-0.5 text-base font-bold text-oven-black">{activeStep.deliverable}</p>
            </div>
          </div>
          <Button
            to="/how-it-works"
            variant="secondary"
            size="sm"
            icon={<ArrowRight className="size-4" />}
          >
            View 6-Step Deep Dive
          </Button>
        </div>
      </div>
    </section>
  );
}
