import { lazy, Suspense } from 'react';
import { useParams } from 'react-router';
import { useTenant } from '../context/tenant-context';
import type { OperationalModuleKey } from '../types';
import { MODULE_VIEW_PERMISSIONS, hasClientPermission } from '../permissions';
import { PermissionGate } from '../components/PermissionGate';
import { SubscriptionGate } from '../components/SubscriptionGate';
import { AdminPageHeader } from '../components/AdminPageHeader';
const MODULE_VIEWS = {
  inventory: lazy(() => import('./views/InventoryView')),
  procurement: lazy(() => import('./views/ProcurementView')),
  production: lazy(() => import('./views/ProductionView')),
  orders: lazy(() => import('./views/OrdersView')),
  sales: lazy(() => import('./views/SalesView')),
  payments: lazy(() => import('./views/PaymentsView')),
  credits: lazy(() => import('./views/CreditsView')),
} satisfies Record<OperationalModuleKey, React.LazyExoticComponent<React.FC>>;

const MODULE_TITLES: Record<OperationalModuleKey, string> = {
  inventory: 'Central Inventory & Stock',
  sales: 'Sales & Cashiers',
  orders: 'Customer Orders',
  procurement: 'Procurement Requisitions',
  production: 'Baking Runs & Production',
  payments: 'Payments & Disbursements',
  credits: 'Customer Credits',
};

export function BusinessOperationsPage(): React.ReactElement {
  const { moduleKey } = useParams<{ moduleKey: string }>();
  const key = (moduleKey as OperationalModuleKey) || 'inventory';
  const { actor, businessId, enabledModules } = useTenant();

  const requiredPerm = MODULE_VIEW_PERMISSIONS[key];
  if (requiredPerm && !hasClientPermission(actor, requiredPerm)) {
    return <PermissionGate permission={requiredPerm} />;
  }

  if (!enabledModules.includes(key)) {
    return (
      <SubscriptionGate
        featureName={MODULE_TITLES[key] || 'Operational Module'}
        requiredTier="Growth or Enterprise"
      />
    );
  }

  const ModuleView = MODULE_VIEWS[key];
  return (
    <div className="space-y-gutter-lg">
      <AdminPageHeader
        title={MODULE_TITLES[key] || 'Operational Module'}
        description="Operational ledger records and real-time department activity."
      />

      <Suspense fallback={<p role="status">Loading module…</p>}>
        <ModuleView key={JSON.stringify([businessId, actor?.id, actor?.permissions])} />
      </Suspense>
    </div>
  );
}
