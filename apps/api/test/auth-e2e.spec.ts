import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configureApp } from '../src/app.config.js';
import { AppModule } from '../src/app.module.js';

describe('Authentication & Session Flow (e2e)', () => {
  let app: INestApplication<App>;
  const uniqueEmail = `auth-e2e-${Date.now()}@cadence.test`;
  const password = 'StrongPassword123!';
  let sessionCookie: string[] = [];
  let tenantId = '';
  let branchId = '';
  let departmentId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('TEST-AUTH-E2E-001: signs up with autoSignIn cookie and resolves /api/v1/me', async () => {
    const signUpRes = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .send({
        name: 'Auth E2E Owner',
        email: uniqueEmail,
        password,
      });

    expect([200, 201]).toContain(signUpRes.status);
    const setCookie = signUpRes.headers['set-cookie'];
    expect(setCookie).toBeDefined();
    sessionCookie = Array.isArray(setCookie) ? setCookie : [String(setCookie)];

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', sessionCookie)
      .expect(200);

    expect(meRes.body.user.email).toBe(uniqueEmail);
    expect(meRes.body.memberships).toEqual([]);
    expect(meRes.body.activeContext).toBeNull();
  });

  it('TEST-AUTH-E2E-002: rejects duplicate email registration', async () => {
    const dupRes = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .send({
        name: 'Duplicate Owner',
        email: uniqueEmail,
        password,
      });

    expect(dupRes.status).toBeGreaterThanOrEqual(400);
    expect(dupRes.status).toBeLessThan(500);
  });

  it('TEST-AUTH-E2E-003: rejects invalid credentials on sign-in without setting cookie', async () => {
    const badLogin = await request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .send({
        email: uniqueEmail,
        password: 'WrongPassword999!',
      })
      .expect(401);

    expect(badLogin.headers['set-cookie']).toBeUndefined();
  });

  it('TEST-AUTH-E2E-004: onboards tenant and enforces TenantScopeGuard on branches/departments', async () => {
    const onboardRes = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Cookie', sessionCookie)
      .send({ name: `Auth E2E Bakery ${Date.now()}` })
      .expect(201);

    tenantId = onboardRes.body.tenant.id;
    expect(tenantId).toBeTruthy();

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', sessionCookie)
      .expect(200);

    expect(meRes.body.activeContext).toMatchObject({
      tenantId,
      role: 'OWNER',
    });

    const branchesRes = await request(app.getHttpServer())
      .get('/api/v1/branches')
      .set('Cookie', sessionCookie)
      .set('x-tenant-id', tenantId)
      .expect(200);

    branchId = branchesRes.body.data[0].id;

    const deptsRes = await request(app.getHttpServer())
      .get('/api/v1/departments')
      .set('Cookie', sessionCookie)
      .set('x-tenant-id', tenantId)
      .expect(200);

    departmentId = deptsRes.body.data[0].id;

    await request(app.getHttpServer())
      .get('/api/v1/departments')
      .set('Cookie', sessionCookie)
      .set('x-tenant-id', tenantId)
      .set('x-branch-id', branchId)
      .set('x-department-id', departmentId)
      .expect(200);

    // Cross-tenant header tampering must fail with 403
    await request(app.getHttpServer())
      .get('/api/v1/departments')
      .set('Cookie', sessionCookie)
      .set('x-tenant-id', '00000000-0000-4000-8000-000000000000')
      .expect(403);
  });

  it('TEST-AUTH-E2E-005: invalidates session on sign-out and rejects subsequent /api/v1/me', async () => {
    const signOutRes = await request(app.getHttpServer())
      .post('/api/auth/sign-out')
      .set('Cookie', sessionCookie)
      .send({})
      .expect(200);

    expect(signOutRes.body).toMatchObject({ success: true });

    await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Cookie', sessionCookie)
      .expect(401);
  });
});
