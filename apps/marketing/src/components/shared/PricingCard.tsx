/**
 * @file Subscription pricing card supporting monthly and annual billing cycles.
 */

import React from 'react';
import { Check, ArrowRight } from 'lucide-react';
import { Button } from './Button';
import { formatCurrency } from '../../utils/format';
import { getAppUrl } from '../../utils/appUrl';
import type { PricingPlan } from '../../types';

export interface PricingCardProps {
  plan: PricingPlan;
  isAnnual: boolean;
  className?: string;
}

/**
 * @description Renders a subscription tier card with valid app registration link and crisp limits.
 * @param {PricingCardProps} props - Plan data and billing cycle state.
 * @returns {React.ReactElement} Pricing card element.
 */
export function PricingCard({
  plan,
  isAnnual,
  className = '',
}: PricingCardProps): React.ReactElement {
  const currentPrice = isAnnual ? plan.annualMonthlyPrice : plan.monthlyPrice;
  const isPopular = Boolean(plan.isPopular);
  const registerHref =
    plan.id === 'business' ? '/contact?intent=enterprise' : getAppUrl(`/register?plan=${plan.id}`);

  return (
    <div
      className={`relative flex flex-col justify-between rounded-3xl p-7 transition-all duration-200 sm:p-8 ${
        isPopular
          ? 'border-2 border-dark-verdigris bg-dark-ground text-dark-paper shadow-xl lg:-translate-y-2'
          : 'border border-rule bg-flour text-oven-black shadow-xs hover:border-verdigris/50'
      } ${className}`}
    >
      {isPopular && (
        <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-dark-verdigris px-4 py-1 text-xs font-bold tracking-wide whitespace-nowrap text-dark-ground shadow-sm">
          Most Popular
        </span>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className={`text-2xl font-extrabold tracking-tight ${isPopular ? 'text-flour' : 'text-oven-black'}`}>
            {plan.name}
          </h3>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
              isPopular
                ? 'border border-white/15 bg-white/10 text-dark-paper'
                : 'border border-rule bg-ledger text-oven-black/80'
            }`}
          >
            {plan.departmentLimit}
          </span>
        </div>

        <p
          className={`mb-6 min-h-[40px] text-xs leading-relaxed sm:text-sm ${
            isPopular ? 'text-dark-paper/75' : 'text-oven-black/70'
          }`}
        >
          {plan.tagline}
        </p>

        <div
          className={`mb-6 rounded-2xl border p-5 ${
            isPopular ? 'border-white/10 bg-dark-surface' : 'border-rule bg-ledger/70'
          }`}
        >
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-mono text-4xl font-extrabold tracking-tight tabular-nums ${
                isPopular ? 'text-dark-copper' : 'text-copper'
              }`}
            >
              {formatCurrency(currentPrice)}
            </span>
            <span className={`text-xs font-semibold ${isPopular ? 'text-dark-paper/65' : 'text-oven-black/60'}`}>
              / month
            </span>
          </div>
          <p className={`mt-1.5 text-[11px] ${isPopular ? 'text-dark-paper/65' : 'text-oven-black/60'}`}>
            {isAnnual ? 'Billed annually · Save 20%' : 'Billed monthly · Cancel anytime'}
          </p>
        </div>

        <div className="mb-8 space-y-3">
          <span
            className={`block text-[11px] font-bold tracking-wider uppercase ${
              isPopular ? 'text-dark-verdigris' : 'text-oven-black/60'
            }`}
          >
            Included Capabilities
          </span>
          <ul className="space-y-2.5">
            {plan.features.map((feature) => (
              <li
                key={feature}
                className={`flex items-start gap-2.5 text-xs sm:text-[13px] ${
                  isPopular ? 'text-dark-paper/90' : 'text-oven-black/85'
                }`}
              >
                <span
                  className={`mt-0.5 flex shrink-0 items-center justify-center rounded-full size-4 ${
                    isPopular
                      ? 'bg-dark-rye/20 text-dark-rye'
                      : 'bg-verdigris/15 text-verdigris'
                  }`}
                >
                  <Check className="size-2.5 stroke-3" aria-hidden="true" />
                </span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <Button
        to={registerHref}
        variant={isPopular ? 'copper' : 'primary'}
        fullWidth
        size="md"
        icon={<ArrowRight className="size-4" />}
      >
        {plan.ctaText}
      </Button>
    </div>
  );
}
