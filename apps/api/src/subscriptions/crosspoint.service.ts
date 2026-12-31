import {
  BadGatewayException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ERROR_CODES } from '@repo/shared';

const CROSSPOINT_TIMEOUT_MS = 10_000;
const PRODUCTION_BASE_URL = 'https://api.crosspoint.finance';
const SANDBOX_BASE_URL = 'https://sandbox-api.crosspoint.finance';

export interface CrosspointCheckoutInput {
  reference: string;
  amountKobo: number;
  currency: 'NGN';
  customerEmail: string;
  callbackUrl: string;
  idempotencyKey?: string;
  description?: string;
  customerName?: string;
  externalCustomerId?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface CrosspointCheckoutResult {
  providerRef: string;
  paymentLink: string;
  checkoutId: string | null;
}

export type CrosspointPaymentStatus = 'SUCCEEDED' | 'PENDING' | 'FAILED';

export interface CrosspointVerifyResult {
  reference: string;
  status: CrosspointPaymentStatus;
  amountKobo: number;
  currency: string;
  providerTransactionId: string | null;
  checkoutId: string | null;
}

/**
 * HTTP client for Crosspoint's official Naira API:
 * - Initialize: `POST /v1/naira/checkouts`
 * - Verify: `GET /v1/naira/checkouts/verify/{reference}`
 *
 * Responses are top-level JSON (not wrapped in `{ data }`).
 * Enforces environment/token-mode separation (CPSUB-NF-09), a 10-second timeout,
 * and keeps tokens out of logs and responses.
 */
@Injectable()
export class CrosspointService {
  private readonly logger = new Logger(CrosspointService.name);

  private getConfig(): { baseUrl: string; accessToken: string } {
    const defaultBaseUrl =
      process.env.CROSSPOINT_ENVIRONMENT === 'sandbox'
        ? SANDBOX_BASE_URL
        : PRODUCTION_BASE_URL;
    const baseUrl = (process.env.CROSSPOINT_BASE_URL || defaultBaseUrl)
      .replace(/\/+$/, '')
      .replace(/\/v1$/, '');
    const accessToken =
      process.env.CROSSPOINT_ACCESS_TOKEN ||
      process.env.CROSSPOINT_SECRET_KEY ||
      '';
    if (!accessToken) {
      throw new InternalServerErrorException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Crosspoint is not configured on the server.',
      });
    }
    this.assertEnvironmentMode(accessToken);
    return { baseUrl, accessToken };
  }

  /**
   * Refuses to use a live Crosspoint token outside production or a sandbox token
   * inside production (CPSUB-NF-09).
   *
   * Official prefixes:
   * - Sandbox: `cxp_test_oat_...`
   * - Production: `cxp_oat_...`
   */
  assertEnvironmentMode(tokenOverride?: string): void {
    const token =
      tokenOverride ??
      process.env.CROSSPOINT_ACCESS_TOKEN ??
      process.env.CROSSPOINT_SECRET_KEY ??
      '';
    const isProduction = process.env.NODE_ENV === 'production';
    const isSandboxKey =
      token.startsWith('cxp_test_') ||
      token.startsWith('cp_test_') ||
      token.startsWith('cp_sandbox_') ||
      token.startsWith('test_');
    const isLiveKey =
      !isSandboxKey &&
      (token.startsWith('cxp_oat_') ||
        token.startsWith('cxp_live_') ||
        token.startsWith('cp_live_') ||
        token.startsWith('live_'));

    if (!isProduction && isLiveKey) {
      throw new InternalServerErrorException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Refusing to use a live token outside production.',
      });
    }
    if (isProduction && isSandboxKey) {
      throw new InternalServerErrorException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Refusing to use a sandbox token in production.',
      });
    }
  }

  /**
   * Initializes a hosted Crosspoint Naira checkout (`POST /v1/naira/checkouts`).
   */
  async createCheckout(
    input: CrosspointCheckoutInput,
  ): Promise<CrosspointCheckoutResult> {
    const { baseUrl, accessToken } = this.getConfig();
    const metadata: Record<string, string | number | boolean> = {
      ...(input.metadata ?? {}),
      ...(input.description ? { description: input.description } : {}),
    };

    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    };
    if (input.idempotencyKey) {
      headers['Idempotency-Key'] = input.idempotencyKey;
    }

    const response = await this.fetchWithTimeout(
      `${baseUrl}/v1/naira/checkouts`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: input.customerEmail,
          amount: input.amountKobo,
          reference: input.reference,
          callback_url: input.callbackUrl,
          metadata,
          ...(input.customerName ? { customer_name: input.customerName } : {}),
          ...(input.externalCustomerId
            ? { external_customer_id: input.externalCustomerId }
            : {}),
        }),
      },
    );

    if (!response.ok) {
      this.logger.warn(
        `Crosspoint checkout creation failed with HTTP ${response.status} for ref=${input.reference}`,
      );
      throw new BadGatewayException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Payment could not be started. Please try again.',
      });
    }

    const payload = (await response.json()) as {
      authorization_url?: string;
      reference?: string;
      checkout_id?: string;
    };
    const paymentLink = payload.authorization_url;
    const providerRef = payload.reference ?? input.reference;

    if (!paymentLink || typeof paymentLink !== 'string') {
      throw new BadGatewayException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Payment could not be started. Please try again.',
      });
    }

    return {
      providerRef,
      paymentLink,
      checkoutId: payload.checkout_id ? String(payload.checkout_id) : null,
    };
  }

  /**
   * Verifies a Naira payment by reference (`GET /v1/naira/checkouts/verify/{reference}`).
   */
  async verifyPayment(reference: string): Promise<CrosspointVerifyResult> {
    const { baseUrl, accessToken } = this.getConfig();
    const response = await this.fetchWithTimeout(
      `${baseUrl}/v1/naira/checkouts/verify/${encodeURIComponent(reference)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      },
    );

    if (!response.ok) {
      this.logger.warn(
        `Crosspoint verify failed with HTTP ${response.status} for ref=${reference}`,
      );
      throw new BadGatewayException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Unable to verify payment with Crosspoint right now.',
      });
    }

    const data = (await response.json()) as {
      reference?: string;
      status?: string;
      amount?: number;
      currency?: string;
      checkout_id?: string;
      order_id?: string | null;
    };
    if (typeof data.amount !== 'number' || !data.currency) {
      throw new BadGatewayException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Unexpected response received from Crosspoint.',
      });
    }

    const rawStatus = String(data.status ?? '').toLowerCase();
    let status: CrosspointPaymentStatus = 'PENDING';
    if (rawStatus === 'success') {
      status = 'SUCCEEDED';
    } else if (rawStatus === 'failed' || rawStatus === 'abandoned') {
      status = 'FAILED';
    }

    return {
      reference: String(data.reference ?? reference),
      status,
      amountKobo: Math.round(data.amount),
      currency: String(data.currency).toUpperCase(),
      providerTransactionId: data.order_id ? String(data.order_id) : null,
      checkoutId: data.checkout_id ? String(data.checkout_id) : null,
    };
  }

  private async fetchWithTimeout(
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CROSSPOINT_TIMEOUT_MS);
    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (error) {
      const reason =
        error instanceof Error && error.name === 'AbortError'
          ? 'timeout'
          : 'network error';
      this.logger.warn(`Crosspoint request failed (${reason})`);
      throw new BadGatewayException({
        code: ERROR_CODES.EXTERNAL_PROVIDER_ERROR,
        message: 'Payment provider could not be reached. Please try again.',
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
