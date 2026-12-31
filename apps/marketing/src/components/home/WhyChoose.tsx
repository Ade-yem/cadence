/**
 * @file Editorial split section explaining why shift-based businesses choose Cadence.
 */

import React from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { Button } from '../shared/Button';

const VALUE_PROPOSITIONS = [
  'Centralized multi-branch oversight',
  'Real-time inventory & cash visibility',
  'Granular staff & department roles',
  'Tamper-evident audit history',
] as const;

/**
 * @description Renders the Why Choose Cadence editorial split using cohesive warehouse photography.
 * @returns {React.ReactElement} Editorial section element.
 */
export function HomeWhyChoose(): React.ReactElement {
  return (
    <section className="border-b border-rule bg-flour py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-rule shadow-lg">
              <img
                src="/images/editorial-warehouse-control.jpg"
                alt="Inventory lead scanning neatly organized raw materials on steel shelving"
                className="aspect-4/3 h-auto w-full object-cover"
                loading="lazy"
              />
            </div>
          </div>

          <div className="space-y-6 lg:col-span-6" data-reveal>
            <p className="text-xs font-bold tracking-widest text-verdigris uppercase">
              Why Choose Cadence
            </p>

            <h2 className="text-3xl leading-[1.14] font-extrabold tracking-tight text-oven-black sm:text-4xl lg:text-[42px]">
              End the Shift Blame Loop for Good.
            </h2>

            <p className="text-base leading-relaxed text-oven-black/75 sm:text-lg">
              When stock goes missing or drawers fall short, spreadsheets and chat threads only
              point fingers. Cadence links every intake, batch, order, and handover to the exact
              person and timestamp that recorded it.
            </p>

            <ul className="grid grid-cols-1 gap-3.5 pt-2 sm:grid-cols-2">
              {VALUE_PROPOSITIONS.map((prop) => (
                <li key={prop} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex shrink-0 items-center justify-center rounded-full bg-verdigris/15 text-verdigris size-5">
                    <Check className="size-3 stroke-3" aria-hidden="true" />
                  </span>
                  <span className="text-sm font-semibold text-oven-black/90">{prop}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button to="/about" variant="primary" icon={<ArrowRight className="size-4" />}>
                Read Our Story
              </Button>
              <Button to="/features" variant="secondary">
                Explore All Features
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
