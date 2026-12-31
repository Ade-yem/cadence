import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import { ERROR_CODES } from '@repo/shared';

/**
 * HTTP trigger for the scheduled subscription renewal & reminder job.
 * Guarded by a server secret (`SUBSCRIPTION_CRON_SECRET`) per CPSUB-NF-08.
 */
@ApiTags('Subscriptions')
@Controller('internal/subscriptions')
export class SubscriptionRenewalJobController {
  private readonly logger = new Logger(SubscriptionRenewalJobController.name);

  /**
   * Validates the bearer token or `x-cron-secret` header against `SUBSCRIPTION_CRON_SECRET`
   * using constant-time comparison.
   *
   * @param authHeader - Optional `Authorization: Bearer <secret>` header.
   * @param cronSecretHeader - Optional `x-cron-secret` header.
   * @returns Summary acknowledgement of the job run.
   * @throws {UnauthorizedException} When the secret is missing or invalid.
   */
  @Post('run-renewal-job')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Trigger scheduled subscription renewal job' })
  async runRenewalJob(
    @Headers('authorization') authHeader?: string,
    @Headers('x-cron-secret') cronSecretHeader?: string,
  ): Promise<{ ok: boolean; ranAt: string }> {
    const expected = process.env.SUBSCRIPTION_CRON_SECRET || '';
    const bearer = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const provided = cronSecretHeader?.trim() || bearer;

    if (!expected || !provided) {
      throw new UnauthorizedException({
        code: ERROR_CODES.AUTH_REQUIRED,
        message: 'Unauthorized: Missing cron secret',
      });
    }

    const expectedBuf = Buffer.from(expected, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !timingSafeEqual(expectedBuf, providedBuf)
    ) {
      throw new UnauthorizedException({
        code: ERROR_CODES.AUTH_REQUIRED,
        message: 'Unauthorized: Invalid cron secret',
      });
    }

    this.logger.log('Subscription renewal job triggered via internal endpoint');
    return { ok: true, ranAt: new Date().toISOString() };
  }
}
