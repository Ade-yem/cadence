import { and, desc, eq, ne } from 'drizzle-orm';
import * as schema from '../database/schema/index.js';
import type { TenantTx } from '../database/tenant-db.service.js';

/** Looks up the active (non-sealed) shift for a department inside a transaction. */
export async function liveShiftId(
  tx: TenantTx,
  tenantId: string,
  departmentId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ id: schema.shifts.id })
    .from(schema.shifts)
    .where(
      and(
        eq(schema.shifts.tenantId, tenantId),
        eq(schema.shifts.departmentId, departmentId),
        ne(schema.shifts.status, 'SEALED'),
      ),
    )
    .orderBy(desc(schema.shifts.openedAt))
    .limit(1);
  return row?.id ?? null;
}
