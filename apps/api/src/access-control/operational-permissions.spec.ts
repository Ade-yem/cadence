/**
 * @file TEST-OPW-SEC-005 (contract parts): new keys, default grants, ceilings and module gating.
 */
import { describe, expect, it } from 'vitest';
import {
  MODULE_PERMISSIONS,
  PERMISSION_KEYS,
  type PermissionKey,
} from '@repo/shared';
import { DEFAULT_ROLE_PERMISSIONS, ROLE_CEILINGS } from './permissions.js';

const ALL = ['OWNER', 'MANAGER'];
const GRANTS: Record<string, string[]> = {
  'transfer:read': [...ALL, 'PRODUCTION_SUPERVISOR', 'DISPATCH_OFFICER'],
  'inventory:read': [...ALL, 'DISPATCH_OFFICER'],
  'inventory:availability:read': [...ALL, 'RECEPTIONIST', 'DISPATCH_OFFICER'],
  'inventory:movements:read': ALL,
  'inventory:count': [...ALL, 'DISPATCH_OFFICER'],
  'inventory:adjust': ALL,
  'ledger:reverse': ALL,
  'expenses:read': ALL,
  'expenses:approve': ALL,
  'incidents:read': ALL,
  'orders:push': [...ALL, 'RECEPTIONIST'],
  'orders:cancel': [...ALL, 'RECEPTIONIST'],
  'repayments:create': [...ALL, 'RECEPTIONIST'],
  'customers:ledger:read': [...ALL, 'RECEPTIONIST'],
};
const ROLES = [
  'OWNER',
  'MANAGER',
  'RECEPTIONIST',
  'PRODUCTION_SUPERVISOR',
  'DISPATCH_OFFICER',
];

describe('operational permission grants', () => {
  it('publishes every new key', () => {
    const keys = Object.values(PERMISSION_KEYS) as string[];
    for (const key of Object.keys(GRANTS)) expect(keys).toContain(key);
  });

  it.each(Object.entries(GRANTS))(
    'grants %s to exactly the designed roles',
    (key, roles) => {
      for (const role of ROLES) {
        const expected = roles.includes(role);
        expect(
          DEFAULT_ROLE_PERMISSIONS[role]!.includes(key as PermissionKey),
          `${role} default`,
        ).toBe(expected);
        expect(
          ROLE_CEILINGS[role]!.has(key as PermissionKey),
          `${role} ceiling`,
        ).toBe(expected);
      }
    },
  );

  it('gates the new keys by plan module, leaving reversal and incidents ungated', () => {
    const module = (key: string) =>
      Object.entries(MODULE_PERMISSIONS).find(([, keys]) =>
        (keys as readonly string[]).includes(key),
      )?.[0];
    expect(module('inventory:read')).toBe('inventory');
    expect(module('inventory:availability:read')).toBe('inventory');
    expect(module('inventory:adjust')).toBe('inventory');
    expect(module('transfer:read')).toBe('orders');
    expect(module('orders:push')).toBe('orders');
    expect(module('expenses:approve')).toBe('payments');
    expect(module('repayments:create')).toBe('credits');
    expect(module('ledger:reverse')).toBeUndefined();
    expect(module('incidents:read')).toBeUndefined();
  });
});
