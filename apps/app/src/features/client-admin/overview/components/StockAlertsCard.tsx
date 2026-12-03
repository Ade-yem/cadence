/**
 * @file Inventory stock alerts card awaiting backend inventory ledger API integration.
 */

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { EmptyState } from '../../../../components/shared/EmptyState';

/**
 * @description Displays an explicit awaiting-API state for low-stock threshold alerts.
 * @returns {React.ReactElement} Stock alerts card element.
 */
export function StockAlertsCard(): React.ReactElement {
  return (
    <div className="rounded-2xl bg-white border border-rule shadow-2xs p-5 sm:p-6 flex flex-col justify-between font-sans h-full">
      <div className="flex items-center gap-2.5 pb-4 border-b border-[#E5E0D0]">
        <div className="p-2 rounded-xl bg-copper/10 text-copper border border-copper/20">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-base font-bold text-oven-black">Stock Alerts</h2>
          <p className="text-xs text-oven-black/60">
            Low-stock and reorder threshold notifications
          </p>
        </div>
      </div>

      <div className="py-6">
        <EmptyState
          variant="no-data"
          icon={<AlertTriangle className="w-6 h-6" />}
          title="Stock Alerts Awaiting Backend API"
          description="Inventory threshold alerts will appear here once the backend stock-level ledger endpoint is available."
        />
      </div>
    </div>
  );
}
