/**
 * @file Feature Card component with Finview-inspired rounded cards and circular indicators.
 */

import React from 'react';
import {
  PackageCheck,
  Flame,
  ReceiptText,
  Users,
  Boxes,
  ChefHat,
  CreditCard,
  UserCheck,
  Layers,
  BarChart3,
  Scale,
  Check,
  ArrowUpRight,
  type LucideIcon,
} from 'lucide-react';

const ICON_MAP: Record<string, LucideIcon> = {
  PackageCheck,
  Flame,
  ReceiptText,
  Users,
  Boxes,
  ChefHat,
  CreditCard,
  UserCheck,
  Layers,
  BarChart3,
  Scale,
};

export interface FeatureCardProps {
  id?: string;
  title: string;
  description: string;
  shortDescription?: string;
  iconName: string;
  items?: string[];
  operationalRole?: string;
  className?: string;
}

/**
 * @description Card representing a specific Cadence module with Finview card aesthetics.
 * @param {FeatureCardProps} props - Module data.
 * @returns {React.ReactElement} Feature card element.
 */
export function FeatureCard({
  title,
  description,
  shortDescription,
  iconName,
  items,
  operationalRole,
  className = '',
}: FeatureCardProps): React.ReactElement {
  const IconComponent = ICON_MAP[iconName] || Boxes;

  return (
    <div
      className={`group flex flex-col justify-between rounded-3xl border border-rule bg-ledger/70 p-6 shadow-2xs transition-all duration-200 hover:border-verdigris/60 hover:bg-ledger sm:p-7 ${className}`}
    >
      <div>
        {/* Top: Icon in circle and optional operational badge */}
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center justify-center rounded-full border border-verdigris/20 bg-verdigris/10 text-verdigris transition-transform group-hover:scale-105 size-12">
            <IconComponent className="text-verdigris size-6" aria-hidden="true" />
          </div>
          {operationalRole && (
            <span className="rounded-full border border-verdigris/25 bg-flour px-3 py-1 text-[11px] font-semibold text-verdigris">
              {operationalRole}
            </span>
          )}
        </div>

        <h3 className="mb-2 text-xl font-bold tracking-tight text-oven-black">
          {title}
        </h3>

        {shortDescription && (
          <p className="mb-2 text-xs font-semibold tracking-wider text-[#A9501A]">
            {shortDescription}
          </p>
        )}

        <p className="mb-5 text-xs leading-relaxed text-oven-black/80">
          {description}
        </p>

        {items && items.length > 0 && (
          <div className="border-t border-rule/60 pt-4">
            <ul className="flex flex-col gap-2">
              {items.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs text-oven-black/90">
                  <span className="mt-0.5 flex shrink-0 items-center justify-center rounded-full bg-verdigris/15 text-verdigris size-4">
                    <Check className="size-2.5 stroke-3" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Bottom circular link button */}
      <div className="mt-5 flex items-center justify-between border-t border-rule/40 pt-3">
        <span className="text-[11px] font-semibold text-verdigris group-hover:underline">
          Explore Module
        </span>
        <div className="flex items-center justify-center rounded-full border border-rule bg-flour text-verdigris transition-colors group-hover:bg-verdigris group-hover:text-flour size-8">
          <ArrowUpRight className="size-4" />
        </div>
      </div>
    </div>
  );
}
