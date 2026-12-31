import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Post,
  UseGuards,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ERROR_CODES } from '@repo/shared';
import { eq } from 'drizzle-orm';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { CrosspointSignatureGuard } from './crosspoint-signature.guard.js';

interface CrosspointWebhookPayload {
  id?: string;
  event?: string;
  type?: string;
  data?: {
    reference?: string;
    id?: string;
    status?: string;
    metadata?: {
      reference?: string;
      [key: string]: unknown;
    };
  };
  reference?: string;
}

/**
 * Receives Crosspoint webhook events, verifies Standard Webhooks / Crosspoint HMAC
 * signatures via `CrosspointSignatureGuard`, stores the raw event for durable retry,
 * and responds within 2 seconds without holding a transaction open during external API calls.
 */
@ApiTags('Webhooks')
@Controller('webhooks/crosspoint')
export class CrosspointWebhookController {
  private readonly logger = new Logger(CrosspointWebhookController.name);

  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
  ) {}

  @Post()
  @UseGuards(CrosspointSignatureGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Receive Crosspoint payment webhook events' })
  async handleWebhook(
    @Body() payload: CrosspointWebhookPayload,
    @Headers('webhook-id') webhookIdHeader?: string,
  ): Promise<{ received: boolean; eventId: string | null }> {
    if (!payload || typeof payload !== 'object') {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Invalid webhook payload',
      });
    }

    const eventType = String(payload.type ?? payload.event ?? 'unknown');
    const eventId = webhookIdHeader
      ? String(webhookIdHeader)
      : payload.id
        ? String(payload.id)
        : null;
    const txRef =
      payload.data?.metadata?.reference ??
      payload.data?.reference ??
      payload.reference ??
      null;

    if (eventId) {
      const [existing] = await this.db
        .select({ id: schema.paymentWebhookEvents.id })
        .from(schema.paymentWebhookEvents)
        .where(eq(schema.paymentWebhookEvents.eventId, eventId))
        .limit(1);
      if (existing) {
        return { received: true, eventId };
      }
    }

    await this.db.insert(schema.paymentWebhookEvents).values({
      provider: 'CROSSPOINT',
      eventId,
      eventType,
      txRef: txRef ? String(txRef) : null,
      status: 'RECEIVED',
      payload,
    });

    this.logger.log(
      `Stored Crosspoint webhook event type=${eventType} ref=${txRef ?? 'none'}`,
    );
    return { received: true, eventId };
  }
}
