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
    <section className="relative py-24 sm:py-32 bg-flour border-b border-rule overflow-hidden">
      {/* Subtle globe watermark in the upper right matching template */}
      <div
        className="hidden xl:flex absolute top-12 right-12 w-14 h-14 rounded-full border border-rule/70 items-center justify-center text-oven-black/20 select-none pointer-events-none"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          className="w-8 h-8"
          strokeWidth="1"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </svg>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-16 items-center">
          {/* Left: Seamless Editorial Vector Illustration without enclosing box (5 cols) */}
          <div className="lg:col-span-5 flex justify-center lg:justify-start">
            <div className="relative w-full max-w-lg lg:max-w-none flex items-center justify-center">
              <img
                src="/images/magnific_flatdesignbusinesscommunicationconcept5268376243_lJoFq9sgv9.png"
                alt="Business team consultation and operational communication"
                className="w-full h-auto max-h-105 object-contain mix-blend-multiply transition-transform duration-500 hover:scale-105 select-none"
                loading="lazy"
              />
            </div>
          </div>

          {/* Right: Explanatory Content Block (7 cols) */}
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
              <span className="text-sm font-semibold text-verdigris tracking-wide">
                Why Choose Us
              </span>
            </div>

            {/* Headline */}
            <h2 className="text-3xl sm:text-4xl lg:text-[44px] font-extrabold text-oven-black tracking-tight leading-[1.18]">
              Smarter Business Operations. Complete Control.
            </h2>

            {/* Description Paragraph */}
            <p className="text-base sm:text-lg text-oven-black/75 leading-relaxed font-normal max-w-2xl">
              Manage your departments, inventory, sales, staff, and finances from one connected
              platform designed to simplify daily business operations.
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
