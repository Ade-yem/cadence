import { beforeAll, describe, expect, it } from 'vitest';
import {
  assertAbsentKeys,
  assertStatus,
  readinessApp,
  setPlan,
  type Tenant,
} from './fixtures.js';

describe('ADM-08 offset and cursor pagination', () => {
  const { api, db, member, tenant } = readinessApp();
  let owner: Tenant;
  let other: Tenant;

  beforeAll(async () => {
    [owner, other] = await Promise.all([tenant(), tenant()]);
  });

  async function seedItems(tenantId: string, count: number, prefix: string) {
    return (
      await db.query<{ id: string }>(
        `INSERT INTO catalog_items (tenant_id, item_type, name, normalized_name, sku, uom, category, status, created_at)
       SELECT $1, 'RAW_MATERIAL', $3 || ' Flour ' || n, lower($3) || ' flour ' || n,
       $3 || '-' || n, 'BAG', 'Dry Goods', CASE WHEN n % 3 = 0 THEN 'INACTIVE' ELSE 'ACTIVE' END,
       '2025-01-01T00:00:00Z' FROM generate_series(1,$2) n RETURNING id`,
        [tenantId, count, prefix],
      )
    ).rows.map(({ id }) => id);
  }

  it.each([
    { page: '0' },
    { pageSize: '101' },
    { pageSize: 'abc' },
    { sort: 'password' },
    { search: 'x'.repeat(101) },
    { order: 'sideways' },
    { page: '1.5' },
  ])('TEST-ADM-PAGE-001 rejects invalid query input %#', async (query) => {
    assertStatus(
      await api('get', '/items', owner).query(query),
      400,
      'VALIDATION_FAILED',
    );
  });

  it('TEST-ADM-PAGE-001/002/003 returns stable pages, including empty pages and equal timestamps', async () => {
    const fresh = await tenant();
    const ids = await seedItems(fresh.tenantId, 51, 'Page');
    await seedItems(other.tenantId, 51, 'Page');
    const seen: string[] = [];
    for (const [page, length] of [
      [1, 25],
      [2, 25],
      [3, 1],
      [4, 0],
    ] as const) {
      const query = page === 1 ? {} : { page, pageSize: 25 };
      const result = assertStatus(
        await api('get', '/items', fresh).query(query),
        200,
      );
      expect(result.page).toEqual({
        page,
        pageSize: 25,
        totalRecords: 51,
        totalPages: 3,
      });
      expect(result.data).toHaveLength(length);
      seen.push(...result.data.map(({ id }: { id: string }) => id));
    }
    expect(seen).toHaveLength(new Set(seen).size);
    expect([...seen].sort()).toEqual([...ids].sort());
    const ascending = assertStatus(
      await api('get', '/items', fresh).query({
        sort: 'createdAt',
        order: 'asc',
        pageSize: 100,
      }),
      200,
    );
    expect(ascending.data.map(({ id }: { id: string }) => id)).toEqual(
      [...ids].sort(),
    );
    expect(
      assertStatus(
        await api('get', '/items', fresh).query({ search: 'No matching item' }),
        200,
      ),
    ).toEqual({
      data: [],
      page: { page: 1, pageSize: 25, totalRecords: 0, totalPages: 1 },
    });
  });

  it('TEST-ADM-PAGE-004 limits branch totals to assigned rows and prevents contact matching without read permission', async () => {
    const manager = await member(owner, 'MANAGER');
    await db.query(
      "INSERT INTO branches (tenant_id, name, code, timezone) VALUES ($1, 'Unassigned Branch', 'UNASSIGNED', 'UTC')",
      [owner.tenantId],
    );
    const branchPage = assertStatus(
      await api('get', '/branches', manager),
      200,
    );
    expect(branchPage).toMatchObject({ page: { totalRecords: 1 } });
    expect(branchPage.data).toEqual([
      expect.objectContaining({ id: owner.branchId }),
    ]);

    const code = 'NO_CONTACT_SEARCH';
    assertStatus(
      await api('post', '/roles', owner).send({
        code,
        name: 'Customer Reader',
        baseRoleKey: 'MANAGER',
        permissions: ['customers:read'],
      }),
      201,
    );
    const reader = await member(owner, code);
    assertStatus(
      await api('post', '/customers', owner).send({
        displayName: 'Contact Search',
        phone: '+2348123456780',
      }),
      201,
    );
    const search = { search: '+2348123456780' };
    const hidden = assertStatus(
      await api('get', '/customers', reader).query(search),
      200,
    );
    expect(hidden).toEqual({
      data: [],
      page: { page: 1, pageSize: 25, totalRecords: 0, totalPages: 1 },
    });
  });

  it.each([
    '/branches',
    '/departments',
    '/staff',
    '/staff/invitations',
    '/roles',
    '/items',
    '/suppliers',
    '/customers',
  ])(
    'TEST-ADM-PAGE-005 combines documented filters and case-insensitive search at %s',
    async (path) => {
      const fresh = await tenant();
      const get = (query: Record<string, string>) =>
        api('get', path, fresh).query(query);
      const queries: Record<string, Record<string, string>> = {
        '/branches': { status: 'ACTIVE', search: 'mAiN bAkErY' },
        '/departments': {
          status: 'ACTIVE',
          branchId: fresh.branchId,
          search: 'rEc',
        },
        '/staff': {
          status: 'ACTIVE',
          roleKey: 'MANAGER',
          branchId: fresh.branchId,
          search: 'rEaDiNeSs sTaFf',
        },
        '/staff/invitations': { status: 'PENDING', search: 'pAgE-iNvItEe' },
        '/roles': { status: 'ACTIVE', search: 'dIsPaTcH' },
        '/items': {
          status: 'ACTIVE',
          itemType: 'RAW_MATERIAL',
          category: 'Dry Goods',
          search: 'fIlTeReD',
        },
        '/suppliers': { status: 'ACTIVE', search: 'fIlTeReD sUpPlIeR' },
        '/customers': { status: 'ACTIVE', search: 'fIlTeReD cUsToMeR' },
      };
      if (path === '/staff') await member(fresh, 'MANAGER');
      if (path === '/staff/invitations')
        assertStatus(
          await api('post', '/staff', fresh)
            .set('Idempotency-Key', 'page-invite')
            .send({
              email: 'page-invitee@cadence.test',
              displayName: 'Page-invitee',
              roleKey: 'MANAGER',
              branchIds: [fresh.branchId],
              departmentIds: [fresh.departmentId],
            }),
          202,
        );
      if (path === '/items') await seedItems(fresh.tenantId, 1, 'Filtered');
      if (path === '/suppliers')
        assertStatus(
          await api('post', path, fresh).send({ name: 'Filtered Supplier' }),
          201,
        );
      if (path === '/customers')
        assertStatus(
          await api('post', path, fresh).send({
            displayName: 'Filtered Customer',
          }),
          201,
        );
      const query = queries[path]!;
      const result = assertStatus(await get(query), 200);
      expect(result).toMatchObject({ page: { totalRecords: 1 } });
      expect(result.data).toHaveLength(1);
      assertAbsentKeys(result, /^(tokenHash|flw.*|password)$/i);
      const empty = assertStatus(
        await get({ ...query, search: 'zzzz-no-match' }),
        200,
      );
      expect(empty).toMatchObject({ page: { totalRecords: 0 } });
      expect(empty.data).toEqual([]);
    },
  );

  it('TEST-ADM-PAGE-006 matches the independent count across varied sizes, filters and pages', async () => {
    const fresh = await tenant();
    await seedItems(fresh.tenantId, 73, 'Property');
    for (const search of ['property', 'Flour 2', 'absent']) {
      for (const status of ['ACTIVE', 'INACTIVE']) {
        const expected = (
          await db.query<{ id: string }>(
            'SELECT id FROM catalog_items WHERE tenant_id = $1 AND status = $2 AND name ILIKE $3',
            [fresh.tenantId, status, `%${search}%`],
          )
        ).rows
          .map(({ id }) => id)
          .sort();
        for (const pageSize of [3, 11, 25]) {
          const totalPages = Math.max(1, Math.ceil(expected.length / pageSize));
          const ids: string[] = [];
          for (let page = 1; page <= totalPages; page++) {
            const response = assertStatus(
              await api('get', '/items', fresh).query({
                search,
                status,
                pageSize,
                page,
              }),
              200,
            );
            expect(response.page).toEqual({
              page,
              pageSize,
              totalPages,
              totalRecords: expected.length,
            });
            ids.push(...response.data.map(({ id }: { id: string }) => id));
          }
          expect(ids.sort()).toEqual(expected);
        }
      }
    }
  });

  it.each(['/audit-events', '/subscriptions/invoices'])(
    'TEST-ADM-PAGE-007 traverses stable keyset pages at %s',
    async (path) => {
      const fresh = await tenant();
      let ids: string[];
      if (path === '/audit-events') {
        const existing = await db.query<{ id: string }>(
          'SELECT id FROM audit_events WHERE tenant_id = $1',
          [fresh.tenantId],
        );
        const inserted = await db.query<{ id: string }>(
          `INSERT INTO audit_events (tenant_id, actor_auth_user_id, actor_membership_id, action, subject_type, subject_id, request_id, created_at)
         SELECT $1,$2,$3,'role:update','role', n::text, 'cursor-' || n, '2025-01-01T00:00:00Z'
         FROM generate_series(1,$4) n RETURNING id`,
          [
            fresh.tenantId,
            fresh.userId,
            fresh.membershipId,
            25 - existing.rows.length,
          ],
        );
        ids = [...existing.rows, ...inserted.rows].map(({ id }) => id);
      } else {
        const plan = await setPlan(db, fresh.tenantId);
        const inserted = await db.query<{ id: string }>(
          `INSERT INTO subscription_invoices (tenant_id, plan_id, invoice_number, amount, currency, tx_ref, created_at)
         SELECT $1,$2,$1::uuid::text || '-' || n, 100, 'NGN',$1::uuid::text || '-tx-' || n, '2025-01-01T00:00:00Z'
         FROM generate_series(1,25) n RETURNING id`,
          [fresh.tenantId, plan.id],
        );
        ids = inserted.rows.map(({ id }) => id);
      }
      let cursor: string | null = null;
      const seen: string[] = [];
      for (const count of [10, 10, 5]) {
        const response: {
          data: { id: string }[];
          page: { nextCursor: string | null };
        } = assertStatus(
          await api('get', path, fresh).query({
            limit: 10,
            ...(cursor ? { cursor } : {}),
          }),
          200,
        );
        expect(response.data).toHaveLength(count);
        seen.push(...response.data.map(({ id }) => id));
        cursor = response.page.nextCursor;
        if (count === 10) expect(cursor).toEqual(expect.any(String));
      }
      expect(cursor).toBeNull();
      expect(seen.sort()).toEqual(ids.sort());
      expect(
        assertStatus(await api('get', path, fresh).query({ limit: 50 }), 200)
          .data,
      ).toHaveLength(25);
      assertStatus(
        await api('get', path, fresh).query({ cursor: 'not-a-cursor' }),
        400,
        'VALIDATION_FAILED',
      );
    },
  );

  it('TEST-ADM-PAGE-008 uses the composite item index under the runtime role', async () => {
    const fresh = await tenant();
    await seedItems(fresh.tenantId, 10_000, 'Plan');
    await db.query('ANALYZE catalog_items');
    const { Client } = await import('pg');
    const connection = new Client({
      connectionString: process.env.DATABASE_URL,
    });
    await connection.connect();
    try {
      await connection.query('BEGIN');
      await connection.query(
        "SELECT set_config('app.current_tenant_id', $1, true)",
        [fresh.tenantId],
      );
      const result = await connection.query(
        `EXPLAIN (FORMAT JSON) SELECT id, created_at FROM catalog_items
         WHERE tenant_id = $1 AND status = 'ACTIVE' ORDER BY created_at, id LIMIT 25`,
        [fresh.tenantId],
      );
      const plan = JSON.stringify(result.rows[0]);
      expect(plan).not.toContain('Seq Scan');
      const indexes = await db.query<{ indexname: string }>(
        "SELECT indexname FROM pg_indexes WHERE tablename = 'catalog_items' AND indexdef LIKE '%(tenant_id, status, created_at, id)%'",
      );
      expect(
        indexes.rows.some(({ indexname }) => plan.includes(indexname)),
      ).toBe(true);
    } finally {
      await connection.end();
    }
  });
});
