/**
 * @file Flagship dark-ground homepage hero featuring the optimized 3D dashboard network video
 * and high-contrast conversion actions.
 */

import React from 'react';
import { ArrowRight, Calendar, ShieldCheck, WifiOff, Lock } from 'lucide-react';
import { Button } from '../shared/Button';
import { getAppUrl } from '../../utils/appUrl';

const TRUST_SIGNALS = [
  { icon: WifiOff, label: 'Offline-first PWA' },
  { icon: Lock, label: 'Role-isolated stations' },
  { icon: ShieldCheck, label: 'Append-only audit ledger' },
] as const;

/**
 * @description Renders the primary above-the-fold hero with zero layout shift and WCAG-compliant contrast.
 * @returns {React.ReactElement} Dark hero section element.
 */
export function HomeHero(): React.ReactElement {
  return (
    <section className="relative flex min-h-[calc(100svh-4.5rem)] items-center overflow-hidden border-b border-white/10 bg-dark-ground text-flour sm:min-h-[calc(100svh-5rem)]">
      {/* Optimized 3D Glassmorphic Copper/Verdigris Video Layer */}
      <div className="pointer-events-none absolute inset-0 z-0">
        <video
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          poster="/images/hero-poster.jpg"
          aria-hidden="true"
          className="object-cover object-right opacity-85 motion-reduce:hidden size-full"
        >
          <source src="/videos/hero-background.mp4" type="video/mp4" />
        </video>
        <img
          src="/images/hero-poster.jpg"
          alt=""
          aria-hidden="true"
          className="hidden object-cover object-right opacity-80 motion-reduce:block size-full"
        />
        {/* Clean dark directional scrim ensuring crisp headline readability on left & mobile */}
        <div className="absolute inset-0 bg-linear-to-r from-dark-ground via-dark-ground/90 to-dark-ground/35" />
        <div className="absolute inset-0 bg-linear-to-b from-dark-ground/60 via-transparent to-dark-ground" />
      </div>

      {/* Subtle architectural grid overlay */}
      <div className="bg-dark-grid pointer-events-none absolute inset-0 z-0 opacity-50" aria-hidden="true" />

      <div className="relative z-10 mx-auto w-full max-w-7xl px-4 pt-16 pb-20 sm:px-6 sm:pt-24 sm:pb-28 lg:px-8 lg:pt-28 lg:pb-32">
        <div className="space-y-7">
          {/* Eyebrow */}
          <div className="inline-flex items-center gap-2 rounded-full border border-dark-verdigris/30 bg-white/5 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-dark-verdigris">
            <span className="rounded-full bg-dark-copper size-1.5" aria-hidden="true" />
            <span>Shift-Based Operations &amp; Reconciliation</span>
          </div>

          {/* Static, rock-steady display headline (no jumping typewriter) */}
          <h1 className="flex flex-col text-4xl leading-[1.08] font-extrabold tracking-[-0.03em] text-flour sm:text-5xl lg:text-[60px]">
            Every Shift Balanced.{' '}
            <span className="text-dark-copper">Zero Blind Spots.</span>
          </h1>

          {/* Clear value proposition */}
          <p className="max-w-xl text-base leading-relaxed text-dark-paper/85 sm:text-lg">
            Connect raw materials, production runs, customer orders, dispatch, and cash drawer
            handovers on one offline-first ledger so every unit and every payment reconciles to
            the exact shift and person responsible.
          </p>

          {/* Primary + Secondary CTAs */}
          <div className="flex flex-col gap-3.5 pt-1 sm:flex-row sm:items-center">
            <Button
              href={getAppUrl('/register')}
              variant="copper"
              size="lg"
              icon={<ArrowRight className="size-4" />}
            >
              Get Started Free
            </Button>
            <Button
              to="/contact?intent=demo"
              variant="outlineLight"
              size="lg"
              icon={<Calendar className="size-4" />}
              iconPosition="left"
            >
              Schedule a Demo
            </Button>
          </div>

          {/* Micro Trust Signals */}
          <div className="flex flex-wrap gap-x-6 gap-y-3 border-t border-white/10 pt-6">
            {TRUST_SIGNALS.map(({ icon: Icon, label }) => (
              <div key={label} className="inline-flex items-center gap-2 text-xs font-medium text-dark-paper/80">
                <Icon className="shrink-0 text-dark-verdigris size-4" aria-hidden="true" />
                <span>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
