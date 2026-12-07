import { describe, expect, it } from 'vitest';
import { toAuditEventDto } from './audit-summary-allowlist.js';

const baseRow = {
  id: 'evt-1',
  tenantId: 'tenant-1',
  actorAuthUserId: 'auth-user-1',
  actorMembershipId: '11111111-1111-1111-1111-111111111111',
  action: 'role:create',
  subjectType: 'role',
  subjectId: 'role-key-1',
  requestId: 'req-1',
  summary: {},
  createdAt: new Date('2026-12-07T10:00:00.000Z'),
};

describe('toAuditEventDto', () => {
  it('TEST-ODX-API-AUD-001: returns only the public DTO fields', () => {
    const dto = toAuditEventDto(
      { ...baseRow, summary: { code: 'SUP', name: 'Supervisor' } },
      'Ada Owner',
    );
    expect(Object.keys(dto).sort()).toEqual(
      [
        'action',
        'actorName',
        'createdAt',
        'id',
        'subjectType',
        'summary',
      ].sort(),
    );
    expect(dto).toEqual({
      id: 'evt-1',
      action: 'role:create',
      subjectType: 'role',
      actorName: 'Ada Owner',
      summary: { code: 'SUP', name: 'Supervisor' },
      createdAt: '2026-12-07T10:00:00.000Z',
    });
  });

  it('TEST-ODX-API-AUD-004: normalises a missing actor name to null', () => {
    expect(toAuditEventDto(baseRow, null).actorName).toBeNull();
    expect(toAuditEventDto(baseRow, '   ').actorName).toBeNull();
  });

  it('TEST-ODX-API-AUD-005: keeps only allowlisted summary keys for the action', () => {
    const dto = toAuditEventDto(
      { ...baseRow, summary: { code: 'SUP', name: 'Supervisor', secret: 'x' } },
      null,
    );
    expect(dto.summary).toEqual({ code: 'SUP', name: 'Supervisor' });
  });

  it('TEST-ODX-API-AUD-006: strips every summary key from billing events', () => {
    const dto = toAuditEventDto(
      {
        ...baseRow,
        action: 'TENANT_SUBSCRIPTION_ACTIVATED',
        subjectType: 'tenant_subscriptions',
        summary: { amount: 25000, txRef: 'FLW-123', planCode: 'starter' },
      },
      null,
    );
    expect(dto.summary).toEqual({});
  });

  it('TEST-ODX-API-AUD-007: returns an empty summary for unknown actions', () => {
    const dto = toAuditEventDto(
      { ...baseRow, action: 'mystery:action', summary: { name: 'x' } },
      null,
    );
    expect(dto.summary).toEqual({});
  });

  it('TEST-ODX-API-AUD-008: drops non-primitive and non-finite values', () => {
    const dto = toAuditEventDto(
      {
        ...baseRow,
        action: 'role:permissions:update',
        summary: { roleKey: { nested: true }, permissionCount: Number.NaN },
      },
      null,
    );
    expect(dto.summary).toEqual({});
    const ok = toAuditEventDto(
      {
        ...baseRow,
        action: 'role:permissions:update',
        summary: { roleKey: 'BAKER', permissionCount: 7 },
      },
      null,
    );
    expect(ok.summary).toEqual({ roleKey: 'BAKER', permissionCount: 7 });
  });

  it('tolerates a non-object summary column', () => {
    expect(
      toAuditEventDto({ ...baseRow, summary: null }, null).summary,
    ).toEqual({});
  });
});
