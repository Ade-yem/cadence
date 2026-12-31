import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ERROR_CODES } from '@repo/shared';

const MAX_TIMESTAMP_DRIFT_SECONDS = 5 * 60;

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Guard validating incoming Crosspoint webhooks per the official docs
 * (`https://docs.crosspoint.finance/integrate/webhooks/delivery`):
 * - Headers: `webhook-id`, `webhook-timestamp`, `webhook-signature`
 * - Signed content: `${webhook-id}.${webhook-timestamp}.${rawBody}`
 * - Keys tried (matching Crosspoint SDK 1.0.0-alpha.19+):
 *   1. Standard Webhooks (secrets on/after 8 Sep 2026): base64-decoded value after `whsec_`
 *   2. Legacy Crosspoint HMAC: UTF-8 bytes of the full `whsec_...` string
 */
@Injectable()
export class CrosspointSignatureGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      rawBody?: Buffer;
      body?: unknown;
    }>();

    const secret = process.env.CROSSPOINT_WEBHOOK_SECRET;
    const webhookId = readHeader(request.headers, 'webhook-id');
    const timestamp = readHeader(request.headers, 'webhook-timestamp');
    const signatureHeader = readHeader(request.headers, 'webhook-signature');

    if (!secret || !webhookId || !timestamp || !signatureHeader) {
      throw new HttpException(
        {
          code: ERROR_CODES.AUTH_REQUIRED,
          message: 'Unauthorized: Missing Crosspoint webhook signature headers',
        },
        HttpStatus.UNAUTHORIZED,
      );
    }

    const parsedTimestamp = Number(timestamp);
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (
      !Number.isFinite(parsedTimestamp) ||
      Math.abs(nowSeconds - parsedTimestamp) > MAX_TIMESTAMP_DRIFT_SECONDS
    ) {
      throw new HttpException(
        {
          code: ERROR_CODES.INVALID_WEBHOOK_SIGNATURE,
          message: 'Unauthorized: Webhook timestamp outside allowed window',
        },
        HttpStatus.UNAUTHORIZED,
      );
    }

    const bodyString = request.rawBody
      ? request.rawBody.toString('utf8')
      : JSON.stringify(request.body ?? {});
    const signedPayload = `${webhookId}.${timestamp}.${bodyString}`;

    // Candidate keys: Standard Webhooks (base64-decoded after whsec_) and legacy raw UTF-8 string.
    const candidateKeys: Buffer[] = [Buffer.from(secret, 'utf8')];
    if (secret.startsWith('whsec_')) {
      candidateKeys.unshift(Buffer.from(secret.slice('whsec_'.length), 'base64'));
    }

    const incomingSigs = signatureHeader
      .trim()
      .split(/\s+/)
      .map((part) => (part.startsWith('v1,') ? part.slice(3) : part))
      .filter(Boolean);

    const matched = candidateKeys.some((key) => {
      const expected = createHmac('sha256', key)
        .update(signedPayload)
        .digest('base64');
      const expectedBuf = Buffer.from(expected, 'utf8');
      return incomingSigs.some((sig) => {
        const sigBuf = Buffer.from(sig, 'utf8');
        return (
          sigBuf.length === expectedBuf.length &&
          timingSafeEqual(sigBuf, expectedBuf)
        );
      });
    });

    if (!matched) {
      throw new HttpException(
        {
          code: ERROR_CODES.INVALID_WEBHOOK_SIGNATURE,
          message: 'Forbidden: Invalid Crosspoint webhook signature',
        },
        HttpStatus.FORBIDDEN,
      );
    }

    return true;
  }
}
