import { fetchAllPages } from '@repo/ui/api/paging';
import type { StaffSession } from '@repo/ui/auth/auth';
import { ApiError, type ApiClient, type ApiScope } from '@repo/ui/api/http';
import {
  parseItem,
  parseSupplier,
  parseCustomer,
  invalid,
  type CatalogItem,
  type ApiSupplier,
  type ApiCustomer,
} from '@repo/ui/api/contracts';
export interface ReferenceData {
  items: CatalogItem[] | null;
  suppliers: ApiSupplier[] | null;
  customers: ApiCustomer[] | null;
}
export function scopeFor(session: StaffSession): ApiScope {
  if (!session.tenantId || !session.branchId || !session.departmentId)
    throw new ApiError(403, 'SCOPE_FORBIDDEN', 'Select an authorized workspace first.');
  return {
    tenantId: session.tenantId,
    branchId: session.branchId,
    departmentId: session.departmentId,
  };
}
export async function loadReferenceData(
  api: ApiClient,
  session: StaffSession,
  signal?: AbortSignal
): Promise<ReferenceData> {
  const scope = scopeFor(session),
    can = (p: string) => session.permissions.includes(p);
  const verify = <T extends { tenantId: string }>(values: T[]) => {
    if (values.some((v) => v.tenantId !== session.tenantId)) throw invalid();
    return values;
  };
  const all = <T>(path: string, parse: (row: unknown) => T) =>
    fetchAllPages(api, path, scope, parse, signal);
  const [items, suppliers, customers] = await Promise.all([
    can('items:read')
      ? all('/api/v1/items', parseItem).then((v) =>
          verify(v)
            .filter((i) => i.status === 'ACTIVE')
            .filter((i) =>
              session.department === 'production' || session.department === 'procurement'
                ? i.itemType === 'RAW_MATERIAL'
                : i.itemType === 'FINISHED_GOOD'
            )
            .map((i) => ({
              ...i,
              ...(can('items:price:read') &&
              (session.department === 'reception' || session.department === 'procurement')
                ? {}
                : { sellingPrice: null, currency: null }),
            }))
        )
      : null,
    session.department === 'procurement' && can('suppliers:read')
      ? all('/api/v1/suppliers', parseSupplier).then((v) =>
          verify(v).filter((s) => s.status === 'ACTIVE')
        )
      : null,
    session.department === 'reception' && can('customers:read')
      ? all('/api/v1/customers', parseCustomer).then((v) =>
          verify(v)
            .filter((c) => c.status === 'ACTIVE')
            .map((c) => ({
              ...c,
              ...(can('customers:contact:read') ? {} : { phone: null, email: null }),
            }))
        )
      : null,
  ]);
  return { items, suppliers, customers };
}
