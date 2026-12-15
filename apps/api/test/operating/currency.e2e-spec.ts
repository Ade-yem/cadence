/**
 * @file The naira is the default currency (design Open Question 4).
 */
import { describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp } from './fixtures.js';

describe('Default currency', () => {
  const { api, db, tenant } = operatingApp();

  it('gives a new business the naira, and its records follow', async () => {
    const owner = await tenant();
    const profile = assertStatus(
      await api('get', '/tenants/current', owner),
      200,
    );
    expect(profile.defaultCurrency).toBe('NGN');
    const item = assertStatus(
      await api('post', '/items', owner).send({
        sku: 'L',
        name: 'Loaf',
        itemType: 'FINISHED_GOOD',
        uom: 'EACH',
      }),
      201,
    );
    const customer = assertStatus(
      await api('post', '/customers', owner).send({ displayName: 'Ade' }),
      201,
    );
    expect(item.currency).toBe('NGN');
    expect(customer.currency).toBe('NGN');
  });

  it('follows the business currency when it is not the naira', async () => {
    const owner = await tenant();
    await db.query(
      "UPDATE tenants SET default_currency = 'GHS' WHERE id = $1",
      [owner.tenantId],
    );
    const item = assertStatus(
      await api('post', '/items', owner).send({
        sku: 'L',
        name: 'Loaf',
        itemType: 'FINISHED_GOOD',
        uom: 'EACH',
      }),
      201,
    );
    const customer = assertStatus(
      await api('post', '/customers', owner).send({ displayName: 'Kofi' }),
      201,
    );
    expect(item.currency).toBe('GHS');
    expect(customer.currency).toBe('GHS');
  });

  it('keeps an explicitly chosen currency', async () => {
    const owner = await tenant();
    const item = assertStatus(
      await api('post', '/items', owner).send({
        sku: 'X',
        name: 'Imported',
        itemType: 'RAW_MATERIAL',
        uom: 'KILOGRAM',
        currency: 'USD',
      }),
      201,
    );
    expect(item.currency).toBe('USD');
  });
});
