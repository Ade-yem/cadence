/**
 * @file Interactive coded React UI preview demonstrating Cadence's zero-trust role boundaries.
 */

import React, { useState } from 'react';
import { Eye, EyeOff, ShieldCheck, CheckCircle2, Lock } from 'lucide-react';

interface RoleView {
  id: string;
  label: string;
  scope: string;
  summary: string;
  visible: readonly { label: string; value: string; status: string }[];
  blocked: readonly string[];
}

const ROLE_VIEWS: readonly RoleView[] = [
  {
    id: 'owner',
    label: 'Owner',
    scope: 'Global · All Branches',
    summary: 'Full oversight across branches, revenue, variance alerts, roles, and audit logs.',
    visible: [
      { label: 'Daily Revenue (3 Branches)', value: '$4,820.00', status: 'Synced 12s ago' },
      { label: 'Active Shift Variances', value: '0 Open', status: 'Balanced' },
      { label: 'Raw Material Valuation', value: '$12,410.50', status: 'Verified' },
      { label: 'Pending Audit Signatures', value: '1 Handover', status: 'Evening Shift' },
    ],
    blocked: ['Immutable finalized records cannot be edited or deleted only compensated.'],
  },
  {
    id: 'manager',
    label: 'Shift Manager',
    scope: 'Branch Operations',
    summary: 'Logs procurement, manages schedules, resolves anomalies, and co-signs shift seals.',
    visible: [
      { label: 'Procurement Intakes Today', value: '14 Bags / 3 SKUs', status: 'Logged' },
      { label: 'Expenses Recorded', value: '$68.00 Fuel', status: 'Receipt Attached' },
      { label: 'Staff Clocked In', value: '9 of 9 Active', status: 'Morning Shift' },
      { label: 'Handover Approval Queue', value: 'Ready to Seal', status: 'Δ 0 Verified' },
    ],
    blocked: ['Deleting historical shifts', 'Altering finalized ledger entries', 'Tenant billing'],
  },
  {
    id: 'cashier',
    label: 'Cashier',
    scope: 'Reception / POS Only',
    summary: 'Enters orders, accepts split tenders, tracks credit, and pushes paid orders to dispatch.',
    visible: [
      { label: 'Cash Drawer Expected', value: '$1,240.00', status: 'Open Shift' },
      { label: 'Bank Transfer Logged', value: '$680.00', status: 'Ref Verified' },
      { label: 'Customer Credit Issued', value: '$145.00', status: '2 Accounts' },
      { label: 'Orders Pending Push', value: '3 Paid Orders', status: 'Push to Dispatch' },
    ],
    blocked: ['Production sheets & yield logs', 'Raw material stock levels', 'Dispatch fulfillment controls'],
  },
  {
    id: 'production',
    label: 'Production',
    scope: 'Bakehouse / Floor Only',
    summary: 'Records raw material drawdowns, finished batch outputs, and scrap without seeing money.',
    visible: [
      { label: 'Flour Drawn Down', value: '12 × 50kg Bags', status: 'Batch #104' },
      { label: 'Finished Output Logged', value: '580 Loaves', status: '500g & 1kg SKUs' },
      { label: 'Scrap / Waste Recorded', value: '6 Units (1.0%)', status: 'Reason Tagged' },
      { label: 'Transfer to Dispatch', value: 'Queued', status: 'Awaiting Count' },
    ],
    blocked: ['Sales figures & revenue totals', 'Cash drawer balances', 'Customer credit & pricing'],
  },
  {
    id: 'dispatch',
    label: 'Dispatch',
    scope: 'Packaging & Fulfillment',
    summary: 'Accepts physical batches, fulfills pushed orders, and performs blind closing counts.',
    visible: [
      { label: 'Incoming Batch #104', value: '580 Units', status: 'Verify & Accept' },
      { label: 'Live Order Queue', value: '7 Orders Ready', status: 'Pushed by Reception' },
      { label: 'Units Dispatched Today', value: '492 Units', status: 'Decremented' },
      { label: 'Expected Shelf Balance', value: '88 Units', status: 'Physical Check' },
    ],
    blocked: ['Monetary values & product prices', 'Cash drawer tallies', 'Vendor procurement costs'],
  },
] as const;

/**
 * @description Interactive role explorer showcasing server-enforced information boundaries.
 * @returns {React.ReactElement} Role boundary preview section.
 */
export function RoleBoundaryExplorer(): React.ReactElement {
  const [activeId, setActiveId] = useState<string>('production');
  const activeRole = ROLE_VIEWS.find((r) => r.id === activeId) ?? ROLE_VIEWS[0];

  return (
    <section className="border-b border-rule bg-flour py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mx-auto mb-12 max-w-3xl text-center" data-reveal>
          <p className="mb-3 inline-flex items-center gap-2 text-xs font-bold tracking-widest text-verdigris uppercase">
            <ShieldCheck className="text-copper size-4" aria-hidden="true" />
            <span>Zero-Trust Role Boundaries</span>
          </p>
          <h2 className="text-3xl leading-[1.12] font-extrabold tracking-tight text-oven-black sm:text-4xl lg:text-5xl">
            Every Team Sees Exactly What They Need, Nothing More
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-oven-black/75 sm:text-lg">
            Click a role below to preview how Cadence enforces strict departmental visibility on both screen and server.
          </p>
        </div>

        {/* Role Selector Tabs */}
        <div
          role="tablist"
          aria-label="Explore Cadence roles"
          className="mb-8 flex flex-wrap justify-center gap-2"
        >
          {ROLE_VIEWS.map((role) => {
            const isSelected = role.id === activeId;
            return (
              <button
                key={role.id}
                role="tab"
                type="button"
                aria-selected={isSelected}
                onClick={() => setActiveId(role.id)}
                className={`cursor-pointer rounded-full px-5 py-2.5 text-sm font-semibold transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris ${
                  isSelected
                    ? 'bg-oven-black text-flour shadow-sm'
                    : 'border border-rule bg-ledger text-oven-black/80 hover:border-verdigris/50'
                }`}
              >
                {role.label}
              </button>
            );
          })}
        </div>

        {/* Mock Product Window */}
        <div
          role="tabpanel"
          className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-oven-black bg-dark-ground text-dark-paper shadow-2xl"
        >
          {/* Window chrome */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-oven-black px-5 py-4 sm:px-7">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="rounded-full bg-white/20 size-2.5" />
                <span className="rounded-full bg-white/20 size-2.5" />
                <span className="rounded-full bg-white/20 size-2.5" />
              </div>
              <span className="font-mono text-xs text-dark-paper/75">
                cadence / workspace / {activeRole.id}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-dark-verdigris/30 bg-dark-verdigris/15 px-3 py-1 text-[11px] font-semibold text-dark-verdigris">
              <Lock className="size-3" aria-hidden="true" />
              {activeRole.scope}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-6 p-6 sm:gap-8 sm:p-8 lg:grid-cols-12">
            {/* Visible Data Panel */}
            <div className="space-y-5 lg:col-span-8">
              <div>
                <div className="mb-1.5 flex items-center gap-2 text-xs font-bold tracking-wider text-dark-rye uppercase">
                  <Eye className="size-4" aria-hidden="true" />
                  <span>Visible to {activeRole.label}</span>
                </div>
                <p className="text-sm text-dark-paper/80">{activeRole.summary}</p>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {activeRole.visible.map((card) => (
                  <div
                    key={card.label}
                    className="rounded-2xl border border-white/10 bg-dark-surface p-4"
                  >
                    <p className="text-xs text-dark-paper/65">{card.label}</p>
                    <p className="mt-1.5 font-mono text-xl font-bold text-flour tabular-nums">
                      {card.value}
                    </p>
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-dark-verdigris">
                      <CheckCircle2 className="size-3" aria-hidden="true" />
                      {card.status}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Blocked / Masked Panel */}
            <div className="flex flex-col justify-between rounded-2xl border border-dark-red/25 bg-oven-black/80 p-5 lg:col-span-4">
              <div>
                <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-dark-red uppercase">
                  <EyeOff className="size-4" aria-hidden="true" />
                  <span>Server-Blocked</span>
                </div>
                <ul className="space-y-2.5">
                  {activeRole.blocked.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-xs leading-relaxed text-dark-paper/75"
                    >
                      <span className="mt-1.5 shrink-0 rounded-full bg-dark-red size-1.5" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="mt-6 border-t border-white/10 pt-4 font-mono text-[11px] text-dark-paper/55">
                403 enforced on API &amp; field level
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
