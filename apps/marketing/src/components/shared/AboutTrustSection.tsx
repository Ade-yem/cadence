/**
 * @file Core architectural principles section for the About page.
 */

import React from 'react';
import { Link } from 'react-router';
import { Layers, ShieldCheck, Scale, Award, ArrowRight } from 'lucide-react';

const TRUST_POINTS = [
  {
    title: 'Append-Only Truth',
    description:
      'Every stock movement and payment is recorded as an immutable ledger entry corrected only with linked adjustments.',
    icon: Scale,
  },
  {
    title: 'Zero-Trust Role Isolation',
    description:
      'Production crews focus on yields, cashiers handle tenders, and dispatch handles fulfillment strictly enforced on the server.',
    icon: ShieldCheck,
  },
  {
    title: 'Floor-First Simplicity',
    description:
      'Designed around real storerooms, counters, and handheld devices rather than bloated ERP menus.',
    icon: Layers,
  },
  {
    title: 'Calm Exception Monitoring',
    description:
      'Owners are alerted immediately when a shift closes unbalanced, keeping daily dashboards noise-free.',
    icon: Award,
  },
] as const;

/**
 * @description Renders the 4 core operational pillars paired with cohesive warehouse photography.
 * @returns {React.ReactElement} About trust section element.
 */
export function AboutTrustSection(): React.ReactElement {
  return (
    <section className="border-b border-rule bg-ledger/50 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="space-y-6 lg:col-span-7" data-reveal>
            <p className="text-xs font-bold tracking-widest text-verdigris uppercase">
              Our Principles
            </p>
            <h2 className="text-3xl leading-[1.16] font-extrabold tracking-tight text-oven-black sm:text-4xl">
              Ledger-Grade Accountability Built for Real Operations
            </h2>
            <p className="max-w-2xl text-base leading-relaxed text-oven-black/75">
              We treat physical inventory and shift cash with the same rigor financial teams apply
              to bank ledgers while keeping daily workflows fast enough for a four-minute handover.
            </p>

            <div className="grid grid-cols-1 gap-5 pt-2 sm:grid-cols-2">
              {TRUST_POINTS.map((pt) => {
                const Icon = pt.icon;
                return (
                  <div
                    key={pt.title}
                    className="flex items-start gap-3.5 rounded-2xl border border-rule bg-flour p-5"
                  >
                    <span className="flex shrink-0 items-center justify-center rounded-xl bg-verdigris/10 text-verdigris size-10">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-bold text-oven-black">{pt.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-oven-black/75">
                        {pt.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2">
              <Link
                to="/features"
                className="inline-flex items-center gap-2 text-sm font-bold text-verdigris transition-colors hover:text-verdigris-lift"
              >
                <span>Inspect all platform modules</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-3xl border border-rule shadow-lg">
              <img
                src="/images/editorial-warehouse-control.jpg"
                alt="Operations lead auditing organized raw-material stock bins"
                className="aspect-4/3 h-auto w-full object-cover"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
