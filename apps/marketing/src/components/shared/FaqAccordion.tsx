/**
 * @file Accessible expandable FAQ accordion component reused across Home and Pricing.
 */

import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface FaqItem {
  question: string;
  answer: string;
}

export interface FaqAccordionProps {
  eyebrow?: string;
  heading: string;
  description?: string;
  items: readonly FaqItem[];
}

/**
 * @description Renders a keyboard-accessible FAQ accordion with smooth visual expansion.
 * @param {FaqAccordionProps} props - Section heading and Q&A items.
 * @returns {React.ReactElement} FAQ accordion section.
 */
export function FaqAccordion({
  eyebrow = 'FAQ',
  heading,
  description,
  items,
}: FaqAccordionProps): React.ReactElement {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="border-b border-rule bg-flour py-20 sm:py-28">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <div className="mb-12 text-center" data-reveal>
          <p className="mb-3 text-xs font-bold tracking-widest text-verdigris uppercase">
            {eyebrow}
          </p>
          <h2 className="text-3xl font-extrabold tracking-tight text-oven-black sm:text-4xl">
            {heading}
          </h2>
          {description && (
            <p className="mt-3 text-base leading-relaxed text-oven-black/75">{description}</p>
          )}
        </div>

        <div className="divide-y divide-rule border-y border-rule">
          {items.map((item, idx) => {
            const isOpen = openIndex === idx;
            const panelId = `faq-panel-${idx}`;
            return (
              <div key={item.question} className="py-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-lg py-5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
                >
                  <span className="text-base font-bold text-oven-black">{item.question}</span>
                  <ChevronDown
                    className={`shrink-0 text-verdigris transition-transform duration-200 size-5 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div id={panelId} className="pr-8 pb-5 text-sm leading-relaxed text-oven-black/75">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
