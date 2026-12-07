import { describe, expect, it } from 'vitest';
import {
  PERMISSION_KEYS,
  ROLE_CEILINGS,
  VALID_PERMISSIONS,
  type PermissionKey,
} from './permissions.js';

describe('Phase 3.3 Permission Catalogue & Role Ceilings', () => {
  // TEST-W1-ACCESS-009 — Unknown permission rejected
  it('TEST-W1-ACCESS-009: rejects unknown permission keys', () => {
    expect(VALID_PERMISSIONS.has(PERMISSION_KEYS.ITEMS_READ)).toBe(true);
    expect(VALID_PERMISSIONS.has('unknown:fake:perm' as PermissionKey)).toBe(
      false,
    );
  });

  // TEST-W1-ACCESS-010 — Role ceiling enforced
  it('TEST-W1-ACCESS-010: Production and Dispatch ceilings strictly exclude financial and customer contact permissions', () => {
    const prodCeiling = ROLE_CEILINGS['PRODUCTION_SUPERVISOR'];
    expect(prodCeiling).toBeDefined();
    expect(prodCeiling.has(PERMISSION_KEYS.ITEMS_PRICE_READ)).toBe(false);
    expect(prodCeiling.has(PERMISSION_KEYS.CUSTOMERS_READ)).toBe(false);
    expect(prodCeiling.has(PERMISSION_KEYS.CUSTOMERS_CONTACT_READ)).toBe(false);

    const disbCeiling = ROLE_CEILINGS['DISPATCH_OFFICER'];
    expect(disbCeiling).toBeDefined();
    expect(disbCeiling.has(PERMISSION_KEYS.ITEMS_PRICE_READ)).toBe(false);
    expect(disbCeiling.has(PERMISSION_KEYS.CUSTOMERS_READ)).toBe(false);
    expect(disbCeiling.has(PERMISSION_KEYS.CUSTOMERS_CONTACT_READ)).toBe(false);
  });

  it('TEST-W1-ACCESS-010 (part 2): Manager ceiling allows branch management but not Owner escalation', () => {
    const managerCeiling = ROLE_CEILINGS['MANAGER'];
    expect(managerCeiling.has(PERMISSION_KEYS.BRANCHES_MANAGE)).toBe(true);
    expect(managerCeiling.has(PERMISSION_KEYS.ROLES_MANAGE)).toBe(false);
    expect(managerCeiling.has(PERMISSION_KEYS.TENANT_UPDATE)).toBe(false);
  });

  it('TEST-DOF-SEC-001: PRODUCTION_SUPERVISOR ceiling allows production/transfer/raw/shifts and blocks sales, cash, and procurement', () => {
    const prodCeiling = ROLE_CEILINGS['PRODUCTION_SUPERVISOR'] as Set<string>;
    expect(prodCeiling).toBeDefined();

    for (const allowed of [
      'production:read',
      'production:create',
      'transfer:create',
      'inventory:raw:read',
      'shifts:read',
      'shifts:open',
      'shifts:seal',
    ]) {
      expect(prodCeiling.has(allowed)).toBe(true);
    }

    for (const blocked of [
      'orders:read',
      'orders:create',
      'payments:create',
      'items:price:read',
      'customers:contact:read',
      'procurement:read',
      'procurement:create',
    ]) {
      expect(prodCeiling.has(blocked)).toBe(false);
    }
  });

  it('TEST-DOF-SEC-002: RECEPTIONIST ceiling allows orders/payments/shifts and blocks production, raw inventory, fulfillment, and procurement', () => {
    const recCeiling = ROLE_CEILINGS['RECEPTIONIST'] as Set<string>;
    expect(recCeiling).toBeDefined();

    for (const allowed of [
      'orders:read',
      'orders:create',
      'payments:create',
      'expenses:create',
      'items:price:read',
      'shifts:read',
      'shifts:open',
      'shifts:seal',
    ]) {
      expect(recCeiling.has(allowed)).toBe(true);
    }

    for (const blocked of [
      'production:read',
      'production:create',
      'inventory:raw:read',
      'fulfillment:read',
      'fulfillment:complete',
      'procurement:read',
      'procurement:create',
    ]) {
      expect(recCeiling.has(blocked)).toBe(false);
    }
  });

  it('TEST-DOF-SEC-003: DISPATCH_OFFICER ceiling allows transfers/fulfillment/non-monetary orders/shifts and blocks payments, expenses, prices, and procurement', () => {
    const dispCeiling = ROLE_CEILINGS['DISPATCH_OFFICER'] as Set<string>;
    expect(dispCeiling).toBeDefined();

    for (const allowed of [
      'transfer:accept',
      'fulfillment:read',
      'fulfillment:complete',
      'orders:read',
      'shifts:read',
      'shifts:open',
      'shifts:seal',
    ]) {
      expect(dispCeiling.has(allowed)).toBe(true);
    }

    for (const blocked of [
      'payments:create',
      'expenses:create',
      'items:price:read',
      'procurement:read',
      'procurement:create',
    ]) {
      expect(dispCeiling.has(blocked)).toBe(false);
    }
  });
});
