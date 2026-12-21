/**
 * @file TEST-OPW-PRD-001..005, TEST-OPW-TRF-001..006 and TEST-OPW-INC-001..002.
 */
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AuditService } from '../../src/audit/audit.service.js';
import { assertAbsentKeys, assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Actor, type Operating } from './fixtures.js';

describe('Production and transfer acceptance', () => {
  const {
    api,
    db,
    service,
    setup,
    actor,
    addDepartment,
    balance,
    ledgerMismatches,
    post,
    audit,
  } = operatingApp();
  let op: Operating;
  let supervisor: Actor;
  let dispatcher: Actor;
  let manager: Actor;
  let reception: Actor;

  const stock = async (target: Operating, flour = '100', sugar = '10') =>
    assertStatus(
      await post('/procurement/receipts', target.owner, {
        supplierId: target.supplierId,
        departmentId: target.departments.store,
        supplierReference: randomUUID(),
        receivedOn: '2026-12-10',
        lines: [
          { itemId: target.items.flour, quantity: flour, unitCost: '1' },
          { itemId: target.items.sugar, quantity: sugar, unitCost: '1' },
        ],
      }),
      201,
    );

  beforeAll(async () => {
    op = await setup();
    await stock(op, '1000', '100');
    supervisor = await actor(op, 'PRODUCTION_SUPERVISOR', [
      op.departments.production,
    ]);
    dispatcher = await actor(op, 'DISPATCH_OFFICER', [op.departments.dispatch]);
    manager = await actor(op, 'MANAGER', []);
    reception = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
  });

  const batchBody = (patch: object = {}, target = () => op) => ({
    departmentId: target().departments.production,
    sourceDepartmentId: target().departments.store,
    destinationDepartmentId: target().departments.dispatch,
    materials: [
      { itemId: target().items.flour, quantity: '25' },
      { itemId: target().items.sugar, quantity: '2' },
    ],
    outputs: [
      { itemId: target().items.loaf, quantity: '48', expectedQuantity: '50' },
    ],
    waste: [] as object[],
    ...patch,
  });
  const record = (
    body: object = batchBody(),
    who: Actor = supervisor,
    key?: string,
  ) => post('/production/batches', who, body, key);
  const batch = async (patch: object = {}) =>
    assertStatus(await record(batchBody(patch)), 201);
  const count = async (table: string) =>
    Number(
      (
        await db.query(`SELECT count(*) FROM ${table} WHERE tenant_id = $1`, [
          op.owner.tenantId,
        ])
      ).rows[0].count,
    );
  const flourAt = () => balance(op, op.departments.store, op.items.flour);
  const loavesAt = () => balance(op, op.departments.dispatch, op.items.loaf);
  const snapshot = async () => ({
    batches: await count('production_batches'),
    transfers: await count('stock_transfers'),
    movements: await count('inventory_movements'),
    flour: await flourAt(),
  });

  describe('TEST-OPW-PRD-001 batch posting', () => {
    it('consumes materials, records waste, yield and a pending transfer in one step', async () => {
      const flour = Number(await flourAt());
      const loaves = await loavesAt();
      const result = await batch({
        waste: [
          { itemId: op.items.flour, quantity: '0.5', reason: 'SPOILED' },
          {
            itemId: op.items.loaf,
            quantity: '2',
            reason: 'BURNT',
            note: 'Oven 2',
          },
        ],
      });
      expect(result).toMatchObject({
        number: expect.stringMatching(/^BAT-/),
        status: 'POSTED',
        shiftId: null,
        transfer: { status: 'PENDING', number: expect.stringMatching(/^TRF-/) },
      });
      expect(result.outputs[0]).toMatchObject({
        quantity: '48.0000',
        expectedQuantity: '50.0000',
        yieldVariance: '-2.0000',
        yieldVariancePercent: '-4.0000',
      });
      // 25 consumed and 0.5 raw waste leave the store; finished waste moves nothing.
      expect(Number(await flourAt())).toBe(flour - 25.5);
      expect(await loavesAt()).toBe(loaves);
      const { rows } = await db.query(
        'SELECT movement_type, quantity_delta FROM inventory_movements WHERE source_id = $1 ORDER BY movement_type, quantity_delta',
        [result.id],
      );
      expect(rows.map((r) => r.movement_type)).toEqual([
        'PRODUCTION_CONSUMPTION',
        'PRODUCTION_CONSUMPTION',
        'PRODUCTION_WASTE',
      ]);
      expect(
        await audit(op.owner, 'production_batch:create', result.id),
      ).toMatchObject({ transferNumber: result.transfer.number });
      expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
    });

    it('records output without an expectation, with no yield figures', async () => {
      const result = await batch({
        outputs: [{ itemId: op.items.loaf, quantity: '10' }],
      });
      expect(result.outputs[0]).toMatchObject({
        expectedQuantity: null,
        yieldVariance: null,
        yieldVariancePercent: null,
      });
    });

    it('rounds a repeating yield percentage to four places', async () => {
      const result = await batch({
        outputs: [
          { itemId: op.items.loaf, quantity: '2', expectedQuantity: '3' },
        ],
      });
      expect(result.outputs[0].yieldVariancePercent).toBe('-33.3333');
    });

    it('is posted once per idempotency key', async () => {
      const key = randomUUID();
      const first = assertStatus(
        await record(batchBody(), supervisor, key),
        201,
      );
      const before = await snapshot();
      const again = assertStatus(
        await record(batchBody(), supervisor, key),
        201,
      );
      expect(again.id).toBe(first.id);
      expect(await snapshot()).toEqual(before);
    });
  });

  describe('TEST-OPW-PRD-002 insufficient material', () => {
    it('names the short items only and writes nothing', async () => {
      const before = await snapshot();
      const body = assertStatus(
        await record(
          batchBody({
            materials: [{ itemId: op.items.flour, quantity: '999999' }],
          }),
        ),
        409,
        'STOCK_INSUFFICIENT',
      );
      expect(body.details).toEqual({ itemIds: [op.items.flour] });
      expect(await snapshot()).toEqual(before);
    });

    it('counts consumption and waste of one item together', async () => {
      const fresh = await setup();
      await stock(fresh, '10', '1');
      const body = batchBody(
        {
          materials: [{ itemId: fresh.items.flour, quantity: '8' }],
          waste: [
            { itemId: fresh.items.flour, quantity: '3', reason: 'SPOILED' },
          ],
        },
        () => fresh,
      );
      assertStatus(
        await post('/production/batches', fresh.owner, body),
        409,
        'STOCK_INSUFFICIENT',
      );
      expect(
        await balance(fresh, fresh.departments.store, fresh.items.flour),
      ).toBe('10.0000');
    });
  });

  describe('TEST-OPW-PRD-003 rules', () => {
    it.each([
      [
        'a source that is not a store',
        () => ({ sourceDepartmentId: op.departments.production }),
        422,
      ],
      [
        'a destination that is not dispatch',
        () => ({ destinationDepartmentId: op.departments.store }),
        422,
      ],
      [
        'a production department of the wrong type',
        () => ({ departmentId: op.departments.store }),
        422,
      ],
      [
        'a raw item as output',
        () => ({ outputs: [{ itemId: op.items.flour, quantity: '1' }] }),
        400,
      ],
      [
        'a finished item as material',
        () => ({ materials: [{ itemId: op.items.loaf, quantity: '1' }] }),
        400,
      ],
      [
        'a fractional loaf',
        () => ({ outputs: [{ itemId: op.items.loaf, quantity: '1.5' }] }),
        400,
      ],
      [
        'a zero expectation',
        () => ({
          outputs: [
            { itemId: op.items.loaf, quantity: '1', expectedQuantity: '0' },
          ],
        }),
        400,
      ],
      ['no materials', () => ({ materials: [] }), 400],
      ['no outputs', () => ({ outputs: [] }), 400],
      [
        'a repeated material',
        () => ({
          materials: [
            { itemId: op.items.flour, quantity: '1' },
            { itemId: op.items.flour, quantity: '1' },
          ],
        }),
        400,
      ],
      [
        'a repeated output',
        () => ({
          outputs: [
            { itemId: op.items.loaf, quantity: '1' },
            { itemId: op.items.loaf, quantity: '1' },
          ],
        }),
        400,
      ],
      [
        'an unknown waste reason',
        () => ({
          waste: [{ itemId: op.items.flour, quantity: '1', reason: 'EATEN' }],
        }),
        400,
      ],
      [
        'an unknown item',
        () => ({ materials: [{ itemId: randomUUID(), quantity: '1' }] }),
        400,
      ],
    ])('rejects %s', async (_name, patch, status) => {
      const before = await snapshot();
      assertStatus(await record(batchBody(patch())), status);
      expect(await snapshot()).toEqual(before);
    });

    it('requires the destination to be in the production branch', async () => {
      const branch = assertStatus(
        await api('post', '/branches', op.owner).send({
          name: 'Second',
          code: 'TWO',
        }),
        201,
      );
      const remote = assertStatus(
        await api('post', '/departments', op.owner).send({
          branchId: branch.id,
          name: 'Far',
          code: 'FAR',
          type: 'DISPATCH',
        }),
        201,
      );
      assertStatus(
        await record(
          batchBody({ destinationDepartmentId: remote.id }),
          op.owner as unknown as Actor,
        ),
        422,
        'LOCATION_INVALID',
      );
    });

    it('only lets a supervisor record for their own production line', async () => {
      const line2 = await addDepartment(op, 'PRODUCTION', 'LINE2');
      assertStatus(
        await record(batchBody({ departmentId: line2 })),
        403,
        'SCOPE_FORBIDDEN',
      );
      assertStatus(await record(batchBody(), reception), 403);
      assertStatus(await record(batchBody(), dispatcher), 403);
    });
  });

  describe('TEST-OPW-PRD-004 reads carry no money', () => {
    it('returns batches and options without prices or costs', async () => {
      await batch();
      const list = assertStatus(
        await api('get', '/production/batches', supervisor),
        200,
      );
      expect(list.data.length).toBeGreaterThan(0);
      assertAbsentKeys(
        list,
        /amount|price|cost|total(?!Records|Pages)|tender|currency/i,
      );
      const options = assertStatus(
        await api('get', '/production/options', supervisor),
        200,
      );
      assertAbsentKeys(options, /amount|price|cost|currency/i);
      expect(
        options.materials.map((i: { name: string }) => i.name).sort(),
      ).toEqual(['Eggs', 'Flour', 'Sugar']);
      expect(options.products.map((i: { name: string }) => i.name)).toEqual([
        'Family Loaf',
      ]);
      expect(options.stores.map((d: { id: string }) => d.id)).toContain(
        op.departments.store,
      );
      expect(options.dispatch.map((d: { id: string }) => d.id)).toContain(
        op.departments.dispatch,
      );
    });

    it('limits a supervisor to their own batches by department', async () => {
      const outsider = await actor(op, 'PRODUCTION_SUPERVISOR', [
        await addDepartment(op, 'PRODUCTION', 'LINE3'),
      ]);
      const list = assertStatus(
        await api('get', '/production/batches', outsider),
        200,
      );
      expect(list.page.totalRecords).toBe(0);
      assertStatus(await api('get', '/production/options', reception), 403);
      assertStatus(await api('get', '/production/batches', dispatcher), 403);
    });
  });

  const pending = async (who: Actor = dispatcher) =>
    assertStatus(await api('get', '/transfers/pending', who), 200).data as {
      id: string;
      lines: { id: string; itemId: string }[];
    }[];
  const accept = (
    transferId: string,
    lines: object[],
    extra: object = {},
    who: Actor = dispatcher,
    key?: string,
  ) => post(`/transfers/${transferId}/accept`, who, { lines, ...extra }, key);
  const submitted = async (quantity = '48') => {
    const result = await batch({
      outputs: [{ itemId: op.items.loaf, quantity }],
    });
    const transfer = (await pending()).find(
      (t) => t.id === result.transfer.id,
    )!;
    return {
      batchId: result.id as string,
      id: transfer.id,
      lineId: transfer.lines[0]!.id,
    };
  };

  describe('TEST-OPW-PRD-005 batch reversal', () => {
    const reverse = (id: string, who: Actor = manager) =>
      post(`/production/batches/${id}/reverse`, who, { reason: 'Wrong entry' });

    it('returns materials and cancels a pending transfer', async () => {
      const flour = Number(await flourAt());
      const result = await batch({
        waste: [{ itemId: op.items.flour, quantity: '1', reason: 'DROPPED' }],
      });
      const reversed = assertStatus(await reverse(result.id), 201);
      expect(reversed).toMatchObject({
        status: 'REVERSED',
        reversalReason: 'Wrong entry',
        transfer: { status: 'CANCELLED' },
      });
      expect(Number(await flourAt())).toBe(flour);
      expect((await pending()).some((t) => t.id === result.transfer.id)).toBe(
        false,
      );
      assertStatus(await reverse(result.id), 409, 'INVALID_STATUS_TRANSITION');
      expect(await ledgerMismatches(op.owner.tenantId)).toEqual([]);
      await audit(op.owner, 'production_batch:reverse', result.id);
    });

    it('is refused once Dispatch has accepted', async () => {
      const t = await submitted();
      assertStatus(
        await accept(t.id, [{ lineId: t.lineId, acceptedQuantity: '48' }]),
        201,
      );
      assertStatus(await reverse(t.batchId), 409, 'INVALID_STATUS_TRANSITION');
    });

    it('is not available to the supervisor who entered it', async () => {
      const result = await batch();
      assertStatus(await reverse(result.id, supervisor), 403);
    });
  });

  describe('TEST-OPW-TRF-001 pending list', () => {
    it('shows items to count but not the quantities sent', async () => {
      const t = await submitted();
      const list = await pending();
      const row = list.find((x) => x.id === t.id)!;
      expect(row.lines[0]).toMatchObject({
        itemName: 'Family Loaf',
        uom: 'EACH',
      });
      assertAbsentKeys(
        row,
        /submitted|accepted|discrepancy|amount|price|cost/i,
      );
    });

    it('is visible only to the destination department', async () => {
      await submitted();
      const other = await actor(op, 'DISPATCH_OFFICER', [
        await addDepartment(op, 'DISPATCH', 'DISP2'),
      ]);
      expect(await pending(other)).toEqual([]);
      expect(await pending(supervisor)).toEqual([]);
      assertStatus(await api('get', '/transfers/pending', reception), 403);
      expect((await pending(manager)).length).toBeGreaterThan(0);
    });
  });

  describe('TEST-OPW-TRF-002 exact count', () => {
    it('adds the stock and raises no incident', async () => {
      const t = await submitted();
      const before = Number(await loavesAt());
      const incidents = await count('incidents');
      const result = assertStatus(
        await accept(t.id, [{ lineId: t.lineId, acceptedQuantity: '48' }]),
        201,
      );
      expect(result).toMatchObject({ status: 'ACCEPTED' });
      expect(result.lines[0]).toMatchObject({
        submittedQuantity: '48.0000',
        acceptedQuantity: '48.0000',
        discrepancyQuantity: '0.0000',
      });
      expect(Number(await loavesAt())).toBe(before + 48);
      expect(await count('incidents')).toBe(incidents);
      expect(await audit(op.owner, 'transfer:accept', t.id)).toMatchObject({
        status: 'ACCEPTED',
      });
    });
  });

  describe('TEST-OPW-TRF-003 discrepancy', () => {
    it('asks for a reason, locks the first count, then records the incident', async () => {
      const t = await submitted();
      const before = Number(await loavesAt());
      const line = (q: string) => [{ lineId: t.lineId, acceptedQuantity: q }];
      assertStatus(
        await accept(t.id, line('47')),
        409,
        'DISCREPANCY_REASON_REQUIRED',
      );
      expect(Number(await loavesAt())).toBe(before);
      // The count cannot now be changed to probe for the sent quantity.
      assertStatus(
        await accept(t.id, line('48'), { reason: 'recounted' }),
        409,
        'CONFLICT',
      );
      assertStatus(
        await accept(t.id, line('46'), { reason: 'recounted' }),
        409,
        'CONFLICT',
      );
      const result = assertStatus(
        await accept(t.id, line('47'), { reason: 'One crushed' }),
        201,
      );
      expect(result).toMatchObject({
        status: 'ACCEPTED_WITH_DISCREPANCY',
        discrepancyReason: 'One crushed',
      });
      expect(result.lines[0].discrepancyQuantity).toBe('-1.0000');
      expect(Number(await loavesAt())).toBe(before + 47);
      const { rows } = await db.query(
        'SELECT type, status, summary FROM incidents WHERE subject_id = $1',
        [t.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        type: 'TRANSFER_DISCREPANCY',
        status: 'OPEN',
      });
    });

    it('records the discrepancy directly when the reason is given at once', async () => {
      const t = await submitted();
      const result = assertStatus(
        await accept(t.id, [{ lineId: t.lineId, acceptedQuantity: '0' }], {
          reason: 'All burnt',
        }),
        201,
      );
      expect(result.status).toBe('ACCEPTED_WITH_DISCREPANCY');
      const { rows } = await db.query(
        'SELECT * FROM inventory_movements WHERE source_id = $1',
        [t.id],
      );
      expect(rows).toEqual([]);
    });

    it('counts an over-delivery as a discrepancy too', async () => {
      const t = await submitted();
      assertStatus(
        await accept(t.id, [{ lineId: t.lineId, acceptedQuantity: '49' }], {
          reason: 'Extra loaf',
        }),
        201,
      );
    });
  });

  describe('TEST-OPW-TRF-004 dispute threshold', () => {
    it('keeps the record but raises no incident within the threshold', async () => {
      const fresh = await setup();
      await stock(fresh);
      await db.query(
        `UPDATE tenants SET settings = jsonb_set(settings, '{operations}', '{"thresholds":{"transferDisputeQty":"2"}}', true) WHERE id = $1`,
        [fresh.owner.tenantId],
      );
      const made = assertStatus(
        await post(
          '/production/batches',
          fresh.owner,
          batchBody({}, () => fresh),
        ),
        201,
      );
      const list = assertStatus(
        await api('get', '/transfers/pending', fresh.owner),
        200,
      ).data;
      const lineId = list[0].lines[0].id;
      const result = assertStatus(
        await post(`/transfers/${made.transfer.id}/accept`, fresh.owner, {
          lines: [{ lineId, acceptedQuantity: '46' }],
          reason: 'short',
        }),
        201,
      );
      expect(result.status).toBe('ACCEPTED_WITH_DISCREPANCY');
      expect(
        (
          await db.query('SELECT * FROM incidents WHERE tenant_id = $1', [
            fresh.owner.tenantId,
          ])
        ).rows,
      ).toEqual([]);
    });
  });

  describe('TEST-OPW-TRF-005 lines must match', () => {
    it.each([
      ['no lines', () => []],
      [
        'an extra line',
        (id: string) => [
          { lineId: id, acceptedQuantity: '48' },
          { lineId: randomUUID(), acceptedQuantity: '1' },
        ],
      ],
      [
        'a different line',
        () => [{ lineId: randomUUID(), acceptedQuantity: '48' }],
      ],
      [
        'a repeated line',
        (id: string) => [
          { lineId: id, acceptedQuantity: '24' },
          { lineId: id, acceptedQuantity: '24' },
        ],
      ],
      [
        'a negative count',
        (id: string) => [{ lineId: id, acceptedQuantity: '-1' }],
      ],
      [
        'a fractional loaf',
        (id: string) => [{ lineId: id, acceptedQuantity: '1.5' }],
      ],
    ])('rejects %s', async (_name, lines) => {
      const t = await submitted();
      assertStatus(
        await accept(t.id, lines(t.lineId)),
        400,
        'VALIDATION_FAILED',
      );
    });

    it('rejects an unknown transfer and an officer of another department', async () => {
      assertStatus(
        await accept(randomUUID(), [
          { lineId: randomUUID(), acceptedQuantity: '1' },
        ]),
        404,
      );
      const t = await submitted();
      const other = await actor(op, 'DISPATCH_OFFICER', [
        await addDepartment(op, 'DISPATCH', 'DISP3'),
      ]);
      assertStatus(
        await accept(
          t.id,
          [{ lineId: t.lineId, acceptedQuantity: '48' }],
          {},
          other,
        ),
        403,
        'SCOPE_FORBIDDEN',
      );
      assertStatus(
        await accept(
          t.id,
          [{ lineId: t.lineId, acceptedQuantity: '48' }],
          {},
          supervisor,
        ),
        403,
      );
    });
  });

  describe('TEST-OPW-TRF-006 concurrency', () => {
    it('applies exactly one of two simultaneous acceptances', async () => {
      const t = await submitted();
      const before = Number(await loavesAt());
      const line = [{ lineId: t.lineId, acceptedQuantity: '48' }];
      const second = await actor(op, 'DISPATCH_OFFICER', [
        op.departments.dispatch,
      ]);
      const results = await Promise.all([
        accept(t.id, line),
        accept(t.id, line, {}, second),
      ]);
      expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
        201, 409,
      ]);
      expect(Number(await loavesAt())).toBe(before + 48);
    });

    it('replays a retry with the same key', async () => {
      const t = await submitted();
      const before = Number(await loavesAt());
      const key = randomUUID();
      const line = [{ lineId: t.lineId, acceptedQuantity: '48' }];
      const first = assertStatus(
        await accept(t.id, line, {}, dispatcher, key),
        201,
      );
      const again = assertStatus(
        await accept(t.id, line, {}, dispatcher, key),
        201,
      );
      expect(again).toEqual(first);
      expect(Number(await loavesAt())).toBe(before + 48);
    });
  });

  describe('TEST-OPW-INC-001 incident list', () => {
    it('is readable by managers only and cannot be changed', async () => {
      const t = await submitted();
      assertStatus(
        await accept(t.id, [{ lineId: t.lineId, acceptedQuantity: '40' }], {
          reason: 'short',
        }),
        201,
      );
      const list = assertStatus(await api('get', '/incidents', manager), 200);
      const incident = list.data.find(
        (i: { subjectId: string }) => i.subjectId === t.id,
      );
      expect(incident).toMatchObject({
        type: 'TRANSFER_DISCREPANCY',
        severity: expect.any(String),
        status: 'OPEN',
      });
      assertStatus(await api('get', '/incidents', supervisor), 403);
      assertStatus(await api('get', '/incidents', dispatcher), 403);
      assertStatus(
        await api('patch', `/incidents/${incident.id}`, manager).send({}),
        404,
      );
      assertStatus(
        await api('delete', `/incidents/${incident.id}`, manager),
        404,
      );
    });
  });

  describe('TEST-OPW-INC-002 atomicity', () => {
    it('rolls back the incident, the stock and the status together', async () => {
      const t = await submitted();
      const before = {
        loaves: await loavesAt(),
        incidents: await count('incidents'),
      };
      const spy = vi
        .spyOn(service(AuditService), 'log')
        .mockRejectedValueOnce(new Error('boom'));
      try {
        assertStatus(
          await accept(t.id, [{ lineId: t.lineId, acceptedQuantity: '1' }], {
            reason: 'x',
          }),
          500,
        );
      } finally {
        spy.mockRestore();
      }
      expect({
        loaves: await loavesAt(),
        incidents: await count('incidents'),
      }).toEqual(before);
      expect((await pending()).some((x) => x.id === t.id)).toBe(true);
      assertStatus(
        await accept(t.id, [{ lineId: t.lineId, acceptedQuantity: '48' }]),
        201,
      );
    });
  });
});
