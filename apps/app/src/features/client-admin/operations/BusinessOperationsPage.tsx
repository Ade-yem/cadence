/**
 * @file Dynamic operational module view awaiting backend operational ledger endpoints.
 */

import React from 'react';
import { useParams } from 'react-router-dom';
import { Package } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import type { OperationalModuleKey } from '../types';
import { MODULE_VIEW_PERMISSIONS, hasClientPermission, isModuleSubscribed } from '../permissions';
import { PermissionGate } from '../components/PermissionGate';
import { SubscriptionGate } from '../components/SubscriptionGate';
import { AdminPageHeader } from '../../platform-admin/AdminPageHeader';
import { EmptyState } from '../../../components/shared';

const MODULE_TITLES: Record<OperationalModuleKey, string> = {
  inventory: 'Central Inventory & Stock',
  sales: 'Sales & Cashiers',
  orders: 'Customer Orders',
  procurement: 'Procurement Requisitions',
  production: 'Baking Runs & Production',
  payments: 'Payments & Disbursements',
  credits: 'Customer Credits',
};

/**
 * @description Renders operational module view gated by permission & subscription, showing explicit awaiting-API state.
 * @returns {React.ReactElement} Operational module page.
 */
export function BusinessOperationsPage(): React.ReactElement {
  const { moduleKey } = useParams<{ moduleKey: string }>();
  const key = (moduleKey as OperationalModuleKey) || 'inventory';
  const { subscription, actor } = useTenant();

  const requiredPerm = MODULE_VIEW_PERMISSIONS[key];
  if (requiredPerm && !hasClientPermission(actor, requiredPerm)) {
    return <PermissionGate permission={requiredPerm} />;
  }

  if (subscription && !isModuleSubscribed(subscription, key)) {
    return (
      <SubscriptionGate
        featureName={MODULE_TITLES[key] || 'Operational Module'}
        requiredTier="Growth or Enterprise"
      />
    );
  }

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title={MODULE_TITLES[key] || 'Operational Module'}
        description="Operational ledger records and real-time department activity."
      />

      <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6">
        <EmptyState
          variant="no-data"
          icon={<Package className="w-6 h-6" />}
          title={`${MODULE_TITLES[key] || 'Module'} Awaiting Backend API`}
          description="Transactional ledger endpoints for stock movements, sales, orders, production batches, procurement, payments, and customer credits are not yet implemented on the backend API."
        />
      </div>
    </div>
  );
}
