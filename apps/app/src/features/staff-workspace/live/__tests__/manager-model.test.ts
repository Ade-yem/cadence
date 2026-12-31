/** @file The Manager's pure rules: purchase lines, order state, money, incidents, handovers, slots. */
import { describe, expect, it } from 'vitest';
import {
  INCIDENT_FILTERS,
  checkCosts,
  dueText,
  goodsText,
  handoverResult,
  incidentText,
  moneyAmount,
  moneyText,
  orderStatus,
  stillToCome,
  times,
} from '../manager/model';
import { nextSlot, restOfWeek, slotHours, slotNow } from '../slots';
import { handover, incident, movement, orderLine, purchaseOrder } from './manager-fixtures';

const ITEMS = [
  { id: 'flour', name: 'Flour', uom: 'KILOGRAM' },
  { id: 'eggs', name: 'Eggs', uom: 'EACH' },
];
const row = (itemId: string, quantity: string, unitCost: string) => ({
  itemId,
  quantity,
  unitCost,
});

describe('checkCosts', () => {
  it('adds lines up exactly, without floats', () => {
    const form = checkCosts([row('flour', '0.1', '0.1'), row('eggs', '3', '0.2')], ITEMS);
    expect(form.lines.map((l) => l.amount)).toEqual(['0.0100', '0.6000']);
    expect(form.total).toBe('0.6100');
    expect(form.ok).toBe(true);
  });
  it('rounds half up at four places, as the server does', () => {
    expect(times('0.5', '0.0001')).toBe('0.0001');
    expect(times('0.4', '0.0001')).toBe('0.0000');
  });
  it.each([
    ['flour', '0'],
    ['flour', '-1'],
    ['flour', '1.00001'],
    ['flour', 'abc'],
    ['flour', ''],
    ['eggs', '1.5'],
  ])('refuses %s × "%s"', (itemId, quantity) => {
    const form = checkCosts([row(itemId, quantity, '10')], ITEMS);
    expect(form.ok).toBe(false);
    expect(form.lines[0]!.errors.quantity).toBeTruthy();
    expect(form.total).toBeNull();
  });
  it('refuses a repeated material, a missing one, no cost and no lines', () => {
    const twice = checkCosts([row('flour', '1', '1'), row('flour', '2', '1')], ITEMS);
    expect(twice.lines[1]!.errors.item).toBe('This is already above');
    expect(twice.ok).toBe(false);
    expect(checkCosts([row('', '1', '1')], ITEMS).lines[0]!.errors.item).toBe('Choose a material');
    expect(checkCosts([row('flour', '1', '')], ITEMS).lines[0]!.errors.unitCost).toBeTruthy();
    expect(checkCosts([], ITEMS).ok).toBe(false);
  });
  it('against an order, takes 0 but not more than is still to come, nor nothing at all', () => {
    const left = { flour: '40.0000', eggs: '12.0000' };
    expect(checkCosts([row('flour', '40', '1'), row('eggs', '0', '1')], ITEMS, left).ok).toBe(true);
    const over = checkCosts([row('flour', '41', '1')], ITEMS, left);
    expect(over.lines[0]!.errors.quantity).toBe('Only 40 kg is still to come');
    expect(checkCosts([row('flour', '0', '1')], ITEMS, left).ok).toBe(false);
  });
});

describe('orders', () => {
  it('never says a supplier owes less than nothing', () => {
    expect(stillToCome({ orderedQuantity: '10.0000', receivedQuantity: '12.0000' })).toBe('0.0000');
  });
  it('says what is left when only one line is', () => {
    const lines = [
      orderLine({ receivedQuantity: '60.0000' }),
      orderLine({ id: 'l2', receivedQuantity: '100.0000' }),
    ];
    expect(orderStatus(purchaseOrder({ status: 'PARTIALLY_RECEIVED', lines })).text).toBe(
      '40 kg still to come'
    );
  });
  it('reads a due date against today', () => {
    expect(dueText('2026-12-21', '2026-12-22').tone).toBe('problem');
    expect(dueText('2026-12-22', '2026-12-22').text).toBe('Due today');
    expect(dueText('2026-12-23', '2026-12-22').tone).toBe('neutral');
    expect(dueText(null).text).toBe('No date');
  });
  it('names two goods, then counts the rest', () => {
    const line = (itemName: string) => ({ itemName, uom: 'KILOGRAM', quantity: '5.0000' });
    expect(goodsText([line('Flour'), line('Sugar')])).toBe('5 kg Flour, 5 kg Sugar');
    expect(goodsText([line('Flour'), line('Sugar'), line('Salt')])).toBe('5 kg Flour and 2 more');
  });
});

describe('money', () => {
  it('signs only money that counts', () => {
    expect(moneyAmount(movement())).toBe('−₦4,500.00');
    expect(moneyAmount(movement({ source: 'ORDER', amount: '500.0000' }))).toBe('+₦500.00');
    expect(moneyAmount(movement({ status: 'PENDING_APPROVAL' }))).toBe('₦4,500.00');
    expect(moneyAmount(movement({ status: 'REJECTED' }))).toBe('₦4,500.00');
    expect(moneyAmount(movement({ source: 'HANDOVER' }))).toBe('₦4,500.00');
  });
  it('says what happened and who did it', () => {
    expect(moneyText(movement({ status: 'PENDING_APPROVAL' })).detail).toMatch(
      /asked by Adeola\. Not counted yet/
    );
    expect(moneyText(movement({ source: 'HANDOVER', party: 'Adeyinka' }))).toEqual({
      title: 'Cash given to Adeyinka',
      detail: 'From Reception, by Adeola. Not income or spending',
    });
    expect(moneyText(movement({ reversal: true })).title).toBe('Taken back: Diesel for the van');
  });
});

describe('incidents', () => {
  it('names one difference and lists several', () => {
    expect(incidentText(incident())).toEqual({
      title: 'Family Loaf 2 short',
      figures: 'BAT-000001: sent 150, counted 148',
    });
    const [line] = incident().lines;
    const two = incident({ lines: [line!, { ...line!, itemId: 'pie', label: 'Meat Pie' }] });
    expect(incidentText(two).title).toBe('2 items did not match');
  });
  it('explains a customer over their limit', () => {
    const over = incident({
      type: 'DEBT_CEILING_BREACH',
      lines: [],
      number: 'ORD-000009',
      customerName: 'Ade Stores',
      summary: { balance: '60000.0000', creditCeiling: '50000.0000' },
    });
    expect(incidentText(over)).toEqual({
      title: 'Ade Stores went over the credit limit',
      figures: 'ORD-000009: owes ₦60,000.00, limit ₦50,000.00',
    });
  });
  it('filters by where it came from, covering both kinds of shift count', () => {
    expect(INCIDENT_FILTERS.find((f) => f.label === 'Shift count')!.value).toBe(
      'SHIFT_DIFFERENCE,OPENING_DIFFERENCE'
    );
  });
});

describe('handovers', () => {
  it('says matched, the one difference, or how many', () => {
    const [cash] = handover().lines;
    expect(handoverResult({ lines: [{ ...cash!, variance: '0.0000' }] }).text).toBe('Matched');
    expect(handoverResult(handover()).text).toBe('Cash ₦500.00 short');
    expect(handoverResult({ lines: [cash!, cash!] }).text).toBe('2 differences');
  });
});

describe('slots', () => {
  const at = (hour: number, minute = 0) => new Date(2026, 11, 22, hour, minute);
  it('finds the next shift to start', () => {
    expect(nextSlot(at(5))).toEqual({ date: '2026-12-22', slot: 'MORNING' });
    expect(nextSlot(at(7))).toEqual({ date: '2026-12-22', slot: 'EVENING' });
    expect(nextSlot(at(23))).toEqual({ date: '2026-12-23', slot: 'MORNING' });
  });
  it('knows which slot is running', () => {
    expect(slotNow(at(6))).toBe('MORNING');
    expect(slotNow(at(18))).toBe('EVENING');
    expect(slotHours('MORNING')).toBe('7:00 am to 5:00 pm');
  });
  it('repeats to Saturday, never into the next week', () => {
    // 22 December 2026 is a Tuesday.
    expect(restOfWeek('2026-12-22')).toEqual([
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
    ]);
    expect(restOfWeek('2026-12-26')).toEqual(['2026-12-26']);
    expect(restOfWeek('2026-12-27')).toEqual(['2026-12-27']);
  });
});
