/**
 * @file Dedicated Features page rendering all anchored core modules and the role permission matrix.
 */

import React from 'react';
import {
  Boxes,
  ChefHat,
  CreditCard,
  UserCheck,
  Layers,
  BarChart3,
  Scale,
  Check,
  X,
  type LucideIcon,
} from 'lucide-react';
import { InnerPageHero } from '../components/shared/InnerPageHero';
import { FinalCtaBand } from '../components/shared/FinalCtaBand';
import { CORE_FEATURES } from '../data/features';
import { getAppUrl } from '../utils/appUrl';

const ICON_MAP: Record<string, LucideIcon> = {
  Boxes,
  ChefHat,
  CreditCard,
  UserCheck,
  Layers,
  BarChart3,
  Scale,
};

const MATRIX_ROWS = [
  { capability: 'Revenue & Cash Totals', owner: true, manager: true, cashier: true, production: false, dispatch: false },
  { capability: 'Raw Material Balances & Costs', owner: true, manager: true, cashier: false, production: true, dispatch: false },
  { capability: 'Production Batch Logging', owner: true, manager: true, cashier: false, production: true, dispatch: false },
  { capability: 'POS Orders & Split Tenders', owner: true, manager: true, cashier: true, production: false, dispatch: false },
  { capability: 'Order Fulfillment & Dispatch', owner: true, manager: true, cashier: false, production: false, dispatch: true },
  { capability: 'Dual-Signoff Shift Handover', owner: true, manager: true, cashier: true, production: true, dispatch: true },
  { capability: 'Delete Finalized History', owner: false, manager: false, cashier: false, production: false, dispatch: false },
] as const;

/**
 * @description Renders the full anchored Features catalog and server-enforced permission matrix.
 * @returns {React.ReactElement} Features page view.
 */
export function Features(): React.ReactElement {
  return (
    <div className="bg-flour font-sans text-oven-black">
      <InnerPageHero
        heading="Everything Your Business Needs to Operate Better."
        description="Explore the tools that help you manage inventory, procurement, sales, production, staff, finances, and business performance."
        backgroundImage="/images/8576717.jpg"
        primaryCta={{
          text: 'Get Started Free',
          href: import.meta.env.VITE_PUBLIC_APP_URL || '',
        }}
        secondaryCta={{
          text: 'View Pricing',
          href: '/pricing',
        }}
      />

      {/* 2. Platform Overview Continuous Marquee */}
      <HomePlatformOverview />

      {/* 4. Working Process */}
      <HomeWorkingProcess />

      {/* 5. Call To Action */}
      <section className="py-20 sm:py-24 bg-verdigris text-flour">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-6">
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight">
            Take Control of Your Business Operations Today
          </h2>
          <p className="text-base sm:text-lg text-flour/90 max-w-xl mx-auto leading-relaxed">
            Start organizing your inventory, operational runs, sales, and shift handovers with one
            unified platform.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <Button
              to={import.meta.env.VITE_PUBLIC_APP_URL || ''}
              variant="copper"
              size="lg"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              {module.title}
            </a>
          ))}
        </div>
      </nav>

      {/* Anchored Module Deep-Dives */}
      <section className="border-b border-rule py-16 sm:py-24">
        <div className="mx-auto max-w-7xl space-y-12 px-4 sm:px-6 lg:px-8">
          {CORE_FEATURES.map((module, idx) => {
            const Icon = ICON_MAP[module.iconName] ?? Boxes;
            const isAlt = idx % 2 === 1;
            return (
              <article
                key={module.id}
                id={module.id}
                className={`grid scroll-mt-36 grid-cols-1 items-start gap-8 rounded-3xl border border-rule p-7 sm:p-10 lg:grid-cols-12 lg:gap-12 ${
                  isAlt ? 'bg-ledger/65' : 'bg-flour'
                }`}
              >
                <div className="space-y-4 lg:col-span-5">
                  <div className="inline-flex items-center gap-3">
                    <span className="flex items-center justify-center rounded-2xl border border-verdigris/20 bg-verdigris/10 text-verdigris size-11">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-xs font-bold tracking-wider text-copper uppercase">
                      0{idx + 1} · Module
                    </span>
                  </div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-oven-black sm:text-3xl">
                    {module.title}
                  </h2>
                  <p className="text-sm font-semibold text-verdigris">{module.shortDescription}</p>
                  <p className="text-sm leading-relaxed text-oven-black/75 sm:text-base">
                    {module.description}
                  </p>
                  {module.operationalRole && (
                    <p className="inline-flex items-center rounded-full border border-rule bg-flour px-3 py-1 text-xs font-semibold text-oven-black/80">
                      Primary role: {module.operationalRole}
                    </p>
                  )}
                </div>

                <div className="rounded-2xl border border-rule bg-flour/90 p-6 sm:p-7 lg:col-span-7">
                  <p className="mb-4 text-xs font-bold tracking-wider text-oven-black/60 uppercase">
                    Key Capabilities
                  </p>
                  <ul className="space-y-3">
                    {module.items.map((item) => (
                      <li key={item} className="flex items-start gap-3 text-sm text-oven-black/90">
                        <span className="mt-0.5 flex shrink-0 items-center justify-center rounded-full bg-verdigris/15 text-verdigris size-5">
                          <Check className="size-3 stroke-3" aria-hidden="true" />
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Role Permission Matrix */}
      <section className="border-b border-white/10 bg-dark-ground py-20 text-dark-paper sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-2xl" data-reveal>
            <p className="mb-2 text-xs font-bold tracking-widest text-dark-verdigris uppercase">
              Access Boundaries
            </p>
            <h2 className="text-3xl font-extrabold tracking-tight text-flour sm:text-4xl">
              Default Role Permission Matrix
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-dark-paper/80 sm:text-base">
              Every role is customizable per branch. The only rule that never bends: finalized
              audit history can never be silently edited or deleted.
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-oven-black text-xs tracking-wider text-dark-verdigris uppercase">
                <tr>
                  <th className="px-5 py-4 font-bold">Capability</th>
                  <th className="text-center font-bold p-4">Owner</th>
                  <th className="text-center font-bold p-4">Manager</th>
                  <th className="text-center font-bold p-4">Cashier</th>
                  <th className="text-center font-bold p-4">Production</th>
                  <th className="text-center font-bold p-4">Dispatch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10 bg-dark-surface/60">
                {MATRIX_ROWS.map((row) => (
                  <tr key={row.capability}>
                    <td className="px-5 py-3.5 font-medium text-flour">{row.capability}</td>
                    {(['owner', 'manager', 'cashier', 'production', 'dispatch'] as const).map(
                      (roleKey) => (
                        <td key={roleKey} className="px-4 py-3.5 text-center">
                          {row[roleKey] ? (
                            <span
                              className="inline-flex items-center justify-center rounded-full bg-dark-rye/20 text-dark-rye size-6"
                              aria-label="Allowed"
                            >
                              <Check className="stroke-[2.5] size-3.5" />
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center justify-center rounded-full bg-white/5 text-dark-paper/40 size-6"
                              aria-label="Restricted"
                            >
                              <X className="size-3.5" />
                            </span>
                          )}
                        </td>
                      )
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <FinalCtaBand
        heading="See These Controls on Your Own Floor"
        description="Launch a workspace in minutes or book a live walkthrough tailored to your departments."
      />
    </div>
  );
}
