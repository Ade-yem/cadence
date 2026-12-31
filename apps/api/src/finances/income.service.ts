/**
 * @file Money in that is neither an order nor a repayment. Rows are never changed: a mistake gets a
 * second row with the opposite amount.
 */
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ERROR_CODES, type CashReceiptDto } from '@repo/shared';
import { and, eq } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import { tenantCurrency } from '../common/currency.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import type { TenantTx } from '../database/tenant-db.service.js';
import { DocumentNumberService } from '../ledger/document-number.service.js';
import { LedgerMutationService } from '../ledger/ledger-mutation.service.js';
import { LocationService } from '../ledger/location.service.js';
import { fromScaled, parseAmount, toScaled } from '../ledger/money.js';
import { liveShiftId } from '../shifts/live-shift.js';
import type { CreateIncomeDto } from './finances.dto.js';

type Row = typeof schema.cashReceipts.$inferSelect;

const toDto = (row: Row): CashReceiptDto => ({
  id: row.id,
  number: row.number,
  branchId: row.branchId,
  departmentId: row.departmentId,
  category: row.category as CashReceiptDto['category'],
  method: row.method as CashReceiptDto['method'],
  amount: row.amount,
  currency: row.currency,
  reason: row.reason,
  payer: row.payer,
  reversesReceiptId: row.reversesReceiptId,
  createdByMembershipId: row.createdByMembershipId,
  createdAt: row.createdAt.toISOString(),
});

@Injectable()
export class IncomeService {
  constructor(
    private readonly mutations: LedgerMutationService,
    private readonly locations: LocationService,
    private readonly numbers: DocumentNumberService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  create(
    actor: ActorContext,
    dto: CreateIncomeDto,
    idempotencyKey: string | undefined,
  ): Promise<CashReceiptDto> {
    const value = parseAmount(dto.amount);
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'income:create',
        path: '/finances/income',
        body: dto,
      },
      async (tx) => {
        const location = await this.locations.assert(
          tx,
          actor,
          dto.departmentId,
          null,
        );
        return this.insert(tx, actor, 'income:create', {
          branchId: location.branchId,
          departmentId: location.departmentId,
          category: dto.category,
          method: dto.method,
          amount: fromScaled(value),
          currency: await tenantCurrency(
            tx as unknown as Database,
            actor.tenantId,
          ),
          reason: dto.reason,
          payer: dto.payer || null,
          reversesReceiptId: null,
        });
      },
    );
  }

  reverse(
    actor: ActorContext,
    id: string,
    reason: string,
    idempotencyKey: string | undefined,
  ): Promise<CashReceiptDto> {
    return this.mutations.run(
      actor,
      {
        idempotencyKey,
        operation: 'income:reverse',
        path: `/finances/income/${id}/reverse`,
        body: { reason },
      },
      async (tx) => {
        const table = schema.cashReceipts;
        // Rows can't be updated, so the lock is on the department both requests go through.
        const [original] = await tx
          .select()
          .from(table)
          .where(and(eq(table.tenantId, actor.tenantId), eq(table.id, id)));
        if (!original)
          throw new NotFoundException({
            code: ERROR_CODES.RESOURCE_NOT_FOUND,
            message: 'Record not found.',
          });
        this.locations.assertInScope(
          actor,
          original.departmentId,
          original.branchId,
        );
        await tx
          .select({ id: schema.departments.id })
          .from(schema.departments)
          .where(
            and(
              eq(schema.departments.tenantId, actor.tenantId),
              eq(schema.departments.id, original.departmentId),
            ),
          )
          .for('no key update');
        const [reversed] = await tx
          .select({ id: table.id })
          .from(table)
          .where(
            and(
              eq(table.tenantId, actor.tenantId),
              eq(table.reversesReceiptId, id),
            ),
          );
        if (reversed || original.reversesReceiptId)
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'This record has already been reversed.',
          });
        return this.insert(tx, actor, 'income:reverse', {
          branchId: original.branchId,
          departmentId: original.departmentId,
          category: original.category,
          method: original.method,
          amount: fromScaled(-toScaled(original.amount)),
          currency: original.currency,
          reason,
          payer: original.payer,
          reversesReceiptId: original.id,
        });
      },
    );
  }

  private async insert(
    tx: TenantTx,
    actor: ActorContext,
    action: string,
    values: Pick<
      Row,
      | 'branchId'
      | 'departmentId'
      | 'category'
      | 'method'
      | 'amount'
      | 'currency'
      | 'reason'
      | 'payer'
      | 'reversesReceiptId'
    >,
  ): Promise<CashReceiptDto> {
    const [row] = await tx
      .insert(schema.cashReceipts)
      .values({
        ...values,
        tenantId: actor.tenantId,
        number: await this.numbers.next(
          tx,
          actor.tenantId,
          values.branchId,
          'INC',
        ),
        shiftId: await liveShiftId(tx, actor.tenantId, values.departmentId),
        createdByMembershipId: actor.membershipId,
      })
      .returning();
    await this.audit.log({
      tenantId: actor.tenantId,
      actorAuthUserId: actor.authUserId,
      actorMembershipId: actor.membershipId,
      action,
      subjectType: 'cash_receipt',
      subjectId: row!.id,
      requestId: actor.requestId,
      summary: { number: row!.number },
    });
    return toDto(row!);
  }
}
