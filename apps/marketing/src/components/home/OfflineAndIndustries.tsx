/**
 * @file Editorial section highlighting offline-first continuity and multi-industry deployment.
 */

import React from 'react';
import { WifiOff, RefreshCw, ShieldCheck, ArrowRight } from 'lucide-react';
import { Button } from '../shared/Button';

const INDUSTRIES = [
  {
    title: 'Commercial Bakeries',
    description:
      'Our anchor workflow: connect flour drawdowns, oven yields, bread dispatch, and counter cash seals.',
    image: '/images/industry-bakery.jpg',
    alt: 'Racks of freshly baked golden loaves inside a modern commercial bakery facility',
  },
  {
    title: 'Food & Batch Manufacturing',
    description:
      'Track bill-of-materials consumption, packaging runs, lot yields, and inter-station handoffs.',
    image: '/images/industry-manufacturing.jpg',
    alt: 'Clean small-batch food processing line with neatly arranged stainless steel shelving',
  },
  {
    title: 'Retail & Distribution Hubs',
    description:
      'Control wholesale credit accounts, counter split-payments, box fulfillment, and blind closing counts.',
    image: '/images/industry-retail-dispatch.jpg',
    alt: 'Modern retail checkout and fulfillment dispatch counter with stacked kraft boxes',
  },
] as const;

/**
 * @description Renders offline-first tablet editorial split plus 3 industry showcase cards.
 * @returns {React.ReactElement} Offline & industries section.
 */
export function OfflineAndIndustries(): React.ReactElement {
  return (
    <>
      {/* Offline-First Continuity Split */}
      <section className="border-b border-white/10 bg-dark-ground py-20 text-dark-paper sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
            <div className="relative lg:col-span-6">
              <div className="overflow-hidden rounded-3xl border border-white/10 shadow-2xl">
                <img
                  src="/images/editorial-offline-tablet.jpg"
                  alt="Hands using a rugged tablet on a clean stainless steel counter during daily operations"
                  className="aspect-4/3 h-auto w-full object-cover"
                  loading="lazy"
                />
              </div>
              {/* Floating status badge */}
              <div className="absolute bottom-4 flex items-center gap-3 rounded-2xl border border-dark-verdigris/30 bg-dark-ground/92 px-4 py-3 shadow-xl backdrop-blur-md sm:right-auto sm:bottom-6 sm:left-6 inset-x-4">
                <span className="flex shrink-0 items-center justify-center rounded-full bg-dark-egg-wash/20 text-dark-egg-wash size-8">
                  <WifiOff className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-bold text-flour">Working Offline · 14 Queued</p>
                  <p className="font-mono text-[11px] text-dark-paper/75">
                    Auto-syncs on reconnect · 0 lost events
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-6 lg:col-span-6" data-reveal>
              <p className="text-xs font-bold tracking-widest text-dark-verdigris uppercase">
                Built for Real-World Networks
              </p>
              <h2 className="text-3xl leading-[1.14] font-extrabold tracking-tight text-flour sm:text-4xl lg:text-[42px]">
                Keep Selling &amp; Logging Even When the Internet Drops
              </h2>
              <p className="text-base leading-relaxed text-dark-paper/80">
                Most cloud POS tools freeze the moment Wi-Fi cuts out. Cadence persists every mutation locally on existing devices so reconnects never duplicate or drop a shift entry.
              </p>

              <ul className="space-y-3.5 pt-2">
                <li className="flex items-start gap-3 text-sm text-dark-paper/85">
                  <WifiOff className="mt-0.5 shrink-0 text-dark-copper size-4" aria-hidden="true" />
                  <span>Full order, production, and handover uptime with zero signal.</span>
                </li>
                <li className="flex items-start gap-3 text-sm text-dark-paper/85">
                  <RefreshCw className="mt-0.5 shrink-0 text-dark-verdigris size-4" aria-hidden="true" />
                  <span>Idempotent background sync prevents duplicate charges or double stock hits.</span>
                </li>
                <li className="flex items-start gap-3 text-sm text-dark-paper/85">
                  <ShieldCheck className="mt-0.5 shrink-0 text-dark-rye size-4" aria-hidden="true" />
                  <span>Runs in the browser, no expensive proprietary hardware required.</span>
                </li>
              </ul>

              <div className="pt-2">
                <Button
                  to="/how-it-works"
                  variant="outlineLight"
                  icon={<ArrowRight className="size-4" />}
                >
                  See the Full Workflow
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Multi-Industry Showcase */}
      <section className="border-b border-rule bg-flour py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto mb-14 max-w-3xl text-center" data-reveal>
            <p className="mb-3 text-xs font-bold tracking-widest text-verdigris uppercase">
              Built to Adapt
            </p>
            <h2 className="text-3xl leading-[1.14] font-extrabold tracking-tight text-oven-black sm:text-4xl lg:text-5xl">
              One Engine Across Shift-Based Industries
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-oven-black/75 sm:text-lg">
              Start with our ready-made department template and rename lines, rooms, and roles to
              fit your exact floor layout.
            </p>
          </div>

          <div data-reveal-group className="grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
            {INDUSTRIES.map((industry) => (
              <article
                key={industry.title}
                className="group flex flex-col overflow-hidden rounded-3xl border border-rule bg-ledger transition-colors hover:border-verdigris/50"
              >
                <div className="aspect-4/5 overflow-hidden">
                  <img
                    src={industry.image}
                    alt={industry.alt}
                    className="object-cover transition-transform duration-500 group-hover:scale-105 size-full"
                    loading="lazy"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <h3 className="text-xl font-bold tracking-tight text-oven-black">
                      {industry.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-oven-black/75">
                      {industry.description}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
