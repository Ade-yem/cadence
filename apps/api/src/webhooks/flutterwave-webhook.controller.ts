import {
  Controller,
  Post,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { and, eq, sql } from 'drizzle-orm';
import { extractRows, type Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import { FlutterwaveSignatureGuard } from './flutterwave-signature.guard.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';

/**
 * @description Controller responsible for receiving and processing asynchronous Flutterwave webhooks.
 * Authenticates events and acknowledges them after any subscription update has committed.
 */
@ApiTags('Webhooks')
@Controller('webhooks')
export class FlutterwaveWebhookController {
  private readonly logger = new Logger(FlutterwaveWebhookController.name);

  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly subscriptionsService: SubscriptionsService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  /**
   * @description Ingests Flutterwave webhook events (e.g. charge.completed, subscription.cancelled).
   * Stores the raw event in payment_webhook_events and allows failed deliveries to be retried.
   * @param payload Raw JSON event payload from Flutterwave.
   * @returns Acknowledgment after processing.
   */
  @Post('flutterwave')
  @UseGuards(FlutterwaveSignatureGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Ingest Flutterwave payment and subscription webhooks',
  })
  async handleWebhook(
    @Body() payload: Record<string, unknown>,
  ): Promise<{ status: string; duplicate?: boolean }> {
    const data = payload['data'] as Record<string, unknown> | undefined;
    const eventType =
      (payload['event'] as string) ||
      (payload['event.type'] as string) ||
      'unknown';
    const txRef = (data?.tx_ref as string) || undefined;
    const rawId = data?.id ?? payload['id'] ?? txRef ?? 'unknown';
    const eventId =
      typeof rawId === 'string' || typeof rawId === 'number'
        ? String(rawId)
        : 'unknown';

    // 1. Check for duplicate event
    const [existing] = await this.db
      .select()
      .from(schema.paymentWebhookEvents)
      .where(
        and(
          eq(schema.paymentWebhookEvents.eventId, eventId),
          eq(schema.paymentWebhookEvents.eventType, eventType),
          eq(schema.paymentWebhookEvents.status, 'PROCESSED'),
        ),
      )
      .limit(1);

    if (existing) {
      this.logger.log(`Ignoring duplicate webhook event ${eventId}`);
      return { status: 'acknowledged', duplicate: true };
    }

    // 2. Persist raw event record
    const [recordedEvent] = await this.db
      .insert(schema.paymentWebhookEvents)
      .values({
        provider: 'FLUTTERWAVE',
        eventId,
        eventType,
        txRef,
        status: 'RECEIVED',
        payload,
      })
      .returning();

    // Wait for the transaction to commit before acknowledging. A failed provider
    // request can then be retried by Flutterwave, including on serverless hosts.
    await this.processEvent(recordedEvent.id, eventId, eventType, payload);

    return { status: 'acknowledged' };
  }

  /**
   * @description Updates invoices and subscription records for verified webhook events.
   * @param recordId Webhook event record primary key.
   * @param eventId Provider event ID.
   * @param eventType Event type string.
   * @param payload Full webhook body.
   */
  private async processEvent(
    recordId: string,
    eventId: string,
    eventType: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    try {
      const data = payload['data'] as Record<string, unknown> | undefined;
      const txRef = data?.tx_ref;
      const providerId = data?.id;
      const transactionId =
        typeof providerId === 'number' || typeof providerId === 'string'
          ? String(providerId)
          : '';
      const successfulCharge =
        eventType === 'charge.completed' &&
        data?.status === 'successful' &&
        typeof txRef === 'string' &&
        /^[A-Za-z0-9_-]{1,100}$/.test(txRef) &&
        /^\d{1,30}$/.test(transactionId);

      if (successfulCharge) {
        let resolvedTenantId: string | undefined;
        if (this.tenantDb) {
          const tenantRes = await this.db.execute(
            sql`SELECT public.webhook_resolve_tenant_by_tx_ref(${txRef}) AS tenant_id`,
          );
          resolvedTenantId =
            extractRows<{ tenant_id: string | null }>(tenantRes)[0]
              ?.tenant_id ?? undefined;
        }

        const lookupInvoice = async (client: Database) => {
          const [invoice] = await client
            .select({
              tenantId: schema.subscriptionInvoices.tenantId,
              status: schema.subscriptionInvoices.status,
            })
            .from(schema.subscriptionInvoices)
            .where(eq(schema.subscriptionInvoices.txRef, txRef))
            .limit(1);
          return invoice;
        };

        const invoice =
          this.tenantDb && resolvedTenantId
            ? await this.tenantDb.withTenantTransaction(
                resolvedTenantId,
                (tx) => lookupInvoice(tx as unknown as Database),
              )
            : !this.tenantDb
              ? await lookupInvoice(this.db)
              : undefined;

        // Call verifyPayment OUTSIDE any tenant transaction so Flutterwave HTTP stays off pooled connections
        if (invoice && invoice.status !== 'PAID') {
          await this.subscriptionsService.verifyPayment(
            {
              requestId: 'webhook-' + eventId,
              authUserId: 'system-webhook',
              membershipId: '00000000-0000-0000-0000-000000000000',
              tenantId: invoice.tenantId,
              role: 'OWNER',
              roleCode: 'OWNER',
              baseRoleKey: 'OWNER',
              roleName: 'Owner',
              branchIds: [],
              departmentIds: [],
              permissions: new Set(['subscription:manage']),
            },
            {
              transactionId,
              txRef,
            },
          );
        }
      }

      await this.db
        .update(schema.paymentWebhookEvents)
        .set({
          status: successfulCharge ? 'PROCESSED' : 'IGNORED',
          processedAt: new Date(),
        })
        .where(eq(schema.paymentWebhookEvents.id, recordId));
    } catch (error) {
      this.logger.error(`Failed to process webhook record ${recordId}`, error);
      await this.db
        .update(schema.paymentWebhookEvents)
        .set({
          status: 'FAILED',
          errorMessage:
            error instanceof Error ? error.message : 'Unknown processing error',
        })
        .where(eq(schema.paymentWebhookEvents.id, recordId));
      throw new ServiceUnavailableException(
        'Unable to process payment notification',
      );
    }
  }
}
