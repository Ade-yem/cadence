import { useMemo } from 'react';
import { PERMISSION_KEYS } from '@repo/shared';
import { parseItem } from '@repo/ui/api/contracts';
import { useList } from '../../staff-workspace/live/kit-hooks';
import { useTenant } from '../context/tenant-context';

export function useOperationScope() {
  const { api, businessId } = useTenant();
  const scope = useMemo(() => ({ tenantId: businessId }), [businessId]);
  return { api, scope };
}

export function useOperationNames() {
  const { actor, departments } = useTenant();
  const context = useOperationScope();
  const items = useList(
    context,
    '/api/v1/items',
    parseItem,
    Boolean(actor?.permissions.includes(PERMISSION_KEYS.ITEMS_READ))
  );
  const itemNames = new Map((items.rows ?? []).map((item) => [item.id, item.name]));
  const departmentNames = new Map(
    departments.map((department) => [department.id, department.name])
  );
  return {
    itemName: (id: string) => itemNames.get(id) ?? id,
    departmentName: (id: string) => departmentNames.get(id) ?? id,
  };
}

export function statusLabel(value: string) {
  return value.charAt(0) + value.slice(1).toLowerCase().replaceAll('_', ' ');
}

export function ledgerDate(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
