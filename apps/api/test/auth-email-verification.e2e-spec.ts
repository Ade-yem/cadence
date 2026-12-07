import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { getDrizzleToken } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const { mockSendEmail } = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
}));

vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function () {
    return {
      emails: {
        send: mockSendEmail,
      },
    };
  }),
}));

import { configureApp } from '../src/app.config.js';
import { AppModule } from '../src/app.module.js';
import {
  AUTH_INSTANCE,
  createBetterAuthInstance,
} from '../src/auth/auth.service.js';
import type { EnvironmentVariables } from '../src/config/environment.js';
import type { Database } from '../src/database/database.types.js';
import * as schema from '../src/database/schema/index.js';

/**
 * E2E tests exercising the real `/api/auth/*` HTTP endpoints with
 * `requireEmailVerification: true` (`NODE_ENV=development`) and `sendOnSignUp: true`.
 *
 * Verifies Better Auth's sign-up, duplicate-email anti-enumeration behavior,
 * verification email dispatch via Resend, and email verification flow.
 */
describe('Auth Email Verification & Sign-Up Flow (e2e)', () => {
  let app: INestApplication<App>;
  let db: Database;

  const testEmail = `verify-e2e-${Date.now()}@cadence.test`;
  const password = 'StrongPassword123!';

  beforeAll(async () => {
    mockSendEmail.mockResolvedValue({
      data: { id: 'mock-resend-email-id' },
      error: null,
      headers: null,
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AUTH_INSTANCE)
      .useFactory({
        inject: [getDrizzleToken(), ConfigService],
        factory: (
          database: Database,
          configService: ConfigService<EnvironmentVariables, true>,
        ) => {
          const devConfigProxy = {
            get: <K extends keyof EnvironmentVariables>(
              key: K,
              options?: { infer: true },
            ): EnvironmentVariables[K] => {
              if (key === 'NODE_ENV') {
                return 'development' as EnvironmentVariables[K];
              }
              if (key === 'RESEND_API_KEY') {
                return 're_test_mock_api_key' as EnvironmentVariables[K];
              }
              if (key === 'SENDER_EMAIL') {
                return 'noreply@cadence.test' as EnvironmentVariables[K];
              }
              return configService.get(key, options as { infer: true });
            },
          } as ConfigService<EnvironmentVariables, true>;

          return createBetterAuthInstance(database, devConfigProxy);
        },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    db = moduleFixture.get<Database>(getDrizzleToken());
  });

  beforeEach(() => {
    mockSendEmail.mockClear();
    mockSendEmail.mockResolvedValue({
      data: { id: 'mock-resend-email-id' },
      error: null,
      headers: null,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers a new user, returns token: null, persists user, and dispatches verification email', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .send({
        name: 'Verify E2E User',
        email: testEmail,
        password,
      })
      .expect(200);

    expect(res.body.token).toBeNull();
    expect(res.body.user).toMatchObject({
      name: 'Verify E2E User',
      email: testEmail.toLowerCase(),
      emailVerified: false,
    });
    expect(res.body.user.id).toEqual(expect.any(String));
    expect(res.headers['set-cookie']).toBeUndefined();

    const [persistedUser] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, testEmail.toLowerCase()));

    expect(persistedUser).toBeDefined();
    expect(persistedUser?.id).toBe(res.body.user.id);
    expect(persistedUser?.emailVerified).toBe(false);

    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    const emailPayload = mockSendEmail.mock.calls[0]?.[0] as {
      from: string;
      to: string;
      subject: string;
      html: string;
    };
    expect(emailPayload.from).toBe('noreply@cadence.test');
    expect(emailPayload.to).toBe(testEmail.toLowerCase());
    expect(emailPayload.subject).toBe('Confirm your Cadence email address');
    expect(emailPayload.html).toContain('/api/auth/verify-email?token=');
  });

  it('resends verification email and returns 409 EMAIL_NOT_VERIFIED_RESENT on duplicate sign-up for unverified user', async () => {
    const [existingUser] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, testEmail.toLowerCase()));
    expect(existingUser).toBeDefined();
    expect(existingUser?.emailVerified).toBe(false);

    const dupRes = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .send({
        name: 'Verify E2E User',
        email: testEmail,
        password,
        callbackURL: 'http://localhost:5173/',
      })
      .expect(409);

    expect(dupRes.body).toEqual({
      code: 'EMAIL_NOT_VERIFIED_RESENT',
      message:
        'Your email address is not verified. A new verification email has been sent to your address.',
    });
    expect(mockSendEmail).toHaveBeenCalledTimes(1);

    const allMatchingUsers = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, testEmail.toLowerCase()));
    expect(allMatchingUsers).toHaveLength(1);
  });

  it('blocks sign-in with 403 until email is verified', async () => {
    const signInRes = await request(app.getHttpServer())
      .post('/api/auth/sign-in/email')
      .send({
        email: testEmail,
        password,
      })
      .expect(403);

    expect(signInRes.headers['set-cookie']).toBeUndefined();
  });

  it('resends verification email via /api/auth/send-verification-email and verifies user', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/send-verification-email')
      .send({
        email: testEmail,
        callbackURL: '/',
      })
      .expect(200);

    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    const emailPayload = mockSendEmail.mock.calls[0]?.[0] as { html: string };
    const match = emailPayload.html.match(
      /\/api\/auth\/verify-email\?token=([^&"]+)/,
    );
    expect(match?.[1]).toBeTruthy();
    const token = match![1];

    const verifyRes = await request(app.getHttpServer())
      .get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .expect(200);

    expect(verifyRes.body.status).toBe(true);
    expect(verifyRes.headers['set-cookie']).toBeDefined();

    const [verifiedUser] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, testEmail.toLowerCase()));
    expect(verifiedUser?.emailVerified).toBe(true);
  });

  it('still returns 200 and registers user even if Resend email delivery fails in after-transaction hook', async () => {
    const failingEmail = `resend-fail-${Date.now()}@cadence.test`;
    mockSendEmail.mockResolvedValueOnce({
      data: null,
      error: {
        name: 'validation_error',
        message: 'You can only send testing emails to your own email address',
        statusCode: 403,
      },
      headers: null,
    });

    const res = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .send({
        name: 'Resend Failure User',
        email: failingEmail,
        password,
      })
      .expect(200);

    expect(res.body.token).toBeNull();
    expect(res.body.user.email).toBe(failingEmail.toLowerCase());
    expect(mockSendEmail).toHaveBeenCalledTimes(1);

    const [persistedUser] = await db
      .select()
      .from(schema.user)
      .where(eq(schema.user.email, failingEmail.toLowerCase()));
    expect(persistedUser).toBeDefined();
  });
});
