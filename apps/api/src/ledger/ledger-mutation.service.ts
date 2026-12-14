import { BadRequestException, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@repo/shared';
import type { ActorContext } from '../auth/actor-context.js';
import { IdempotencyService } from '../common/idempotency/idempotency.service.js';
import type { TenantTx } from '../database/tenant-db.service.js';

export interface MutationRequest {
  /** `Idempotency-Key` header value. */
  idempotencyKey: string | undefined;
  operation: string;
  /** Route path including identifiers, so one key cannot be replayed against another record. */
  path: string;
  body?: unknown;
}

/**
 * Runs every ledger-writing request exactly once: in one tenant transaction, replaying the
 * stored response when the same key is sent again.
 */
@Injectable()
export class LedgerMutationService {
  constructor(private readonly idempotency: IdempotencyService) {}

  async run<T>(
    actor: ActorContext,
    request: MutationRequest,
    fn: (tx: TenantTx) => Promise<T>,
  ): Promise<T> {
    if (!request.idempotencyKey)
      throw new BadRequestException({
        code: ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
        message: 'An Idempotency-Key header is required for this action.',
      });
    const result = await this.idempotency.runInIdempotentTx(
      {
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        idempotencyKey: request.idempotencyKey,
        operation: request.operation,
        fingerprint: this.idempotency.computeFingerprint({
          method: 'POST',
          path: request.path,
          body: request.body,
        }),
      },
      async (tx) => ({ status: 201, body: await fn(tx) }),
    );
    return result.body;
  }
}
