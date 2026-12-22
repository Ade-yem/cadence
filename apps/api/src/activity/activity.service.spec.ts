import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_ALLOWED_KEYS,
  decodeActivityCursor,
  encodeActivityCursor,
  toActivityItemDto,
} from './activity.mapper.js';

describe('TEST-MWP-ACT-004 activity cursor and DTO allowlist', () => {
  it('encodes and decodes keyset cursors losslessly', () => {
    const cursor = {
      occurredAt: '2026-12-16T10:00:00.123Z',
      source: 'receipt',
      id: '00000000-0000-4000-8000-000000000001',
    };
    const encoded = encodeActivityCursor(cursor);
    expect(decodeActivityCursor(encoded)).toEqual(cursor);
  });

  it('emits only allowlisted keys with no auth or membership IDs', () => {
    const dto = toActivityItemDto({
      id: '1',
      type: 'RECEIPT_POSTED',
      occurredAt: new Date('2026-12-16T10:00:00.000Z'),
      title: 'Delivery RCV-000001',
      actorName: 'Sam Staff',
      amount: '4500.0000',
      currency: 'NGN',
      status: 'POSTED',
      targetKind: 'receipt',
      targetId: '1',
    });
    for (const key of Object.keys(dto)) {
      expect(ACTIVITY_ALLOWED_KEYS.has(key)).toBe(true);
    }
    expect(Object.keys(dto)).not.toContain('actorMembershipId');
    expect(Object.keys(dto)).not.toContain('authUserId');
    expect(Object.keys(dto)).not.toContain('tenantId');
  });
});
