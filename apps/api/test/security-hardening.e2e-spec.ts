import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { and, eq } from 'drizzle-orm';
import { Pool } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { configureApp } from '../src/app.config.js';
import { AppModule } from '../src/app.module.js';
import * as schema from '../src/database/schema/index.js';
import { FlutterwaveService } from '../src/subscriptions/flutterwave.service.js';

describe('Security Hardening HTTP E2E Suite (cadence_app)', () => {
  let app: INestApplication;
  let ownerPool: Pool;
  let ownerDb: ReturnType<typeof drizzle>;

  const ts = Date.now();
  let cookieA = '';
  let tenantAId = '';
  let cookieB = '';
  let tenantBId = '';
  let staffCookie = '';
  let staffUserId = '';
  let customRoleId = '';
  let customRoleCode = '';
  let starterPlanId = '';

  const mockFlwService = {
    createPaymentSession: vi.fn().mockResolvedValue({
      link: 'https://checkout.flutterwave.com/pay/sec-e2e-session',
    }),
    verifyTransaction: vi.fn().mockResolvedValue({
      id: 991122,
      tx_ref: '',
      flw_ref: 'FLW-SEC-E2E',
      amount: 15000,
      currency: 'NGN',
      status: 'successful',
      payment_type: 'card',
      card: { token: 'tok-sec-e2e' },
    }),
    verifyTransactionByReference: vi.fn().mockResolvedValue(null),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.BETTER_AUTH_SECRET =
      'development-default-secret-min-32-characters-needed-now';
    process.env.BETTER_AUTH_URL = 'http://localhost:3000';
    process.env.FLW_SECRET_KEY = 'FLWSECK_TEST-mock-sec-e2e';
    process.env.FLW_WEBHOOK_HASH = 'sec-e2e-webhook-hash';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(FlutterwaveService)
      .useValue(mockFlwService)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    ownerPool = new Pool({
      connectionString:
        process.env.DATABASE_MIGRATION_URL || process.env.DATABASE_URL,
    });
    ownerDb = drizzle({ client: ownerPool });

    const [plan] = await ownerDb
      .insert(schema.subscriptionPlans)
      .values({
        code: `SEC_STARTER_${ts}`,
        name: 'Sec E2E Starter',
        tier: 'STARTER',
        priceAmount: '15000.00',
        currency: 'NGN',
        interval: 'MONTHLY',
        maxBranches: 1,
        maxStaff: 10,
        active: true,
      })
      .returning();
    starterPlanId = plan!.id;

    const server = app.getHttpServer();

    const signupA = await request(server)
      .post('/api/auth/sign-up/email')
      .send({
        email: `sec-owner-a-${ts}@cadence.test`,
        password: 'Password123!',
        name: 'Owner A',
      });
    cookieA = signupA.headers['set-cookie']?.[0] || '';

    const onboardA = await request(server)
      .post('/api/v1/tenants')
      .set('Cookie', cookieA)
      .send({
        name: `Sec Hardening Bakery A ${ts}`,
        branchName: 'Main Branch',
      });
    expect(onboardA.status).toBe(201);
    tenantAId = onboardA.body.tenant.id as string;

    const signupB = await request(server)
      .post('/api/auth/sign-up/email')
      .send({
        email: `sec-owner-b-${ts}@cadence.test`,
        password: 'Password123!',
        name: 'Owner B',
      });
    cookieB = signupB.headers['set-cookie']?.[0] || '';

    const onboardB = await request(server)
      .post('/api/v1/tenants')
      .set('Cookie', cookieB)
      .send({
        name: `Sec Hardening Bakery B ${ts}`,
        branchName: 'Main Branch',
      });
    expect(onboardB.status).toBe(201);
    tenantBId = onboardB.body.tenant.id as string;
  });

  afterAll(async () => {
    await app.close();
    await ownerPool?.end();
  });

  it('rejects duplicate business names with 409 BUSINESS_NAME_TAKEN under cadence_app', async () => {
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Cookie', cookieB)
      .send({
        name: `sec hardening bakery a ${ts}`,
        branchName: 'Second Branch',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('BUSINESS_NAME_TAKEN');
  });

  it('rejects cross-tenant x-tenant-id with 403 and returns activeContext: null on /me', async () => {
    const server = app.getHttpServer();

    const crossTenantRes = await request(server)
      .get('/api/v1/roles')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantBId);
    expect(crossTenantRes.status).toBe(403);

    const meForeign = await request(server)
      .get('/api/v1/me')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantBId);
    expect(meForeign.status).toBe(200);
    expect(meForeign.body.activeContext).toBeNull();
  });

  it('enforces custom role ceilings, /me parity, and soft-delete permission revocation', async () => {
    const server = app.getHttpServer();

    const badBaseRes = await request(server)
      .post('/api/v1/roles')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantAId)
      .send({
        code: 'BAD_OWNER_BASE',
        baseRoleKey: 'OWNER',
        name: 'Bad Owner Base',
        permissions: ['items:read'],
      });
    expect(badBaseRes.status).toBe(403);

    const createCustomRes = await request(server)
      .post('/api/v1/roles')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantAId)
      .send({
        code: `PASTRY_LEAD_${ts}`,
        baseRoleKey: 'PRODUCTION_SUPERVISOR',
        name: 'Pastry Lead',
        permissions: ['tenant:read', 'items:read', 'production:read'],
      });
    expect(createCustomRes.status).toBe(201);
    customRoleId = createCustomRes.body.id as string;
    customRoleCode = createCustomRes.body.code as string;

    const signupStaff = await request(server)
      .post('/api/auth/sign-up/email')
      .send({
        email: `sec-staff-${ts}@cadence.test`,
        password: 'Password123!',
        name: 'Pastry Staff',
      });
    staffUserId = signupStaff.body.user.id as string;
    staffCookie = signupStaff.headers['set-cookie']?.[0] || '';

    const addStaffRes = await request(server)
      .post('/api/v1/staff')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantAId)
      .send({
        authUserId: staffUserId,
        displayName: 'Pastry Staff',
        roleKey: customRoleCode,
      });
    expect(addStaffRes.status).toBe(201);

    const meStaff = await request(server)
      .get('/api/v1/me')
      .set('Cookie', staffCookie)
      .set('x-tenant-id', tenantAId);
    expect(meStaff.status).toBe(200);
    expect(meStaff.body.activeContext.permissions.sort()).toEqual([
      'items:read',
      'tenant:read',
    ]);

    const catalogAllowed = await request(server)
      .get('/api/v1/items')
      .set('Cookie', staffCookie)
      .set('x-tenant-id', tenantAId);
    expect(catalogAllowed.status).toBe(200);

    const delRoleRes = await request(server)
      .delete(`/api/v1/roles/${customRoleId}`)
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantAId);
    expect(delRoleRes.status).toBe(200);

    const meAfterDel = await request(server)
      .get('/api/v1/me')
      .set('Cookie', staffCookie)
      .set('x-tenant-id', tenantAId);
    expect(meAfterDel.status).toBe(200);
    expect(meAfterDel.body.activeContext.permissions).toEqual([]);

    const catalogBlocked = await request(server)
      .get('/api/v1/items')
      .set('Cookie', staffCookie)
      .set('x-tenant-id', tenantAId);
    expect(catalogBlocked.status).toBe(403);
  });

  it('prevents OWNER lockout via PUT /roles/OWNER/permissions and requires Idempotency-Key on checkout', async () => {
    const server = app.getHttpServer();

    const ownerLockoutRes = await request(server)
      .put('/api/v1/roles/OWNER/permissions')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantAId)
      .send({ permissions: [] });
    expect(ownerLockoutRes.status).toBe(403);

    const missingIdempRes = await request(server)
      .post('/api/v1/subscriptions/checkout')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantAId)
      .send({
        planId: starterPlanId,
        interval: 'MONTHLY',
      });
    expect(missingIdempRes.status).toBe(400);
  });

  it('resolves tenant via webhook_resolve_tenant_by_tx_ref and updates subscription under RLS', async () => {
    const server = app.getHttpServer();

    const checkoutRes = await request(server)
      .post('/api/v1/subscriptions/checkout')
      .set('Cookie', cookieA)
      .set('x-tenant-id', tenantAId)
      .set('Idempotency-Key', `sec-webhook-${ts}`)
      .send({
        planId: starterPlanId,
        interval: 'MONTHLY',
      });
    expect(checkoutRes.status).toBe(200);
    const txRef = checkoutRes.body.txRef as string;

    const readCheckout = (cookie: string, tenantId: string) =>
      request(server)
        .get('/api/v1/subscriptions/checkout/status')
        .query({ tx_ref: txRef })
        .set('Cookie', cookie)
        .set('x-tenant-id', tenantId);

    const pending = await readCheckout(cookieA, tenantAId);
    expect(pending.status).toBe(200);
    expect(pending.body).toEqual({ status: 'PENDING' });

    const otherTenant = await readCheckout(cookieB, tenantBId);
    expect(otherTenant.status).toBe(404);

    mockFlwService.verifyTransaction.mockResolvedValue({
      id: 991122,
      tx_ref: txRef,
      flw_ref: 'FLW-SEC-E2E',
      amount: 15000,
      currency: 'NGN',
      status: 'successful',
      payment_type: 'card',
      card: { token: 'tok-sec-e2e' },
    });

    const deliverWebhook = () =>
      request(server)
        .post('/api/v1/webhooks/flutterwave')
        .set('verif-hash', 'sec-e2e-webhook-hash')
        .send({
          event: 'charge.completed',
          data: {
            id: 991122,
            tx_ref: txRef,
            status: 'successful',
          },
        });
    const deliveries = await Promise.all([deliverWebhook(), deliverWebhook()]);
    expect(deliveries.map((response) => response.status)).toEqual([200, 200]);

    const paid = await readCheckout(cookieA, tenantAId);
    expect(paid.status).toBe(200);
    expect(paid.body).toEqual({ status: 'PAID' });

    const [inv] = await ownerDb
      .select()
      .from(schema.subscriptionInvoices)
      .where(eq(schema.subscriptionInvoices.txRef, txRef));
    expect(inv?.status).toBe('PAID');

    const activations = await ownerDb
      .select({ id: schema.auditEvents.id })
      .from(schema.auditEvents)
      .where(
        and(
          eq(schema.auditEvents.tenantId, tenantAId),
          eq(schema.auditEvents.action, 'TENANT_SUBSCRIPTION_ACTIVATED'),
        ),
      );
    expect(activations).toHaveLength(1);
  });
});
