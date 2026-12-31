/**
 * @file Interactive shift reconciliation ledger preview contrasting Balanced vs Variance states.
 */

import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, Lock } from 'lucide-react';

/**
 * @description Demonstrates Cadence's real reconciliation math with an interactive state toggle.
 * @returns {React.ReactElement} Reconciliation demo section.
 */
export function ReconciliationDemo(): React.ReactElement {
  const [hasVariance, setHasVariance] = useState(false);

  const openingStock = 40;
  const acceptedProduction = 580;
  const fulfilledOrders = 532;
  const expectedStock = openingStock + acceptedProduction - fulfilledOrders; // 88
  const physicalCount = hasVariance ? 76 : 88;
  const delta = physicalCount - expectedStock;

  return (
    <section className="bg-ledger-pattern border-b border-rule bg-ledger/60 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-14">
          {/* Narrative (5 cols) */}
          <div className="space-y-6 lg:col-span-5" data-reveal>
            <p className="text-xs font-bold tracking-widest text-verdigris uppercase">
              Append-Only Ledger Math
            </p>
            <h2 className="text-3xl leading-[1.15] font-extrabold tracking-tight text-oven-black sm:text-4xl">
              Handovers Seal to the Exact Unit, Never Guesswork
            </h2>
            <p className="text-base leading-relaxed text-oven-black/75">
              Outgoing shift leads submit a physical count. Incoming leads verify independently before
              co-signing. If stock or cash deviates by even one unit, Cadence logs an immutable
              exception and notifies the owner in seconds.
            </p>

            {/* Interactive State Switcher */}
            <div className="inline-flex rounded-full border border-rule bg-flour p-1 shadow-2xs">
              <button
                type="button"
                onClick={() => setHasVariance(false)}
                aria-pressed={!hasVariance}
                className={`cursor-pointer rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                  !hasVariance
                    ? 'bg-status-balanced text-flour'
                    : 'text-oven-black/70 hover:text-oven-black'
                }`}
              >
                Balanced Shift (Δ 0)
              </button>
              <button
                type="button"
                onClick={() => setHasVariance(true)}
                aria-pressed={hasVariance}
                className={`cursor-pointer rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                  hasVariance
                    ? 'bg-status-unbalanced text-flour'
                    : 'text-oven-black/70 hover:text-oven-black'
                }`}
              >
                Variance Flagged (Δ −12)
              </button>
            </div>
          </div>

          {/* Coded Ledger Card (7 cols) */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-3xl border border-rule bg-flour shadow-xl">
              {/* Ledger Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-oven-black px-6 py-4 text-flour">
                <div>
                  <p className="font-mono text-xs text-dark-verdigris">SHIFT SEAL · #SH-2026-0419</p>
                  <p className="mt-0.5 text-sm font-bold">Dispatch Handover · Morning → Evening</p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                    hasVariance
                      ? 'border border-dark-red/40 bg-dark-red/20 text-dark-red'
                      : 'border border-dark-rye/40 bg-dark-rye/20 text-dark-rye'
                  }`}
                >
                  {hasVariance ? (
                    <>
                      <AlertTriangle className="size-3.5" aria-hidden="true" />
                      <span>Unbalanced</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      <span>Balanced</span>
                    </>
                  )}
                </span>
              </div>

              {/* Ledger Rows */}
              <div className="space-y-4 p-6 sm:p-8">
                <div className="space-y-2.5 font-mono text-sm tabular-nums">
                  <div className="flex justify-between border-b border-rule/70 py-2">
                    <span className="font-sans text-oven-black/70">Opening Stock (Verified)</span>
                    <span className="font-semibold text-oven-black">+{openingStock} units</span>
                  </div>
                  <div className="flex justify-between border-b border-rule/70 py-2">
                    <span className="font-sans text-oven-black/70">Accepted from Production</span>
                    <span className="font-semibold text-status-balanced">
                      +{acceptedProduction} units
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-rule/70 py-2">
                    <span className="font-sans text-oven-black/70">Fulfilled &amp; Dispatched Orders</span>
                    <span className="font-semibold text-oven-black">−{fulfilledOrders} units</span>
                  </div>
                  <div className="flex justify-between border-b-2 border-oven-black/20 py-2.5">
                    <span className="font-sans font-bold text-oven-black">Expected Closing Stock</span>
                    <span className="font-bold text-oven-black">{expectedStock} units</span>
                  </div>
                  <div className="flex justify-between py-2">
                    <span className="font-sans font-semibold text-oven-black">
                      Incoming Physical Audit Count
                    </span>
                    <span className="font-bold text-verdigris">{physicalCount} units</span>
                  </div>
                </div>

                {/* Delta Outcome Box */}
                <div
                  className={`flex flex-col justify-between gap-2 rounded-2xl border p-4 sm:flex-row sm:items-center ${
                    hasVariance
                      ? 'border-status-unbalanced/30 bg-status-unbalanced/10 text-status-unbalanced'
                      : 'border-status-balanced/30 bg-status-balanced/10 text-status-balanced'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold tracking-wider uppercase">
                      Reconciliation Delta (Δ)
                    </p>
                    <p className="mt-0.5 text-xs text-oven-black/80">
                      {hasVariance
                        ? 'Owner alert triggered in ≤ 30s. Record sealed with linked investigation note.'
                        : 'Silent log appended. Morning & evening shift leads co-signed.'}
                    </p>
                  </div>
                  <p className="font-mono text-2xl font-extrabold tabular-nums">
                    {delta === 0 ? '0' : `−${Math.abs(delta)}`} units
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 font-mono text-[11px] text-oven-black/60">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="text-verdigris size-3.5" aria-hidden="true" />
                    Dual-signed · Immutable entry
                  </span>
                  <span>No silent edits allowed</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
