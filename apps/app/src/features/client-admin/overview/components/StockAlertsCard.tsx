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
    <div className="flex h-full flex-col justify-between rounded-2xl border border-rule bg-white p-5 font-sans shadow-2xs sm:p-6">
      <div className="flex items-center gap-2.5 border-b border-[#E5E0D0] pb-4">
        <div className="rounded-xl border border-copper/20 bg-copper/10 p-2 text-copper">
          <AlertTriangle className="size-5" />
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
          icon={<AlertTriangle className="size-6" />}
          title="Stock Alerts Awaiting Backend API"
          description="Inventory threshold alerts will appear here once the backend stock-level ledger endpoint is available."
        />
      </div>
    </div>
  );
}
