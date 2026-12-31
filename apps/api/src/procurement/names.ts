/** @file Looks up the names a purchase order or delivery is shown with. */
import { and, eq, inArray } from 'drizzle-orm';
import * as schema from '../database/schema/index.js';
import type { TenantTx } from '../database/tenant-db.service.js';

export async function loadNames(
  tx: TenantTx,
  tenantId: string,
  ids: { suppliers: string[]; members: string[]; items: string[] },
) {
  const { suppliers, tenantMemberships, catalogItems } = schema;
  const supplierRows = ids.suppliers.length
    ? await tx
        .select({ id: suppliers.id, name: suppliers.name })
        .from(suppliers)
        .where(
          and(
            eq(suppliers.tenantId, tenantId),
            inArray(suppliers.id, [...new Set(ids.suppliers)]),
          ),
        )
    : [];
  const memberRows = ids.members.length
    ? await tx
        .select({
          id: tenantMemberships.id,
          name: tenantMemberships.displayName,
        })
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, tenantId),
            inArray(tenantMemberships.id, [...new Set(ids.members)]),
          ),
        )
    : [];
  const itemRows = ids.items.length
    ? await tx
        .select({
          id: catalogItems.id,
          itemName: catalogItems.name,
          uom: catalogItems.uom,
        })
        .from(catalogItems)
        .where(
          and(
            eq(catalogItems.tenantId, tenantId),
            inArray(catalogItems.id, [...new Set(ids.items)]),
          ),
        )
    : [];
  return {
    supplier: (id: string) =>
      supplierRows.find((r) => r.id === id)?.name ?? 'Supplier',
    member: (id: string) =>
      memberRows.find((r) => r.id === id)?.name ?? 'Staff',
    item: (id: string) => {
      const row = itemRows.find((r) => r.id === id);
      return { itemName: row?.itemName ?? 'Item', uom: row?.uom ?? 'EACH' };
    },
  };
}
