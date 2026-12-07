/**
 * @file Weekly sales trend card awaiting backend analytics API integration.
 */

import React from 'react';
import { TrendingUp } from 'lucide-react';
import { EmptyState } from '../../../../components/shared/EmptyState';

/**
 * @description Displays an explicit awaiting-API state for weekly sales analytics.
 * @returns {React.ReactElement} Sales trend card element.
 */
export function SalesTrendCard(): React.ReactElement {
  return (
    <div className="rounded-2xl bg-white border border-rule shadow-2xs p-5 sm:p-6 flex flex-col justify-between font-sans">
      <div className="flex items-center gap-2.5 pb-4 border-b border-[#E5E0D0]">
        <div className="p-2 rounded-xl bg-verdigris/10 text-verdigris border border-verdigris/20">
          <TrendingUp className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-oven-black">Weekly Sales Trend</h2>
          <p className="text-xs text-oven-black/60">
            Daily revenue & order volume analytics
          </p>
        </div>
      </div>

      <div className="py-6">
        <EmptyState
          variant="no-data"
          icon={<TrendingUp className="w-6 h-6" />}
          title="Sales Analytics Awaiting Backend API"
          description="Revenue trend charts will populate automatically once the backend sales analytics endpoint is available."
        />
      </div>
    </div>
  );
}
