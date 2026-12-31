import { lazy, Suspense } from 'react';
import { useParams } from 'react-router';
import { useTenant } from '../context/tenant-context';
import type { OperationalModuleKey } from '../types';
import { MODULE_VIEW_PERMISSIONS, hasClientPermission } from '../permissions';
import { PermissionGate } from '../components/PermissionGate';
import { SubscriptionGate } from '../components/SubscriptionGate';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { EmptyState } from '../../../components/shared';
const MODULE_VIEWS = {
  inventory: lazy(() => import('./views/InventoryView')),
  procurement: lazy(() => import('./views/ProcurementView')),
  production: lazy(() => import('./views/ProductionView')),
  orders: lazy(() => import('./views/OrdersView')),
  payments: lazy(() => import('./views/ExpensesView')),
  credits: lazy(() => import('./views/CreditsView')),
} satisfies Partial<Record<OperationalModuleKey, React.LazyExoticComponent<React.FC>>>;

const MODULE_TITLES: Record<OperationalModuleKey, string> = {
  inventory: 'Inventory',
  sales: 'Sales',
  orders: 'Orders',
  procurement: 'Procurement Requisitions',
  production: 'Production',
  payments: 'Expenses',
  credits: 'Customer Credits',
};

export function BusinessOperationsPage(): React.ReactElement {
  const { moduleKey } = useParams<{ moduleKey: string }>();
  const key = (
    moduleKey === 'expenses' ? 'payments' : moduleKey || 'inventory'
  ) as OperationalModuleKey;
  const { actor, businessId, enabledModules } = useTenant();

  const ModuleView = MODULE_VIEWS[key as keyof typeof MODULE_VIEWS];
  if (!ModuleView) return <EmptyState variant="custom" title="Page not found" />;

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
