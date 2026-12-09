import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  assertStatus,
  readinessApp,
  setPlan,
  type Tenant,
} from './fixtures.js';

const raw = {
  itemType: 'RAW_MATERIAL',
  uom: 'BAG',
  category: 'Flour',
  name: 'Wheat flour',
};
const goods = {
  itemType: 'FINISHED_GOOD',
  uom: 'EACH',
  category: 'Bread',
  name: 'White bread',
  sellingPrice: '4.0000',
  currency: 'NGN',
};
const supplier = {
  name: 'Mill Distribution',
  contactEmail: 'mill@cadence.test',
};
const customer = {
  displayName: 'Buyer name',
  phone: '+2348112345678',
  email: 'buyer@cadence.test',
};

describe('ADM-09 master data lifecycle', () => {
  const { api, audit, db, member, tenant } = readinessApp();
  let owner: Tenant;
  let foreign: Tenant;

  beforeAll(async () => {
    [owner, foreign] = await Promise.all([tenant(), tenant()]);
  });

  async function item(input = raw) {
    return assertStatus(
      await api('post', '/items', owner).send({ sku: randomUUID(), ...input }),
      201,
    );
  }

  async function custom(permissions: string[], baseRoleKey = 'MANAGER') {
    const roleKey = `ADM_${randomUUID().replaceAll('-', '').toUpperCase()}`;
    assertStatus(
      await api('post', '/roles', owner).send({
        code: roleKey,
        baseRoleKey,
        name: roleKey,
        permissions,
      }),
      201,
    );
    return member(owner, roleKey);
  }

  it('TEST-ADM-MD-001 updates editable item fields and rejects SKU conflicts and immutable fields', async () => {
    const [record, other] = await Promise.all([item(), item()]);
    const path = `/items/${record.id}`;
    const fields = {
      name: 'Wholemeal Flour',
      category: 'Whole grain',
      sku: 'NEW-SKU',
    };
    expect(
      assertStatus(await api('patch', path, owner).send(fields), 200),
    ).toMatchObject(fields);
    expect(
      (
        await db.query(
          'SELECT normalized_name FROM catalog_items WHERE id = $1',
          [record.id],
        )
      ).rows[0]?.normalized_name,
    ).toBe('wholemeal flour');
    expect(await audit(owner, 'item:update', record.id)).toMatchObject({
      changedFields: expect.arrayContaining(Object.keys(fields)),
    });
    assertStatus(
      await api('patch', path, owner).send({ sku: other.sku }),
      409,
      'CONFLICT',
    );
    for (const immutable of [{ itemType: 'PACKAGING' }, { uom: 'EACH' }]) {
      assertStatus(
        await api('patch', path, owner).send(immutable),
        400,
        'VALIDATION_FAILED',
      );
    }
  });

  it('TEST-ADM-MD-002/003 enforces price permissions and decimal validation, redacts responses and audits changes', async () => {
    const record = await item(goods);
    const path = `/items/${record.id}`;
    const editor = await custom(['items:read', 'items:manage']);
    assertStatus(
      await api('patch', path, editor).send({ sellingPrice: '7.0000' }),
      403,
      'SCOPE_FORBIDDEN',
    );
    expect(assertStatus(await api('get', path, editor), 200)).toMatchObject({
      sellingPrice: null,
      currency: null,
    });
    expect(
      assertStatus(
        await api('patch', path, editor).send({ name: 'Renamed goods' }),
        200,
      ),
    ).toMatchObject({ sellingPrice: null, currency: null });
    for (const sellingPrice of ['-1', '1.12345', 5]) {
      assertStatus(
        await api('patch', path, owner).send({ sellingPrice }),
        400,
        'VALIDATION_FAILED',
      );
    }
    expect(
      assertStatus(
        await api('patch', path, owner).send({ sellingPrice: '7.0000' }),
        200,
      ).sellingPrice,
    ).toBe('7.0000');
    expect(await audit(owner, 'item:update', record.id)).toEqual({
      changedFields: ['sellingPrice'],
      price: { from: '4.0000', to: '7.0000' },
    });
  });

  it('TEST-ADM-MD-004 updates and soft-deactivates suppliers with an audit', async () => {
    const record = assertStatus(
      await api('post', '/suppliers', owner).send(supplier),
      201,
    );
    const path = `/suppliers/${record.id}`;
    const changes = { name: 'Updated Mill', contactPhone: '+2348112345678' };
    expect(
      assertStatus(await api('patch', path, owner).send(changes), 200),
    ).toMatchObject(changes);
    assertStatus(
      await api('patch', path, owner).send({ contactEmail: 'invalid-email' }),
      400,
      'VALIDATION_FAILED',
    );
    expect(
      assertStatus(
        await api('patch', path, owner).send({ status: 'INACTIVE' }),
        200,
      ).status,
    ).toBe('INACTIVE');
    expect(await audit(owner, 'supplier:status:update', record.id)).toEqual({
      from: 'ACTIVE',
      to: 'INACTIVE',
    });
    expect(assertStatus(await api('get', path, owner), 200)).toMatchObject({
      ...changes,
      status: 'INACTIVE',
    });
  });

  it('TEST-ADM-MD-005/006 applies tenant credit defaults, permissions and max', async () => {
    const creditOwner = await tenant();
    await setPlan(db, creditOwner.tenantId);
    const reception = await member(creditOwner, 'RECEPTIONIST');
    const manager = await member(creditOwner, 'MANAGER');
    assertStatus(
      await api('patch', '/tenants/current/settings', creditOwner).send({
        expectedVersion: 0,
        credit: {
          defaultCustomerCreditCeiling: '5.0000',
          maxCustomerCreditCeiling: '20.0000',
        },
      }),
      200,
    );
    const record = assertStatus(
      await api('post', '/customers', creditOwner).send(customer),
      201,
    );
    expect(record.creditCeiling).toBe('5.0000');
    const path = `/customers/${record.id}`;
    assertStatus(
      await api('patch', path, reception).send({ creditCeiling: '10.0000' }),
      403,
      'SCOPE_FORBIDDEN',
    );
    expect(
      assertStatus(
        await api('patch', path, reception).send({ phone: '+2348112345679' }),
        200,
      ).phone,
    ).toBe('+2348112345679');
    const denial = assertStatus(
      await api('patch', path, manager).send({ creditCeiling: '20.0001' }),
      400,
      'VALIDATION_FAILED',
    );
    expect(JSON.stringify(denial.details)).toContain(
      'CREDIT_CEILING_ABOVE_TENANT_MAX',
    );
    expect(
      assertStatus(
        await api('patch', path, manager).send({ creditCeiling: '20.0000' }),
        200,
      ).creditCeiling,
    ).toBe('20.0000');
    expect(
      await audit(creditOwner, 'customer:credit_ceiling:update', record.id),
    ).toEqual({ from: '5.0000', to: '20.0000' });
  });

  it('TEST-ADM-MD-007 treats currency as immutable and redacts contact fields', async () => {
    const record = assertStatus(
      await api('post', '/customers', owner).send(customer),
      201,
    );
    const path = `/customers/${record.id}`;
    assertStatus(
      await api('patch', path, owner).send({ currency: 'USD' }),
      400,
      'VALIDATION_FAILED',
    );
    const editor = await custom(['customers:read', 'customers:manage']);
    for (const response of [
      await api('get', path, editor),
      await api('patch', path, editor).send({
        displayName: 'Renamed customer',
      }),
    ]) {
      expect(assertStatus(response, 200)).toMatchObject({
        phone: null,
        email: null,
      });
    }
  });

  const collections = [
    {
      path: '/items',
      create: { ...raw, sku: 'LIFECYCLE' },
      change: { name: 'New product' },
    },
    { path: '/suppliers', create: supplier, change: { name: 'New supplier' } },
    {
      path: '/customers',
      create: customer,
      change: { displayName: 'New customer' },
    },
  ];

  it.each(collections)(
    'TEST-ADM-MD-008/009/010 enforces stale updates and tenant isolation on $path',
    async ({ path, create, change }) => {
      const record = assertStatus(
        await api('post', path, foreign).send(create),
        201,
      );
      const target = `${path}/${record.id}`;
      const stale = '2000-01-01T00:00:00.000Z';
      assertStatus(
        await api('patch', target, foreign).send({
          ...change,
          expectedUpdatedAt: stale,
        }),
        409,
        'STALE_RECORD',
      );
      expect(
        assertStatus(await api('get', target, foreign), 200),
      ).toMatchObject({ updatedAt: record.updatedAt });
      expect(
        assertStatus(await api('patch', target, foreign).send(change), 200),
      ).toMatchObject(change);
      for (const method of ['get', 'patch'] as const) {
        for (const id of [record.id, randomUUID()]) {
          const call = api(method, `${path}/${id}`, owner);
          if (method === 'patch') call.send(change);
          assertStatus(await call, 404, 'RESOURCE_NOT_FOUND');
        }
        const malformed = api(method, `${path}/invalid-id`, owner);
        if (method === 'patch') malformed.send(change);
        assertStatus(await malformed, 400, 'VALIDATION_FAILED');
      }
      assertStatus(await api('delete', target, foreign), 404);
      expect(
        assertStatus(await api('get', target, foreign), 200),
      ).toMatchObject(change);
    },
  );
});
