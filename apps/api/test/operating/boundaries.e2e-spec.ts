/**
 * @file TEST-OPW-SEC-001, 002 and 004: role × route matrix, scope spoofing and custom roles.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

type Role =
  'MANAGER' | 'RECEPTIONIST' | 'PRODUCTION_SUPERVISOR' | 'DISPATCH_OFFICER';

const M: Role[] = ['MANAGER'];
const MR: Role[] = ['MANAGER', 'RECEPTIONIST'];
/** Routes even the owner is refused. */
const ONLY_RECEPTION = new Set(['post /orders']);
const MP: Role[] = ['MANAGER', 'PRODUCTION_SUPERVISOR'];
const MD: Role[] = ['MANAGER', 'DISPATCH_OFFICER'];
const ALL: Role[] = [
  'MANAGER',
  'RECEPTIONIST',
  'PRODUCTION_SUPERVISOR',
  'DISPATCH_OFFICER',
];
const ID = '00000000-0000-4000-8000-000000000000';

/** Every operating route and the starter roles (besides the owner) that may call it. */
const ROUTES: [method: 'get' | 'post', path: string, roles: Role[]][] = [
  ['post', '/procurement/receipts', M],
  ['get', '/procurement/receipts', M],
  ['get', `/procurement/receipts/${ID}`, M],
  ['post', `/procurement/receipts/${ID}/reverse`, M],
  ['post', '/expenses', MR],
  ['get', '/expenses', M],
  ['post', `/expenses/${ID}/approve`, M],
  ['post', `/expenses/${ID}/reject`, M],
  ['post', `/expenses/${ID}/reverse`, M],
  ['get', '/production/options', MP],
  ['post', '/production/batches', MP],
  ['get', '/production/batches', MP],
  ['get', '/production/summary', MP],
  ['get', `/production/batches/${ID}`, MP],
  ['post', `/production/batches/${ID}/send`, MP],
  ['post', `/production/batches/${ID}/reverse`, M],
  [
    'get',
    '/transfers/pending',
    ['MANAGER', 'PRODUCTION_SUPERVISOR', 'DISPATCH_OFFICER'],
  ],
  [
    'get',
    '/transfers/accepted',
    ['MANAGER', 'PRODUCTION_SUPERVISOR', 'DISPATCH_OFFICER'],
  ],
  ['post', `/transfers/${ID}/accept`, MD],
  ['post', '/orders', ['RECEPTIONIST']],
  ['get', '/orders', ['MANAGER', 'RECEPTIONIST', 'DISPATCH_OFFICER']],
  ['get', `/orders/${ID}`, ['MANAGER', 'RECEPTIONIST', 'DISPATCH_OFFICER']],
  ['post', `/orders/${ID}/payments`, MR],
  ['post', `/orders/${ID}/cancel`, MR],
  ['get', '/orders/dispatch-departments', MR],
  ['post', `/orders/${ID}/push`, MR],
  ['get', '/fulfillment/queue', MD],
  ['get', '/fulfillment/summary', MD],
  ['post', `/orders/${ID}/fulfill`, MD],
  ['get', `/customers/${ID}/ledger`, MR],
  ['post', `/customers/${ID}/repayments`, MR],
  [
    'get',
    '/inventory/balances',
    ['MANAGER', 'PRODUCTION_SUPERVISOR', 'DISPATCH_OFFICER'],
  ],
  ['get', '/inventory/movements', M],
  ['get', '/inventory/history', MD],
  [
    'get',
    '/inventory/availability',
    ['MANAGER', 'RECEPTIONIST', 'DISPATCH_OFFICER'],
  ],
  ['post', '/inventory/counts', MD],
  ['get', '/inventory/counts', MD],
  ['post', '/inventory/adjustments', M],
  ['get', '/incidents', M],
  ['get', '/procurement/purchase-orders/summary', M],
  ['get', '/finances/summary', M],
  ['get', '/finances/movements', M],
  ['post', '/finances/income', M],
  ['post', `/finances/income/${ID}/reverse`, M],
  ['get', '/shifts/on-duty', ALL],
  ['get', '/shifts/handovers', ALL],
  ['get', '/shifts/assignments', ALL],
  ['get', '/shifts/assignable', M],
  ['post', '/shifts/assignments', M],
  ['post', '/shifts/assignments/copy', M],
];

describe('Operating boundaries', () => {
  const { api, db, setup, actor, addDepartment, post } = operatingApp();
  let op: Operating;
  const actors = {} as Record<Role, Actor>;

  beforeAll(async () => {
    op = await setup();
    actors.MANAGER = await actor(op, 'MANAGER', []);
    actors.RECEPTIONIST = await actor(op, 'RECEPTIONIST', [
      op.departments.reception,
    ]);
    actors.PRODUCTION_SUPERVISOR = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
    actors.DISPATCH_OFFICER = await actor(op, 'DISPATCH_OFFICER', [
      op.departments.dispatch,
    ]);
  });

  const call = (method: 'get' | 'post', path: string, who: object) => {
    const request = api(method, path, who as never);
    return method === 'post'
      ? request.set('Idempotency-Key', randomUUID()).send({})
      : request;
  };

  describe('TEST-OPW-SEC-001 route matrix', () => {
    it.each(ROUTES)('%s %s', async (method, path, roles) => {
      const owner = await call(method, path, op.owner);
      if (ONLY_RECEPTION.has(`${method} ${path}`))
        expect(owner.status, 'OWNER').toBe(403);
      else expect(owner.status, 'OWNER').not.toBe(403);
      for (const role of Object.keys(actors) as Role[]) {
        const response = await call(method, path, actors[role]);
        const where = `${role} ${method} ${path}: ${JSON.stringify(response.body)}`;
        if (roles.includes(role)) expect(response.status, where).not.toBe(403);
        else expect(response.status, where).toBe(403);
      }
    });

    it.each(ROUTES)('%s %s requires a session', async (method, path) => {
      const request = api(method, path);
      const response = await (method === 'post' ? request.send({}) : request);
      expect(response.status).toBe(401);
    });

    it.each(ROUTES.filter(([method]) => method === 'post'))(
      '%s %s needs an idempotency key',
      async (method, path) => {
        const who = ONLY_RECEPTION.has(`${method} ${path}`)
          ? actors.RECEPTIONIST
          : op.owner;
        const response = await api(method, path, who).send({});
        // Body validation may answer first; nothing may be accepted without a key.
        expect([400, 404]).toContain(response.status);
      },
    );
  });

  describe('TEST-OPW-SEC-002 spoofed scope', () => {
    it('rejects a department header outside the actor’s scope', async () => {
      const response = await api(
        'get',
        '/production/batches',
        actors.PRODUCTION_SUPERVISOR,
      ).set('x-department-id', op.departments.reception);
      assertStatus(response, 403, 'SCOPE_FORBIDDEN');
    });

    it('rejects a body department outside the validated scope', async () => {
      const line2 = await addDepartment(op, 'PRODUCTION', 'SPOOF');
      const response = await post(
        '/production/batches',
        actors.PRODUCTION_SUPERVISOR,
        {
          departmentId: line2,
          sourceDepartmentId: op.departments.store,
          materials: [{ itemId: op.items.flour, quantity: '1' }],
          outputs: [{ itemId: op.items.loaf, quantity: '1' }],
        },
      ).set('x-department-id', op.departments.production);
      assertStatus(response, 403, 'SCOPE_FORBIDDEN');
    });

    it('rejects another tenant in the header', async () => {
      const other = await setup();
      const response = await api('get', '/orders', {
        ...actors.RECEPTIONIST,
        tenantId: other.owner.tenantId,
      });
      expect([403, 404]).toContain(response.status);
    });
  });

  describe('TEST-OPW-SEC-004 custom roles', () => {
    it('does not hand new permissions to a customised role until the owner grants them', async () => {
      // A role customised before these permissions existed lists none of them.
      const role = assertStatus(
        await api('post', '/roles', op.owner).send({
          code: 'NIGHT_DISPATCH',
          name: 'Night dispatch',
          baseRoleKey: 'DISPATCH_OFFICER',
          permissions: [
            'transfer:accept',
            'fulfillment:read',
            'departments:read',
          ],
        }),
        201,
      );
      const night = await actor(op, 'NIGHT_DISPATCH', [
        op.departments.dispatch,
      ]);
      assertStatus(await api('get', '/transfers/pending', night), 403);
      assertStatus(await api('get', '/inventory/counts', night), 403);
      assertStatus(await api('get', '/fulfillment/queue', night), 200);

      assertStatus(
        await api('patch', `/roles/${role.id}`, op.owner).send({
          permissions: [
            'transfer:accept',
            'transfer:read',
            'fulfillment:read',
            'departments:read',
            'inventory:count',
          ],
        }),
        200,
      );
      assertStatus(await api('get', '/transfers/pending', night), 200);
      assertStatus(await api('get', '/inventory/counts', night), 200);

      const above = await api('patch', `/roles/${role.id}`, op.owner).send({
        permissions: ['inventory:adjust'],
      });
      expect([400, 403]).toContain(above.status);
    });

    it('gives an uncustomised system role the new defaults', async () => {
      const { rows } = await db.query(
        "SELECT permissions_customized FROM tenant_roles WHERE tenant_id = $1 AND code = 'DISPATCH_OFFICER'",
        [op.owner.tenantId],
      );
      expect(rows[0]!.permissions_customized).toBe(false);
      assertStatus(
        await api('get', '/transfers/pending', actors.DISPATCH_OFFICER),
        200,
      );
    });
  });
});
