/**
 * @file Conversion-focused closing call-to-action band with app launch, demo, and WhatsApp links.
 */

import React from 'react';
import { ArrowRight, Calendar, MessageCircle } from 'lucide-react';
import { Button } from './Button';
import { CONTACT_INFO, getAppUrl } from '../../utils/appUrl';

export interface FinalCtaBandProps {
  heading: string;
  description: string;
  primaryLabel?: string;
}

/**
 * @description Reusable high-contrast verdigris closing CTA band for marketing pages.
 * @param {FinalCtaBandProps} props - Band copy configuration.
 * @returns {React.ReactElement} Closing CTA section.
 */
export function FinalCtaBand({
  heading,
  description,
  primaryLabel = 'Get Started Free',
}: FinalCtaBandProps): React.ReactElement {
  return (
    <section className="bg-verdigris py-20 text-flour sm:py-24">
      <div className="mx-auto max-w-4xl space-y-6 px-4 text-center sm:px-6 lg:px-8">
        <h2 className="text-3xl leading-[1.12] font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
          {heading}
        </h2>
        <p className="mx-auto max-w-2xl text-base leading-relaxed text-flour/90 sm:text-lg">
          {description}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3.5 pt-2">
          <Button
            href={getAppUrl('/register')}
            variant="copper"
            size="lg"
            icon={<ArrowRight className="size-4" />}
          >
            {primaryLabel}
          </Button>
          <Button
            to="/contact?intent=demo"
            variant="light"
            size="lg"
            icon={<Calendar className="size-4" />}
            iconPosition="left"
          >
            Schedule a Demo
          </Button>
          <Button
            href={CONTACT_INFO.whatsappHref}
            variant="outlineLight"
            size="lg"
            icon={<MessageCircle className="text-dark-rye size-4" />}
            iconPosition="left"
          >
            WhatsApp Us
          </Button>
        </div>
      </div>
    </section>
  );
}
