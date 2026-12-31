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
    <section className="border-b border-rule bg-ledger/40 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-14 max-w-3xl text-center" data-reveal>
          <p className="mb-3 text-xs font-bold tracking-widest text-verdigris uppercase">
            End-to-End Flow
          </p>
          <h2 className="text-3xl leading-[1.14] font-extrabold tracking-tight text-oven-black sm:text-4xl lg:text-5xl">
            From Morning Intake to Sealed Handover
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-oven-black/75 sm:text-lg">
            Select any stage to inspect who owns it and the exact ledger record it produces.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-reveal-group>
          {WORKING_STEPS.map((item) => {
            const isActive = item.step === activeStepId;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => setActiveStepId(item.step)}
                aria-pressed={isActive}
                className={`cursor-pointer rounded-2xl border p-5 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris ${
                  isActive
                    ? '-translate-y-0.5 border-oven-black bg-oven-black text-flour shadow-lg'
                    : 'border-rule bg-flour text-oven-black hover:border-verdigris/60'
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span
                    className={`rounded-full px-2.5 py-1 font-mono text-xs font-bold ${
                      isActive
                        ? 'bg-dark-copper/20 text-dark-copper'
                        : 'bg-verdigris/10 text-verdigris'
                    }`}
                  >
                    {item.step}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      isActive ? 'text-dark-paper/70' : 'text-oven-black/55'
                    }`}
                  >
                    {item.role}
                  </span>
                </div>
                <h3 className="text-base font-bold tracking-tight">{item.title}</h3>
                <p
                  className={`mt-1.5 text-xs leading-relaxed ${
                    isActive ? 'text-dark-paper/80' : 'text-oven-black/70'
                  }`}
                >
                  {item.summary}
                </p>
              </button>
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
