/**
 * @file TEST-ADM-037 (ADM-10.3): each department type only accepts its own capabilities.
 */
import { describe, expect, it } from 'vitest';
import {
  DEPARTMENT_CAPABILITIES,
  DEPARTMENT_TYPES,
  areCapabilitiesValidForType,
} from '@repo/shared';

describe('Department capability lists (ADM-10.3, TEST-ADM-037)', () => {
  it('accepts every capability that belongs to its own department type', () => {
    for (const type of DEPARTMENT_TYPES) {
      expect(areCapabilitiesValidForType(type, DEPARTMENT_CAPABILITIES[type])).toBe(
        true,
      );
    }
  });

  it('rejects a capability belonging to a different department type', () => {
    expect(areCapabilitiesValidForType('RECEPTION', ['record_batches'])).toBe(
      false,
    );
    expect(areCapabilitiesValidForType('PRODUCTION', ['take_orders'])).toBe(
      false,
    );
    expect(areCapabilitiesValidForType('DISPATCH', ['take_payments'])).toBe(
      false,
    );
    expect(areCapabilitiesValidForType('STORE', ['fulfil_orders'])).toBe(false);
    expect(areCapabilitiesValidForType('MANAGER', ['sell_on_credit'])).toBe(
      false,
    );
  });

  it('rejects unknown capability strings', () => {
    expect(areCapabilitiesValidForType('RECEPTION', ['made_up_power'])).toBe(
      false,
    );
  });
});
