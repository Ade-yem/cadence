import { eq } from 'drizzle-orm';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';

/** The product's home currency (naira). */
export const DEFAULT_CURRENCY = 'NGN';

/** @description The currency a tenant's records default to. */
export async function tenantCurrency(
  client: Database,
  tenantId: string,
): Promise<string> {
  const [tenant] = await client
    .select({ currency: schema.tenants.defaultCurrency })
    .from(schema.tenants)
    .where(eq(schema.tenants.id, tenantId));
  return tenant?.currency ?? DEFAULT_CURRENCY;
}
