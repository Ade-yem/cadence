import { Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { extractRows } from '../database/database.types.js';
import type { TenantTx } from '../database/tenant-db.service.js';

export type DocumentKind =
  | 'RCV'
  | 'EXP'
  | 'BAT'
  | 'TRF'
  | 'ORD'
  | 'CNT'
  | 'ADJ'
  | 'PO';

/** Human-readable, per-branch document numbers. */
@Injectable()
export class DocumentNumberService {
  /**
   * Claims the next number. The counter row stays locked until the transaction ends, so a
   * rolled-back record does not consume a number.
   */
  async next(
    tx: TenantTx,
    tenantId: string,
    branchId: string,
    kind: DocumentKind,
  ): Promise<string> {
    const result = await tx.execute(sql`
      INSERT INTO public.document_sequences (tenant_id, branch_id, kind, next_value)
      VALUES (${tenantId}, ${branchId}, ${kind}, 2)
      ON CONFLICT (tenant_id, branch_id, kind)
      DO UPDATE SET next_value = public.document_sequences.next_value + 1
      RETURNING next_value - 1 AS value
    `);
    const [row] = extractRows<{ value: string | number }>(result);
    return `${kind}-${String(row!.value).padStart(6, '0')}`;
  }
}
