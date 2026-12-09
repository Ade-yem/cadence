import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { ERROR_CODES } from '@repo/shared';
import { and, eq, sql } from 'drizzle-orm';
import { extractRows } from '../../database/database.types.js';
import {
  TenantDbService,
  type TenantTx,
} from '../../database/tenant-db.service.js';
import * as schema from '../../database/schema/index.js';

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9_.:-]{1,255}$/;
const MAX_RESPONSE_BYTES = 64 * 1024;

export interface FingerprintInput {
  method: string;
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface IdempotentTxParams {
  tenantId: string;
  actorAuthUserId: string;
  idempotencyKey: string;
  operation: string;
  fingerprint: string;
}

export interface IdempotentResult<T> {
  status: number;
  body: T;
  replayed: boolean;
}

export type ModeBBeginResult =
  | { kind: 'replay'; status: number; body: unknown }
  | {
      kind: 'claimed';
      recordId: string;
      generation: number;
      priorStatus: string | null;
      priorGeneration: number | null;
    };

/**
 * Recursively sorts object keys so JSON serialization is deterministic regardless of property order.
 */
function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSort);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] !== undefined) {
        sorted[key] = canonicalSort(record[key]);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Actor-scoped, transactional idempotency service supporting:
 * - Mode A (`runInIdempotentTx`): single-transaction DB mutations with claim-scoped `lock_timeout`.
 * - Mode B (`beginExternalIdempotentOp` / `completeExternalIdempotentOp` / `abandonExternalIdempotentOp`):
 *   60s lease + generation-scoped `tx_ref` for external payment gateway calls.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly tenantDb: TenantDbService) {}

  /**
   * Validates an `Idempotency-Key` header against `^[A-Za-z0-9_.:-]{1,255}$`.
   *
   * @param key - Client-supplied `Idempotency-Key` header value.
   * @returns The validated key.
   * @throws {BadRequestException} With `VALIDATION_FAILED` if missing or malformed.
   */
  validateKey(key: string | undefined): string {
    if (!key || !IDEMPOTENCY_KEY_REGEX.test(key)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message:
          'Idempotency-Key must be 1-255 characters matching ^[A-Za-z0-9_.:-]{1,255}$',
      });
    }
    return key;
  }

  /**
   * Computes a deterministic SHA-256 request fingerprint over method, path, query, and body.
   *
   * @param input - HTTP request components.
   * @returns 64-character hex SHA-256 digest.
   */
  computeFingerprint(input: FingerprintInput): string {
    const canonical = JSON.stringify({
      method: input.method.toUpperCase(),
      path: input.path,
      query: canonicalSort(input.query ?? {}),
      body: canonicalSort(input.body ?? null),
    });
    return createHash('sha256').update(canonical).digest('hex');
  }

  /**
   * Derives a deterministic, generation-scoped `tx_ref` for Mode B checkout operations.
   *
   * @param tenantId - Tenant UUID.
   * @param actorAuthUserId - Authenticated actor user ID.
   * @param idempotencyKey - Validated idempotency key.
   * @param generation - Claim generation counter.
   * @returns Deterministic `SUB-<24-hex>` transaction reference.
   */
  deriveTxRef(
    tenantId: string,
    actorAuthUserId: string,
    idempotencyKey: string,
    generation: number,
  ): string {
    const digest = createHash('sha256')
      .update(`${tenantId}:${actorAuthUserId}:${idempotencyKey}:${generation}`)
      .digest('hex')
      .slice(0, 24);
    return `SUB-${digest}`;
  }

  private capResponseBody(body: unknown): unknown | null {
    if (body === undefined || body === null) {
      return null;
    }
    const serialized = JSON.stringify(body);
    if (Buffer.byteLength(serialized, 'utf8') > MAX_RESPONSE_BYTES) {
      return null;
    }
    return body;
  }

  private async claimRow(
    tx: TenantTx,
    params: IdempotentTxParams,
    leaseInterval: string,
  ): Promise<Record<string, unknown> | null> {
    await tx.execute(sql`SET LOCAL lock_timeout = '3000ms'`);
    try {
      const claimRes = await tx.execute(sql`
        INSERT INTO public.idempotency_records (
          tenant_id,
          actor_auth_user_id,
          idempotency_key,
          operation,
          request_fingerprint,
          status,
          expires_at
        )
        VALUES (
          ${params.tenantId},
          ${params.actorAuthUserId},
          ${params.idempotencyKey},
          ${params.operation},
          ${params.fingerprint},
          'STARTED',
          now() + ${leaseInterval}::interval
        )
        ON CONFLICT (tenant_id, actor_auth_user_id, idempotency_key)
        DO UPDATE SET
          operation = EXCLUDED.operation,
          request_fingerprint = EXCLUDED.request_fingerprint,
          status = 'STARTED',
          response_body = NULL,
          response_status = NULL,
          expires_at = EXCLUDED.expires_at,
          generation = public.idempotency_records.generation + 1,
          created_at = now()
        WHERE public.idempotency_records.expires_at <= now()
        RETURNING *
      `);
      await tx.execute(sql`RESET lock_timeout`);
      const rows = extractRows<Record<string, unknown>>(claimRes);
      return rows[0] ?? null;
    } catch (error) {
      const pgCode =
        (error as { code?: string; cause?: { code?: string } })?.code ??
        (error as { cause?: { code?: string } })?.cause?.code;
      if (pgCode === '55P03') {
        throw new ConflictException({
          code: ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
          message: 'An identical request is currently in progress',
        });
      }
      throw error;
    }
  }

  /**
   * Mode A: Executes a DB-only mutating operation inside a tenant-scoped transaction,
   * claiming or replaying the actor-scoped idempotency record atomically.
   *
   * @param params - Idempotency key, actor, operation, and request fingerprint.
   * @param fn - Domain callback receiving the active `TenantTx`.
   * @returns Status, body, and `replayed` flag.
   * @throws {BadRequestException} If `idempotencyKey` is invalid.
   * @throws {ConflictException} On fingerprint mismatch, concurrent in-progress claim, or oversized uncached replay.
   */
  async runInIdempotentTx<T>(
    params: IdempotentTxParams,
    fn: (tx: TenantTx) => Promise<{ status: number; body: T }>,
  ): Promise<IdempotentResult<T>> {
    this.validateKey(params.idempotencyKey);

    return this.tenantDb.withTenantTransaction(params.tenantId, async (tx) => {
      const claimed = await this.claimRow(tx, params, '24 hours');

      if (!claimed) {
        const [existing] = await tx
          .select()
          .from(schema.idempotencyRecords)
          .where(
            and(
              eq(schema.idempotencyRecords.tenantId, params.tenantId),
              eq(
                schema.idempotencyRecords.actorAuthUserId,
                params.actorAuthUserId,
              ),
              eq(
                schema.idempotencyRecords.idempotencyKey,
                params.idempotencyKey,
              ),
            ),
          )
          .limit(1);

        if (!existing) {
          throw new ConflictException({
            code: ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
            message: 'Idempotency record is currently locked',
          });
        }

        if (existing.requestFingerprint !== params.fingerprint) {
          throw new ConflictException({
            code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
            message:
              'Idempotency-Key reused with a different request payload or parameters',
          });
        }

        if (existing.status !== 'COMPLETED') {
          throw new ConflictException({
            code: ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
            message: 'An identical request is currently in progress',
          });
        }

        if (existing.responseBody === null) {
          throw new ConflictException({
            code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
            message: 'Response too large to replay',
          });
        }

        return {
          status: Number(existing.responseStatus ?? 200),
          body: existing.responseBody as T,
          replayed: true,
        };
      }

      const result = await fn(tx);
      const storedBody = this.capResponseBody(result.body);

      await tx
        .update(schema.idempotencyRecords)
        .set({
          status: 'COMPLETED',
          responseStatus: String(result.status),
          responseBody: storedBody,
        })
        .where(eq(schema.idempotencyRecords.id, String(claimed.id)));

      return {
        status: result.status,
        body: result.body,
        replayed: false,
      };
    });
  }

  /**
   * Mode B (Tx 1): Reads prior row state `FOR UPDATE`, then claims a 60s lease
   * or returns a cached `COMPLETED` replay.
   */
  async beginExternalIdempotentOp(
    params: IdempotentTxParams,
    leaseSeconds = 60,
  ): Promise<ModeBBeginResult> {
    this.validateKey(params.idempotencyKey);

    return this.tenantDb.withTenantTransaction(params.tenantId, async (tx) => {
      const priorRes = await tx.execute(sql`
        SELECT id, status, generation, request_fingerprint, response_body, response_status, expires_at
        FROM public.idempotency_records
        WHERE tenant_id = ${params.tenantId}
          AND actor_auth_user_id = ${params.actorAuthUserId}
          AND idempotency_key = ${params.idempotencyKey}
        FOR UPDATE
      `);

      const prior = extractRows<{
        id: string;
        status: string;
        generation: number;
        request_fingerprint: string;
        response_body: unknown;
        response_status: string | null;
        expires_at: Date | string;
      }>(priorRes)[0];

      if (prior) {
        const isUnexpired =
          new Date(prior.expires_at).getTime() > Date.now();

        if (isUnexpired) {
          if (prior.request_fingerprint !== params.fingerprint) {
            throw new ConflictException({
              code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
              message:
                'Idempotency-Key reused with a different request payload or parameters',
            });
          }

          if (prior.status === 'COMPLETED') {
            if (prior.response_body === null) {
              throw new ConflictException({
                code: ERROR_CODES.IDEMPOTENCY_CONFLICT,
                message: 'Response too large to replay',
              });
            }
            return {
              kind: 'replay',
              status: Number(prior.response_status ?? 200),
              body: prior.response_body,
            };
          }

          if (prior.status === 'STARTED') {
            throw new ConflictException({
              code: ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
              message: 'Checkout operation is already in progress',
            });
          }
        }
      }

      const claimed = await this.claimRow(
        tx,
        params,
        `${leaseSeconds} seconds`,
      );
      if (!claimed) {
        throw new ConflictException({
          code: ERROR_CODES.IDEMPOTENCY_IN_PROGRESS,
          message: 'Checkout operation is already in progress',
        });
      }

      return {
        kind: 'claimed',
        recordId: String(claimed.id),
        generation: Number(claimed.generation),
        priorStatus: prior?.status ?? null,
        priorGeneration: prior ? Number(prior.generation) : null,
      };
    });
  }

  /**
   * Mode B (Tx 2 success): Marks the idempotency record `COMPLETED` with a 24h TTL.
   */
  async completeExternalIdempotentOp(
    tenantId: string,
    recordId: string,
    responseStatus: number,
    responseBody: unknown,
  ): Promise<void> {
    const storedBody = this.capResponseBody(responseBody);
    await this.tenantDb.withTenantTransaction(tenantId, async (tx) => {
      await tx.execute(sql`
        UPDATE public.idempotency_records
        SET status = 'COMPLETED',
            response_status = ${String(responseStatus)},
            response_body = ${storedBody === null ? null : JSON.stringify(storedBody)}::jsonb,
            expires_at = now() + interval '24 hours'
        WHERE id = ${recordId}
      `);
    });
  }

  /**
   * Mode B (Tx 2 deterministic 4xx): Deletes the `STARTED` idempotency row so the client can retry.
   */
  async abandonExternalIdempotentOp(
    tenantId: string,
    recordId: string,
  ): Promise<void> {
    await this.tenantDb.withTenantTransaction(tenantId, async (tx) => {
      await tx
        .delete(schema.idempotencyRecords)
        .where(
          and(
            eq(schema.idempotencyRecords.id, recordId),
            eq(schema.idempotencyRecords.tenantId, tenantId),
            eq(schema.idempotencyRecords.status, 'STARTED'),
          ),
        );
    });
  }
}
