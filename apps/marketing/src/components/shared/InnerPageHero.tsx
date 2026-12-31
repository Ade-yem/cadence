/**
 * @file Reusable editorial photographic hero for inner pages with crisp directional gradient scrim.
 */

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from './Button';

export interface InnerPageHeroProps {
  eyebrow?: string;
  heading: string;
  description: string;
  backgroundImage: string;
  primaryCta?: {
    text: string;
    href: string;
  };
  secondaryCta?: {
    text: string;
    href: string;
  };
  className?: string;
}

/**
 * @description Renders a dark, editorial full-width hero optimized for high legibility and fast LCP.
 * @param {InnerPageHeroProps} props - Hero content and imagery configuration.
 * @returns {React.ReactElement} Responsive inner-page hero.
 */
export function InnerPageHero({
  eyebrow,
  heading,
  description,
  backgroundImage,
  primaryCta,
  secondaryCta,
  className = '',
}: InnerPageHeroProps): React.ReactElement {
  return (
    <section
      className={`relative flex min-h-[calc(100svh-4.5rem)] w-full items-center overflow-hidden border-b border-white/10 bg-dark-ground sm:min-h-[calc(100svh-5rem)] ${className}`}
    >
      <div className="absolute inset-0 z-0 size-full">
        <img
          src={backgroundImage}
          alt=""
          aria-hidden="true"
          className="object-cover object-center size-full"
          loading="eager"
          fetchPriority="high"
        />
        {/* 2. Cinematic Dark Gradient Overlays (Inspired by Reference) */}
        {/* Heavy left-to-right vignette so text remains crisp and readable */}
        <div className="absolute inset-0 bg-linear-to-r from-[#0C1716]/95 via-[#0C1716]/80 to-[#0C1716]/40" />
        {/* Top-to-bottom shading for seamless navbar and bottom border blend */}
        <div className="absolute inset-0 bg-linear-to-b from-[#0C1716]/75 via-transparent to-[#0C1716]/90" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-22 lg:px-8">
        <div className="max-w-2xl space-y-5">
          {eyebrow && (
            <p className="inline-flex items-center gap-2 text-xs font-bold tracking-widest text-dark-verdigris uppercase">
              <span className="rounded-full bg-dark-copper size-1.5" aria-hidden="true" />
              <span>{eyebrow}</span>
            </p>
          )}
          <h1 className="text-3xl leading-[1.1] font-extrabold tracking-[-0.03em] text-flour sm:text-4xl lg:text-[52px]">
            {heading}
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-dark-paper/85 sm:text-lg">
            {description}
          </p>

          {(primaryCta || secondaryCta) && (
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              {primaryCta && (
                <Button
                  to={primaryCta.href}
                  variant="copper"
                  size="lg"
                  icon={<ArrowRight className="size-4" />}
                >
                  {primaryCta.text}
                </Button>
              )}
              {secondaryCta && (
                <Button to={secondaryCta.href} variant="outlineLight" size="lg">
                  {secondaryCta.text}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
