import { ExecutionContext } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CrosspointSignatureGuard } from './crosspoint-signature.guard.js';

function makeContext(
  headers: Record<string, string>,
  rawBody: string,
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers,
        rawBody: Buffer.from(rawBody, 'utf8'),
        body: JSON.parse(rawBody),
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('CrosspointSignatureGuard (Standard Webhooks & Legacy HMAC)', () => {
  const originalSecret = process.env.CROSSPOINT_WEBHOOK_SECRET;
  const rawKey = Buffer.from('0123456789abcdef0123456789abcdef');
  const secret = `whsec_${rawKey.toString('base64')}`;
  const body = JSON.stringify({ type: 'order.paid', data: { id: 'ord_1' } });
  const guard = new CrosspointSignatureGuard();

  beforeEach(() => {
    process.env.CROSSPOINT_WEBHOOK_SECRET = secret;
  });

  afterEach(() => {
    process.env.CROSSPOINT_WEBHOOK_SECRET = originalSecret;
  });

  it('accepts a valid Standard Webhooks v1 signature', () => {
    const id = 'msg_123';
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', rawKey)
      .update(`${id}.${ts}.${body}`)
      .digest('base64');

    expect(
      guard.canActivate(
        makeContext(
          {
            'webhook-id': id,
            'webhook-timestamp': ts,
            'webhook-signature': `v1,${sig}`,
          },
          body,
        ),
      ),
    ).toBe(true);
  });

  it('accepts a valid legacy Crosspoint HMAC signature (UTF-8 whsec_ string)', () => {
    const id = 'msg_456';
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', Buffer.from(secret, 'utf8'))
      .update(`${id}.${ts}.${body}`)
      .digest('base64');

    expect(
      guard.canActivate(
        makeContext(
          {
            'webhook-id': id,
            'webhook-timestamp': ts,
            'webhook-signature': `v1,${sig}`,
          },
          body,
        ),
      ),
    ).toBe(true);
  });

  it('rejects a stale timestamp with 401', () => {
    const id = 'msg_old';
    const ts = String(Math.floor(Date.now() / 1000) - 600);
    const sig = createHmac('sha256', rawKey)
      .update(`${id}.${ts}.${body}`)
      .digest('base64');

    expect(() =>
      guard.canActivate(
        makeContext(
          {
            'webhook-id': id,
            'webhook-timestamp': ts,
            'webhook-signature': `v1,${sig}`,
          },
          body,
        ),
      ),
    ).toThrow(/timestamp/i);
  });

  it('rejects an invalid signature with 403', () => {
    const id = 'msg_bad';
    const ts = String(Math.floor(Date.now() / 1000));

    expect(() =>
      guard.canActivate(
        makeContext(
          {
            'webhook-id': id,
            'webhook-timestamp': ts,
            'webhook-signature': 'v1,invalidSignature==',
          },
          body,
        ),
      ),
    ).toThrow(/invalid/i);
  });
});
