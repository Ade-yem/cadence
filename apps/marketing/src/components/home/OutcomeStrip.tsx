/**
 * @file Architectural KPI target strip highlighting Cadence's operational design goals.
 */

import React from 'react';

const OUTCOME_TARGETS = [
  {
    metric: '≥ 85%',
    label: 'Shrinkage reduction target',
    detail: 'Measured within 30 days by closing unrecorded dispatch & stock gaps.',
  },
  {
    metric: '< 4 min',
    label: 'Dual-signoff shift handover',
    detail: 'Outgoing and incoming leads verify cash & stock without paper delays.',
  },
  {
    metric: '0%',
    label: 'Offline data loss goal',
    detail: 'Queue orders, production runs, and handovers locally during outages.',
  },
  {
    metric: '≤ 30s',
    label: 'Exception alert delivery',
    detail: 'Owners receive calm, immediate notice only when a shift closes unbalanced.',
  },
] as const;

/**
 * @description Renders a hairline-divided metrics strip grounded in Cadence PRD targets.
 * @returns {React.ReactElement} Outcome strip section.
 */
export function OutcomeStrip(): React.ReactElement {
  return (
    <section
      aria-label="Operational target outcomes"
      className="border-b border-rule bg-ledger"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div
          data-reveal-group
          className="grid grid-cols-1 divide-y divide-rule sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
        >
          {OUTCOME_TARGETS.map((item) => (
            <div key={item.label} className="py-8 sm:px-6 sm:py-10 first:sm:pl-0 last:sm:pr-0">
              <p className="font-mono text-3xl font-bold tracking-tight text-verdigris tabular-nums sm:text-4xl">
                {item.metric}
              </p>
              <p className="mt-2 text-sm font-bold text-oven-black">{item.label}</p>
              <p className="mt-1 text-xs leading-relaxed text-oven-black/70">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
