import {
  BadRequestException,
  Inject,
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { and, desc, eq, lt, ne, or } from 'drizzle-orm';
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
} from '../common/pagination/index.js';
import type { Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import {
  FlutterwaveApiError,
  type FlwVerifiedTransaction,
  FlutterwaveService,
} from './flutterwave.service.js';
import { CrosspointService } from './crosspoint.service.js';
import { AuditService } from '../audit/audit.service.js';
import { IdempotencyService } from '../common/idempotency/idempotency.service.js';
import { EntitlementService } from './entitlement.service.js';
import type { ActorContext } from '../auth/actor-context.js';
import {
  ERROR_CODES,
  type CreateCheckoutDto,
  type CheckoutSessionDto,
  type CheckoutStatusDto,
  type SubscriptionPlanDto,
  type TenantSubscriptionDto,
  type SubscriptionInvoiceDto,
  type VerifySubscriptionDto,
  type CursorPage,
} from '@repo/shared';

/**
 * @description Service orchestrating subscription plans, checkout flows, zero-trust verification,
 * grace period evaluations, and lifecycle updates for multi-tenant billing.
 */
@Injectable()
export class SubscriptionsService {
  private readonly logger = new Logger(SubscriptionsService.name);

  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly flutterwave: FlutterwaveService,
    @Optional()
    private readonly audit?: AuditService,
    @Optional()
    private readonly idempotencyService?: IdempotencyService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
    @Optional()
    private readonly entitlementService?: EntitlementService,
    @Optional()
    _crosspoint?: CrosspointService,
  ) {}

  private withTenant<T>(
    tenantId: string,
    fn: (client: Database) => Promise<T>,
  ): Promise<T> {
    if (this.tenantDb) {
      return this.tenantDb.withTenantTransaction(tenantId, (tx) =>
        fn(tx as unknown as Database),
      );
    }
    return fn(this.db);
  }

  private async runTx<T>(fn: (tx: Database) => Promise<T>): Promise<T> {
    const active = this.tenantDb?.getCurrentTx();
    if (active) {
      return fn(active as unknown as Database);
    }
    return this.db.transaction((tx) => fn(tx as unknown as Database));
  }

  /**
   * @description Retrieves all active subscription plans matching optional currency filter.
   * @param currency Optional ISO-3 currency code (e.g. NGN, USD).
   * @returns Array of active subscription plan contracts.
   */
  async listPlans(currency?: string): Promise<SubscriptionPlanDto[]> {
    const conditions = [eq(schema.subscriptionPlans.active, true)];
    if (currency) {
      conditions.push(eq(schema.subscriptionPlans.currency, currency));
    }

    const rows = await this.db
      .select()
      .from(schema.subscriptionPlans)
      .where(and(...conditions))
      .orderBy(schema.subscriptionPlans.priceAmount);

    return rows.map((plan) => this.toPlanDto(plan));
  }

  private toPlanDto(
    plan: typeof schema.subscriptionPlans.$inferSelect,
  ): SubscriptionPlanDto {
    return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      tier: plan.tier,
      description: plan.description,
      priceAmount: plan.priceAmount,
      currency: plan.currency,
      interval: plan.interval,
      maxBranches: plan.maxBranches,
      maxDepartments: plan.maxDepartments,
      maxStaff: plan.maxStaff,
      enabledModules: plan.enabledModules as NonNullable<
        SubscriptionPlanDto['enabledModules']
      >,
      active: plan.active,
    };
  }

  async getCheckoutStatus(
    tenantId: string,
    txRef: string,
  ): Promise<CheckoutStatusDto> {
    return this.withTenant(tenantId, async (client) => {
      const [invoice] = await client
        .select({ status: schema.subscriptionInvoices.status })
        .from(schema.subscriptionInvoices)
        .where(
          and(
            eq(schema.subscriptionInvoices.tenantId, tenantId),
            eq(schema.subscriptionInvoices.txRef, txRef),
          ),
        )
        .limit(1);

      if (!invoice) {
        throw new HttpException(
          {
            code: ERROR_CODES.RESOURCE_NOT_FOUND,
            message: 'Checkout session not found',
          },
          HttpStatus.NOT_FOUND,
        );
      }

      return invoice;
    });
  }

  /**
   * @description Fetches current subscription details and plan allocations for a tenant.
   * @param tenantId UUID of the target tenant.
   * @returns Current tenant subscription with linked plan details or null if not yet provisioned.
   */
  async getCurrentSubscription(
    tenantId: string,
  ): Promise<TenantSubscriptionDto | null> {
    return this.withTenant(tenantId, async (client) => {
      const [sub] = await client
        .select()
        .from(schema.tenantSubscriptions)
        .where(eq(schema.tenantSubscriptions.tenantId, tenantId))
        .limit(1);

      if (!sub) {
        return null;
      }

      const [plan] = await client
        .select()
        .from(schema.subscriptionPlans)
        .where(eq(schema.subscriptionPlans.id, sub.planId))
        .limit(1);

      const [entitlements, usage] = this.entitlementService
        ? await Promise.all([
            this.entitlementService.resolve(tenantId, client),
            this.entitlementService.getUsage(tenantId, client),
          ])
        : [undefined, undefined];

      return {
        id: sub.id,
        tenantId: sub.tenantId,
        planId: sub.planId,
        status: sub.status as TenantSubscriptionDto['status'],
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        gracePeriodEnd: sub.gracePeriodEnd,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        plan: plan ? this.toPlanDto(plan) : undefined,
        ...(entitlements ? { entitlements } : {}),
        ...(usage ? { usage } : {}),
      };
    });
  }

  /**
   * @description Initiates a Flutterwave hosted checkout session for a selected subscription plan.
   * Creates a pending invoice record and generates a collision-resistant deterministic tx_ref.
   * @param actor The authenticated owner actor initiating checkout.
   * @param dto Payload with plan ID and optional billing interval.
   * @returns Checkout session details including paymentLink, txRef, and invoiceId.
   * @throws {HttpException} If plan does not exist or Flutterwave session generation fails.
   */
  async initiateCheckout(
    actor: ActorContext,
    dto: CreateCheckoutDto,
    idempotencyKey?: string,
  ): Promise<CheckoutSessionDto> {
    if (this.idempotencyService && !idempotencyKey) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Idempotency-Key header is required',
      });
    }

    const [plan] = await this.db
      .select()
      .from(schema.subscriptionPlans)
      .where(
        and(
          eq(schema.subscriptionPlans.id, dto.planId),
          eq(schema.subscriptionPlans.active, true),
        ),
      )
      .limit(1);

    if (!plan) {
      throw new HttpException(
        {
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Selected subscription plan not found or inactive',
        },
        HttpStatus.NOT_FOUND,
      );
    }

    if (
      Number(plan.priceAmount) <= 0 ||
      (dto.interval && dto.interval !== plan.interval)
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'The selected plan is unavailable for this checkout.',
      });
    }

    let claimedRecordId: string | undefined;
    let txRef: string;
    let invoice: typeof schema.subscriptionInvoices.$inferSelect;

    if (this.idempotencyService && idempotencyKey) {
      const fingerprint = this.idempotencyService.computeFingerprint({
        method: 'POST',
        path: '/api/v1/subscriptions/checkout',
        body: dto,
      });

      const tx1Result = await this.withTenant(
        actor.tenantId,
        async (client) => {
          const begin =
            await this.idempotencyService!.beginExternalIdempotentOp({
              tenantId: actor.tenantId,
              actorAuthUserId: actor.authUserId,
              idempotencyKey,
              operation: 'SUBSCRIPTION_CHECKOUT',
              fingerprint,
            });

          if (begin.kind === 'replay') {
            return {
              kind: 'replay' as const,
              body: begin.body as CheckoutSessionDto,
            };
          }

          const derivedTxRef = this.idempotencyService!.deriveTxRef(
            actor.tenantId,
            actor.authUserId,
            idempotencyKey,
            begin.generation,
          );
          const derivedInvoiceNumber = `INV-${new Date().getFullYear()}-${derivedTxRef.slice(4, 12).toUpperCase()}`;

          const [inserted] = await client
            .insert(schema.subscriptionInvoices)
            .values({
              tenantId: actor.tenantId,
              planId: plan.id,
              invoiceNumber: derivedInvoiceNumber,
              amount: plan.priceAmount,
              currency: plan.currency,
              status: 'PENDING',
              txRef: derivedTxRef,
            })
            .returning();

          return {
            kind: 'claimed' as const,
            begin,
            txRef: derivedTxRef,
            invoice: inserted!,
          };
        },
      );

      if (tx1Result.kind === 'replay') {
        return tx1Result.body;
      }

      claimedRecordId = tx1Result.begin.recordId;
      txRef = tx1Result.txRef;
      invoice = tx1Result.invoice;

      // Reclaim guard (outside DB tx): if prior row was STARTED, verify previous tx_ref before calling Flutterwave again
      if (
        tx1Result.begin.priorStatus === 'STARTED' &&
        tx1Result.begin.priorGeneration !== null
      ) {
        const prevTxRef = this.idempotencyService.deriveTxRef(
          actor.tenantId,
          actor.authUserId,
          idempotencyKey,
          tx1Result.begin.priorGeneration,
        );
        const verified =
          await this.flutterwave.verifyTransactionByReference(prevTxRef);
        if (verified && verified.status === 'successful') {
          const { id: previousInvoiceId } = await this.activatePayment(
            actor,
            prevTxRef,
            () => Promise.resolve(verified),
          );
          await this.withTenant(actor.tenantId, (client) =>
            client
              .update(schema.subscriptionInvoices)
              .set({
                status: 'FAILED',
                failureReason: 'Superseded by verified prior payment',
                updatedAt: new Date(),
              })
              .where(eq(schema.subscriptionInvoices.id, invoice.id)),
          );

          const recovered: CheckoutSessionDto = {
            paymentLink: '',
            txRef: prevTxRef,
            invoiceId: previousInvoiceId,
          };
          await this.idempotencyService.completeExternalIdempotentOp(
            actor.tenantId,
            claimedRecordId,
            200,
            recovered,
          );
          return recovered;
        }
      }
    } else {
      const timestamp = Date.now();
      const shortTenant = actor.tenantId.slice(0, 8);
      txRef = `SUB-${shortTenant}-${plan.code}-${timestamp}`;
      const invoiceNumber = `INV-${new Date().getFullYear()}-${timestamp.toString().slice(-6)}`;

      const [inserted] = await this.withTenant(actor.tenantId, (client) =>
        client
          .insert(schema.subscriptionInvoices)
          .values({
            tenantId: actor.tenantId,
            planId: plan.id,
            invoiceNumber,
            amount: plan.priceAmount,
            currency: plan.currency,
            status: 'PENDING',
            txRef,
          })
          .returning(),
      );
      invoice = inserted!;
    }

    const clientBaseUrl =
      process.env.CLIENT_BASE_URL || 'http://localhost:5173';
    const redirectUrl = `${clientBaseUrl.replace(/\/$/, '')}/business/subscriptions/callback`;

    const actorRecord = actor as unknown as Record<string, unknown>;
    let customerEmail =
      typeof actorRecord.email === 'string' ? actorRecord.email : undefined;
    let customerName =
      typeof actorRecord.name === 'string' ? actorRecord.name : undefined;
    if (!customerEmail) {
      const [u] = await this.db
        .select({ email: schema.user.email, name: schema.user.name })
        .from(schema.user)
        .where(eq(schema.user.id, actor.authUserId));
      customerEmail = u?.email || 'owner@tallybakery.local';
      customerName = u?.name || 'Bakery Owner';
    }

    try {
      const flwSession = await this.flutterwave.createPaymentSession({
        tx_ref: txRef,
        amount: plan.priceAmount,
        currency: plan.currency,
        redirect_url: redirectUrl,
        customer: {
          email: customerEmail,
          name: customerName || '',
        },
        customizations: {
          title: `Cadence — ${plan.name}`,
          description:
            plan.description ||
            `Subscription to ${plan.name} (${plan.interval})`,
        },
        meta: {
          tenantId: actor.tenantId,
          planId: plan.id,
          invoiceId: invoice.id,
        },
      });

      const result: CheckoutSessionDto = {
        paymentLink: flwSession.link,
        txRef,
        invoiceId: invoice.id,
      };

      if (this.idempotencyService && claimedRecordId) {
        await this.idempotencyService.completeExternalIdempotentOp(
          actor.tenantId,
          claimedRecordId,
          200,
          result,
        );
      }

      return result;
    } catch (error) {
      this.logger.error('Failed to create Flutterwave checkout session', error);

      if (
        error instanceof FlutterwaveApiError &&
        error.statusCode >= 400 &&
        error.statusCode < 500
      ) {
        if (this.idempotencyService && claimedRecordId) {
          await this.idempotencyService.abandonExternalIdempotentOp(
            actor.tenantId,
            claimedRecordId,
          );
        }
        await this.withTenant(actor.tenantId, (client) =>
          client
            .update(schema.subscriptionInvoices)
            .set({
              status: 'FAILED',
              failureReason: error.message,
              updatedAt: new Date(),
            })
            .where(eq(schema.subscriptionInvoices.id, invoice.id)),
        );

        throw new HttpException(
          {
            code: ERROR_CODES.VALIDATION_FAILED,
            message: error.message,
          },
          HttpStatus.BAD_REQUEST,
        );
      }

      throw new HttpException(
        {
          code: ERROR_CODES.DEPENDENCY_UNAVAILABLE,
          message: 'Unable to initiate checkout with payment gateway',
        },
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * @description Zero-trust server-side transaction verification with Flutterwave.
   * Asserts payment status, amount, and currency, then atomically activates the subscription.
   * @param actor The authenticated owner actor verifying payment.
   * @param dto Payload with transaction ID and transaction reference (txRef).
   * @returns Updated tenant subscription contract.
   * @throws {HttpException} If transaction verification fails or details mismatch.
   */
  async verifyPayment(
    actor: ActorContext,
    dto: VerifySubscriptionDto,
  ): Promise<TenantSubscriptionDto> {
    await this.activatePayment(actor, dto.txRef, () =>
      this.flutterwave.verifyTransaction(dto.transactionId),
    );
    const updated = await this.getCurrentSubscription(actor.tenantId);
    return updated!;
  }

  private async activatePayment(
    actor: ActorContext,
    txRef: string,
    verify: () => Promise<FlwVerifiedTransaction>,
  ): Promise<{ id: string }> {
    const { invoice, plan } = await this.withTenant(
      actor.tenantId,
      async (client) => {
        const [inv] = await client
          .select()
          .from(schema.subscriptionInvoices)
          .where(
            and(
              eq(schema.subscriptionInvoices.tenantId, actor.tenantId),
              eq(schema.subscriptionInvoices.txRef, txRef),
            ),
          )
          .limit(1);

        if (!inv) {
          throw new HttpException(
            {
              code: ERROR_CODES.RESOURCE_NOT_FOUND,
              message: 'Invoice matching transaction reference not found',
            },
            HttpStatus.NOT_FOUND,
          );
        }

        const [p] = await client
          .select()
          .from(schema.subscriptionPlans)
          .where(eq(schema.subscriptionPlans.id, inv.planId))
          .limit(1);

        return { invoice: inv, plan: p };
      },
    );

    if (invoice.status === 'PAID') return invoice;

    const verifiedTx = await verify();
    const isSuccessful = verifiedTx.status === 'successful';
    const amountMatches = Number(verifiedTx.amount) >= Number(invoice.amount);
    const currencyMatches = verifiedTx.currency === invoice.currency;
    const refMatches = verifiedTx.tx_ref === invoice.txRef;

    if (!isSuccessful || !amountMatches || !currencyMatches || !refMatches) {
      throw new HttpException(
        {
          code: ERROR_CODES.PAYMENT_VERIFICATION_FAILED,
          message:
            'Payment verification failed: Amount, currency, or status mismatch',
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    const now = new Date();
    const periodDays = plan?.interval === 'YEARLY' ? 365 : 30;
    const periodEnd = new Date(now.getTime() + periodDays * 86400000);

    await this.withTenant(actor.tenantId, async () => {
      await this.runTx(async (tx) => {
        // Concurrent deliveries may both verify. Only the transaction that marks the
        // invoice paid may activate the plan and write the audit event.
        const [paidInvoice] = await tx
          .update(schema.subscriptionInvoices)
          .set({
            status: 'PAID',
            flwRef: verifiedTx.flw_ref,
            flwTransactionId: String(verifiedTx.id),
            paymentMethod: verifiedTx.payment_type || 'card',
            paidAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.subscriptionInvoices.id, invoice.id),
              ne(schema.subscriptionInvoices.status, 'PAID'),
            ),
          )
          .returning({ id: schema.subscriptionInvoices.id });

        if (!paidInvoice) return;

        // 2. Upsert tenant subscription
        await tx
          .insert(schema.tenantSubscriptions)
          .values({
            tenantId: actor.tenantId,
            planId: invoice.planId,
            status: 'ACTIVE',
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: false,
            flwCustomerToken: verifiedTx.card?.token,
          })
          .onConflictDoUpdate({
            target: schema.tenantSubscriptions.tenantId,
            set: {
              planId: invoice.planId,
              status: 'ACTIVE',
              currentPeriodStart: now,
              currentPeriodEnd: periodEnd,
              cancelAtPeriodEnd: false,
              gracePeriodEnd: null,
              canceledAt: null,
              flwCustomerToken: verifiedTx.card?.token ?? null,
              updatedAt: now,
            },
          });

        // 3. Sync tenants denormalized columns
        if (plan) {
          await tx
            .update(schema.tenants)
            .set({
              subscriptionTier: plan.tier,
              subscriptionStatus: 'ACTIVE',
              status: 'ACTIVE',
              updatedAt: now,
            })
            .where(eq(schema.tenants.id, actor.tenantId));
        }

        await this.audit?.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId || 'system',
          actorMembershipId: actor.membershipId || 'system',
          action: 'TENANT_SUBSCRIPTION_ACTIVATED',
          subjectType: 'tenant_subscriptions',
          subjectId: invoice.tenantId,
          requestId: actor.requestId || 'internal',
          summary: {
            invoiceId: invoice.id,
            txRef: invoice.txRef,
            planCode: plan?.code,
            periodEnd: periodEnd.toISOString(),
          },
        });
      });
    });

    return invoice;
  }

  /**
   * @description Cancels an active subscription at the end of the current billing cycle.
   * @param actor The authenticated owner actor.
   * @param input Optional cancellation reason.
   * @returns Updated cancellation status.
   */
  async cancelSubscription(
    actor: ActorContext,
    input?: { reason?: string },
  ): Promise<{ cancelAtPeriodEnd: boolean }> {
    return this.withTenant(actor.tenantId, async (client) => {
      const [sub] = await client
        .select()
        .from(schema.tenantSubscriptions)
        .where(eq(schema.tenantSubscriptions.tenantId, actor.tenantId))
        .limit(1);

      if (!sub) {
        throw new HttpException(
          {
            code: ERROR_CODES.RESOURCE_NOT_FOUND,
            message: 'No active subscription found to cancel',
          },
          HttpStatus.NOT_FOUND,
        );
      }

      await client
        .update(schema.tenantSubscriptions)
        .set({
          cancelAtPeriodEnd: true,
          canceledAt: new Date(),
          metadata: {
            ...sub.metadata,
            cancelReason: input?.reason || 'User initiated cancellation',
          },
          updatedAt: new Date(),
        })
        .where(eq(schema.tenantSubscriptions.id, sub.id));

      await this.audit?.log({
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId || 'system',
        actorMembershipId: actor.membershipId || 'system',
        action: 'TENANT_SUBSCRIPTION_CANCELLED_PENDING',
        subjectType: 'tenant_subscriptions',
        subjectId: sub.id,
        requestId: actor.requestId || 'internal',
        summary: { reason: input?.reason },
      });

      return { cancelAtPeriodEnd: true };
    });
  }

  /**
   * @description Lists paginated invoice history for a tenant.
   * @param tenantId Target tenant UUID.
   * @param limit Max items to return (capped at 50).
   * @returns Bounded cursor page of subscription invoices.
   */
  async listInvoices(
    tenantId: string,
    limit: number = 20,
    cursor?: string,
  ): Promise<CursorPage<SubscriptionInvoiceDto>> {
    const safeLimit = Math.min(Math.max(limit, 1), 50);
    const decoded = cursor ? decodeKeysetCursor(cursor) : null;
    const cursorDate = decoded ? new Date(decoded.createdAt) : null;

    const baseCondition = eq(schema.subscriptionInvoices.tenantId, tenantId);
    const whereClause =
      decoded && cursorDate
        ? and(
            baseCondition,
            or(
              lt(schema.subscriptionInvoices.createdAt, cursorDate),
              and(
                eq(schema.subscriptionInvoices.createdAt, cursorDate),
                lt(schema.subscriptionInvoices.id, decoded.id),
              ),
            ),
          )
        : baseCondition;

    const rows = await this.withTenant(tenantId, (client) =>
      client
        .select()
        .from(schema.subscriptionInvoices)
        .where(whereClause)
        .orderBy(
          desc(schema.subscriptionInvoices.createdAt),
          desc(schema.subscriptionInvoices.id),
        )
        .limit(safeLimit + 1),
    );

    const hasMore = rows.length > safeLimit;
    const items = hasMore ? rows.slice(0, safeLimit) : rows;
    const last = items.at(-1);

    return {
      data: items.map((r) => ({
        id: r.id,
        tenantId: r.tenantId,
        invoiceNumber: r.invoiceNumber,
        amount: r.amount,
        currency: r.currency,
        status: r.status as SubscriptionInvoiceDto['status'],
        txRef: r.txRef,
        flwRef: r.flwRef,
        paymentMethod: r.paymentMethod,
        paidAt: r.paidAt,
        createdAt: r.createdAt,
      })),
      page: {
        limit: safeLimit,
        nextCursor:
          hasMore && last ? encodeKeysetCursor(last.createdAt, last.id) : null,
      },
    };
  }
}
