/**
 * @file Core architectural principles section for the About page.
 */

import React from 'react';
import { Link } from 'react-router';
import { Layers, ShieldCheck, Scale, Award, ArrowRight } from 'lucide-react';

const TRUST_POINTS = [
  {
    title: 'Expertise & Objectivity',
    description:
      'Designed around real-world business floors, inventory warehouses, and fulfillment workflows.',
    icon: Layers,
  },
  {
    title: 'Isolated Station Roles',
    description:
      'Operators manage production yields; sales teams handle orders and registers with security.',
    icon: ShieldCheck,
  },
  {
    title: 'Immutable Ledgers',
    description:
      'Every stock movement and cash transaction is recorded with tamper-evident audit trails.',
    icon: Scale,
  },
  {
    title: 'Verifiable Reconciliation',
    description:
      'End-of-shift drawer handovers balance to the exact currency unit before sign-off.',
    icon: Award,
  },
] as const;

/**
 * @description Renders the 4 core operational pillars paired with cohesive warehouse photography.
 * @returns {React.ReactElement} About trust section element.
 */
export function AboutTrustSection(): React.ReactElement {
  return (
    <section className="relative py-24 sm:py-32 bg-ledger/40 border-b border-rule overflow-hidden">
      {/* Decorative top-right watermark circle */}
      <div
        className="hidden md:flex absolute top-12 right-12 w-14 h-14 rounded-full border border-rule items-center justify-center text-oven-black/20 select-none pointer-events-none"
        aria-hidden="true"
      >
        <span className="text-2xl font-serif">§</span>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Left: Content & 4 Feature Rows (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Finview 4-dot star badge */}
            <div className="inline-flex items-center gap-2">
              <svg
                className="w-4 h-4 text-copper"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="8" cy="2" r="1.5" fill="#A9501A" />
                <circle cx="14" cy="8" r="1.5" fill="#0B5C63" />
                <circle cx="8" cy="14" r="1.5" fill="#A9501A" />
                <circle cx="2" cy="8" r="1.5" fill="#0B5C63" />
              </svg>
              <span className="text-sm font-semibold text-verdigris tracking-wide">About Us</span>
            </div>

            <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-oven-black tracking-tight leading-[1.18]">
              Your Trusted Platform for Business Operations & Reconciliation
            </h2>

            <p className="text-base sm:text-lg text-oven-black/75 leading-relaxed font-normal max-w-2xl">
              We are dedicated to providing businesses with a reliable, ledger-backed platform that
              eliminates discrepancies between warehouses, production units, and sales registers.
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
                src="/images/about_illustration_transparent.svg"
                alt="Bakery trust and operations specialist illustration"
                className="w-full h-auto max-h-110 object-contain drop-shadow-sm transition-transform duration-500 hover:scale-105"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
