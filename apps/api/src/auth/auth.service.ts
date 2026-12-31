import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { username } from 'better-auth/plugins';
import { eq } from 'drizzle-orm';
import { Resend } from 'resend';
import { deliverWithResend } from '../common/mail/mail.service.js';
import type { Database } from '../database/database.types.js';
import type { EnvironmentVariables } from '../config/environment.js';
import * as schema from '../database/schema/index.js';

export const AUTH_INSTANCE = Symbol('AUTH_INSTANCE');

const authLogger = new Logger('BetterAuth');

/**
 * Sends a transactional authentication email via Resend when configured.
 *
 * @param resend - Optional Resend client instance.
 * @param from - Verified sender email address.
 * @param to - Recipient email address.
 * @param subject - Email subject line.
 * @param html - HTML email body.
 * @returns Promise that resolves once the email is dispatched or skipped in test mode.
 */
export async function sendAuthEmail(
  resend: Resend | null,
  from: string | undefined,
  to: string,
  subject: string,
  html: string,
): Promise<void> {
  const status = await deliverWithResend(
    resend,
    from,
    { to, subject, html },
    authLogger,
  );
  if (status === 'FAILED') {
    throw new Error(`Email delivery failed for "${subject}"`);
  }
}

/**
 * Creates the Better Auth instance configured with Drizzle ORM and Resend email delivery.
 *
 * @param db - Drizzle PostgreSQL database instance.
 * @param configService - NestJS typed configuration service.
 * @returns Configured Better Auth instance.
 */
export function createBetterAuthInstance(
  db: Database,
  configService: ConfigService<EnvironmentVariables, true>,
) {
  const secret = configService.get('BETTER_AUTH_SECRET', { infer: true });
  const baseURL = configService.get('BETTER_AUTH_URL', { infer: true });
  const trustedOrigins = configService.get('TRUSTED_ORIGINS', { infer: true });
  const nodeEnv = configService.get('NODE_ENV', { infer: true });
  const resendApiKey = configService.get('RESEND_API_KEY', { infer: true });
  const senderEmail = configService.get('SENDER_EMAIL', { infer: true });

  const resend = resendApiKey ? new Resend(resendApiKey) : null;
  const requireEmailVerification = nodeEnv !== 'test';

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      requireEmailVerification,
      autoSignIn: !requireEmailVerification,
      async sendResetPassword({ user, url }) {
        await sendAuthEmail(
          resend,
          senderEmail,
          user.email,
          'Reset your Cadence password',
          `<p>Hello ${user.name || 'there'},</p><p>Click the link below to reset your Cadence password:</p><p><a href="${url}">Reset password</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
        );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      async sendVerificationEmail({ user, url }) {
        await sendAuthEmail(
          resend,
          senderEmail,
          user.email,
          'Confirm your Cadence email address',
          `<p>Welcome to Cadence, ${user.name || 'there'}!</p><p>Please confirm your email address by clicking the link below:</p><p><a href="${url}">Confirm email address</a></p>`,
        );
      },
    },
    databaseHooks: {
      session: {
        create: {
          after: async (session) => {
            await db
              .update(schema.user)
              .set({ lastSignInAt: new Date() })
              .where(eq(schema.user.id, session.userId));
          },
        },
      },
    },
    plugins: [
      // Lets users sign in with a username as well as an email. Usernames are
      // 3-30 chars of letters, digits, `_` and `.` (never `@`, so the two
      // identifier kinds cannot collide) and are normalised to lowercase.
      username({ displayUsername: false }),
    ],
    baseURL,
    basePath: '/api/auth',
    secret,
    trustedOrigins,
  });
}

export type AuthType = ReturnType<typeof createBetterAuthInstance>;

export interface DuplicateSignUpResult {
  status: number;
  code: string;
  message: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(AUTH_INSTANCE) public readonly auth: AuthType,
    @Inject(getDrizzleToken()) private readonly db: Database,
  ) {}

  /**
   * Handles duplicate email sign-up attempts before Better Auth's anti-enumeration
   * handler runs. Resends verification email for unverified users and rejects
   * already-verified users with an explicit conflict/validation error.
   *
   * @param email - Raw email submitted in the sign-up request.
   * @param callbackURL - Optional frontend redirect URL after email verification.
   * @returns Error response descriptor if the email already exists, or `null` to proceed with sign-up.
   */
  async handleDuplicateSignUp(
    email: string,
    callbackURL?: string,
  ): Promise<DuplicateSignUpResult | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const [existingUser] = await this.db
      .select({
        id: schema.user.id,
        email: schema.user.email,
        emailVerified: schema.user.emailVerified,
      })
      .from(schema.user)
      .where(eq(schema.user.email, normalizedEmail))
      .limit(1);

    if (!existingUser) {
      return null;
    }

    if (existingUser.emailVerified) {
      authLogger.warn(
        `Duplicate sign-up attempt for already verified email: ${normalizedEmail}`,
      );
      return {
        status: 422,
        code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
        message: 'An account with this email already exists. Please sign in.',
      };
    }

    authLogger.log(
      `Duplicate sign-up attempt for unverified email: ${normalizedEmail}; resending verification email.`,
    );
    await this.auth.api.sendVerificationEmail({
      body: {
        email: normalizedEmail,
        ...(callbackURL ? { callbackURL } : {}),
      },
    });

    return {
      status: 409,
      code: 'EMAIL_NOT_VERIFIED_RESENT',
      message:
        'Your email address is not verified. A new verification email has been sent to your address.',
    };
  }

  /**
   * Looks up a user record by normalized email address.
   *
   * @param email - Email address to search for.
   * @returns Basic user identity (`id`, `email`, `name`) or `null` if not found.
   */
  async findUserByEmail(
    email: string,
  ): Promise<{ id: string; email: string; name: string } | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const [found] = await this.db
      .select({
        id: schema.user.id,
        email: schema.user.email,
        name: schema.user.name,
      })
      .from(schema.user)
      .where(eq(schema.user.email, normalizedEmail))
      .limit(1);

    return found ?? null;
  }
}
