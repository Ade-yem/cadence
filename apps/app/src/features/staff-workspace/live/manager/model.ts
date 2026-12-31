/**
 * @file Pure Manager rules: what a purchase form still needs, and how orders, money, incidents and
 * shifts read. Exact decimals through scaled integers, never floats. The server checks all of it
 * again.
 */
import {
  type FinanceMovementDto,
  type HandoverRowDto,
  type IncidentDto,
  type IncidentType,
  type IncomeCategory,
  type PurchaseOrderDto,
  type PurchaseOrderLineDto,
} from '@repo/shared';
import type { CatalogItem } from '@repo/ui/api/contracts';
import type { Tone } from '@repo/ui/kit';
import { formatMoney, isAmount, isQuantity, scaled, unscaled } from '../../../api/decimal';
import { dateOnly, dayKey, measure, plural } from '../common';
import { categoryName } from '../reception/CashOutDrawer';
import { differenceText } from '../reception/model';

interface Reading {
  text: string;
  tone: Tone;
}

/* Purchasing */

export interface CostRow {
  itemId: string;
  quantity: string;
  unitCost: string;
}
export const newCostRow = (): CostRow => ({ itemId: '', quantity: '', unitCost: '' });
export const isCostRow = (row: unknown): row is CostRow =>
  !!row &&
  ['itemId', 'quantity', 'unitCost'].every(
    (key) => typeof (row as Record<string, unknown>)[key] === 'string'
  );

/** @description Quantity × cost to four places, rounded half up, as the server does it. */
export const times = (quantity: string, cost: string): string =>
  unscaled((scaled(quantity) * scaled(cost) + 5_000n) / 10_000n);

export interface CostLine {
  item: Pick<CatalogItem, 'id' | 'name' | 'uom'> | undefined;
  /** `null` until the quantity and the cost are both right. */
  amount: string | null;
  errors: { item: string | null; quantity: string | null; unitCost: string | null };
}

/**
 * @description Checks the lines of an order or a delivery and adds them up.
 * @param rows What was typed.
 * @param items The materials that can be chosen.
 * @param toCome For a delivery against an order: what is still to come of each item. Zero is then
 * allowed, for something that did not arrive.
 */
export function checkCosts(
  rows: readonly CostRow[],
  items: readonly CostLine['item'][],
  toCome?: Record<string, string>
): { lines: CostLine[]; total: string | null; ok: boolean } {
  const lines = rows.map((row, index): CostLine => {
    const item = items.find((i) => i?.id === row.itemId);
    const quantity = row.quantity.trim();
    const cost = row.unitCost.trim();
    const valid = isQuantity(quantity, item?.uom ?? '', { allowZero: Boolean(toCome) });
    const left = toCome?.[row.itemId];
    const errors = {
      item: !item
        ? 'Choose a material'
        : rows.findIndex((r) => r.itemId === row.itemId) < index
          ? 'This is already above'
          : null,
      quantity: !valid
        ? toCome
          ? 'Enter what arrived, or 0'
          : item?.uom === 'EACH'
            ? 'Enter a whole number'
            : 'Must be above 0'
        : left !== undefined && scaled(quantity) > scaled(left)
          ? `Only ${measure(left, item?.uom ?? '')} is still to come`
          : null,
      unitCost: isAmount(cost) ? null : 'Enter the cost',
    };
    return {
      item,
      errors,
      amount: errors.quantity || errors.unitCost ? null : times(quantity, cost),
    };
  });
  const whole = lines.every((line) => line.amount !== null);
  return {
    lines,
    total: whole ? unscaled(lines.reduce((sum, line) => sum + scaled(line.amount!), 0n)) : null,
    ok:
      whole &&
      lines.length > 0 &&
      lines.every((line) => !line.errors.item) &&
      rows.some((row) => scaled(row.quantity.trim()) > 0n),
  };
}

type Line = { itemName: string; uom: string; quantity: string };
/** @description `400 kg Flour, 100 kg Sugar`, and past two `400 kg Flour and 3 more`. */
export const goodsText = (lines: readonly Line[]): string => {
  const said = lines.map((line) => `${measure(line.quantity, line.uom)} ${line.itemName}`);
  return said.length > 2 ? `${said[0]} and ${said.length - 1} more` : said.join(', ');
};
export const orderedGoods = (order: PurchaseOrderDto): Line[] =>
  order.lines.map((line) => ({ ...line, quantity: line.orderedQuantity }));

/** @description What a supplier still owes on a line; never less than nothing. */
export const stillToCome = (
  line: Pick<PurchaseOrderLineDto, 'orderedQuantity' | 'receivedQuantity'>
): string => {
  const left = scaled(line.orderedQuantity) - scaled(line.receivedQuantity);
  return unscaled(left > 0n ? left : 0n);
};

export function orderStatus(order: Pick<PurchaseOrderDto, 'status' | 'lines'>): Reading {
  switch (order.status) {
    case 'RECEIVED':
      return { text: 'Received', tone: 'done' };
    case 'CANCELLED':
      return { text: 'Cancelled', tone: 'neutral' };
    case 'OPEN':
      return { text: 'Open', tone: 'waiting' };
    case 'PARTIALLY_RECEIVED': {
      const left = order.lines.filter((line) => scaled(stillToCome(line)) > 0n);
      return {
        text:
          left.length === 1
            ? `${measure(stillToCome(left[0]!), left[0]!.uom)} still to come`
            : 'Partly received',
        tone: 'waiting',
      };
    }
  }
}

/** @description When something is expected, and whether that has gone by. */
export function dueText(expectedOn: string | null, today = dayKey(new Date())): Reading {
  if (!expectedOn) return { text: 'No date', tone: 'neutral' };
  if (expectedOn === today) return { text: 'Due today', tone: 'waiting' };
  return expectedOn < today
    ? { text: `Late, due ${dateOnly(expectedOn)}`, tone: 'problem' }
    : { text: dateOnly(expectedOn), tone: 'neutral' };
}

/* Money */

const INCOME_NAMES: Record<IncomeCategory, string> = {
  SCRAP_SALES: 'Scrap and packaging sold',
  SUPPLIER_REFUND: 'Refund from supplier',
  OWNER_MONEY: 'Owner’s money',
  OTHER: 'Other',
};
export const incomeName = (category: string): string =>
  INCOME_NAMES[category as IncomeCategory] ?? 'Other';

/** @description What a movement of money was, and who recorded it, in two short lines. */
export function moneyText(row: FinanceMovementDto): { title: string; detail: string } {
  const by = row.recordedByName;
  const how =
    row.method === 'CASH'
      ? 'Cash'
      : row.bankReference
        ? `Transfer ${row.bankReference}`
        : 'Transfer';
  const undone = (title: string) => (row.reversal ? `Taken back: ${title}` : title);
  switch (row.source) {
    case 'ORDER':
      return {
        title: undone(`Order ${row.number ?? ''}`.trim()),
        detail: `${how}, ${row.reversal ? 'reversed' : 'taken'} by ${by}`,
      };
    case 'REPAYMENT':
      return {
        title: undone(`Repayment from ${row.customerName ?? 'a customer'}`),
        detail: `${how}, ${row.reversal ? 'reversed' : 'taken'} by ${by}`,
      };
    case 'INCOME':
      return {
        title: undone(row.reason ?? 'Other income'),
        detail: `Other income, ${how.toLowerCase()}, ${by}`,
      };
    case 'HANDOVER':
      return {
        title: undone(`Cash given to ${row.party ?? 'someone'}`),
        detail: `From ${row.departmentName}, by ${by}. Not income or spending`,
      };
    case 'SPENDING': {
      const kind = categoryName(row.category ?? 'OTHER');
      return {
        title: undone(row.reason ?? kind),
        detail:
          row.status === 'PENDING_APPROVAL'
            ? `${kind}, asked by ${by}. Not counted yet`
            : row.status === 'REJECTED'
              ? `${kind}, asked by ${by}. Never paid`
              : `${kind}, ${how.toLowerCase()}, paid by ${by}`,
      };
    }
  }
}

/** @description `+₦500.00` or `−₦500.00`; no sign on money that is not counted. */
export function moneyAmount(row: FinanceMovementDto): string {
  const bare = formatMoney(row.amount.replace('-', ''), row.currency);
  const counted =
    row.source !== 'HANDOVER' && row.status !== 'PENDING_APPROVAL' && row.status !== 'REJECTED';
  return counted ? `${row.amount.startsWith('-') ? '−' : '+'}${bare}` : bare;
}

/* Incidents */

const INCIDENT_FROM: Record<IncidentType, string> = {
  TRANSFER_DISCREPANCY: 'Dispatch count',
  MATERIAL_DIFFERENCE: 'Production',
  YIELD_SHORTFALL: 'Production',
  SHIFT_DIFFERENCE: 'Shift count',
  OPENING_DIFFERENCE: 'Shift count',
  DEBT_CEILING_BREACH: 'Credit limit',
};
export const incidentFrom = (type: IncidentType): string => INCIDENT_FROM[type];
export const INCIDENT_FILTERS = [
  { value: '', label: 'All types' },
  ...[...new Set(Object.values(INCIDENT_FROM))].map((label) => ({
    value: Object.entries(INCIDENT_FROM)
      .filter(([, from]) => from === label)
      .map(([type]) => type)
      .join(','),
    label,
  })),
];

const isCash = (line: IncidentDto['lines'][number]) => line.itemId === null;
export const countText = (amount: string, line: { uom: string | null }, cash = false): string =>
  cash ? formatMoney(amount) : measure(amount, line.uom ?? '');
/** @description How far a count was off: `2 short` or `1 kg over`. */
export const offText = (line: IncidentDto['lines'][number]): string =>
  differenceText(unscaled(scaled(line.counted) - scaled(line.expected)), (amount) =>
    countText(amount, line, isCash(line))
  );
const offLines = (incident: IncidentDto) =>
  incident.lines.filter((line) => scaled(line.counted) !== scaled(line.expected));

/** @description What did not match, first in words and then in figures. */
export function incidentText(incident: IncidentDto): { title: string; figures: string } {
  const { balance, creditCeiling } = incident.summary;
  if (incident.type === 'DEBT_CEILING_BREACH')
    return {
      title: `${incident.customerName ?? 'A customer'} went over the credit limit`,
      figures: [
        incident.number,
        typeof balance === 'string' &&
          typeof creditCeiling === 'string' &&
          `owes ${formatMoney(balance)}, limit ${formatMoney(creditCeiling)}`,
      ]
        .filter(Boolean)
        .join(': '),
    };
  const off = offLines(incident);
  const [first] = off;
  const words: Record<Exclude<IncidentType, 'DEBT_CEILING_BREACH'>, [string, string]> = {
    TRANSFER_DISCREPANCY: ['sent', 'counted'],
    MATERIAL_DIFFERENCE: ['should be left', 'counted'],
    YIELD_SHORTFALL: ['expected', 'made'],
    SHIFT_DIFFERENCE: ['should be', 'counted'],
    OPENING_DIFFERENCE: ['on record', 'counted'],
  };
  const [should, was] = words[incident.type];
  const where = incident.batchNumber ?? incident.departmentName;
  if (!first) return { title: 'A count did not match', figures: where };
  return {
    title:
      off.length === 1
        ? `${first.label} ${offText(first)}`
        : `${plural(off.length, 'item')} did not match`,
    figures:
      off.length === 1
        ? `${where}: ${should} ${countText(first.expected, first, isCash(first))}, ${was} ${countText(first.counted, first, isCash(first))}`
        : `${where}: ${off.map((line) => line.label).join(', ')}`,
  };
}

/* Shifts */

/** @description How the count of a closed shift came out. */
export function handoverResult(row: Pick<HandoverRowDto, 'lines'>): Reading {
  const off = row.lines.filter((line) => line.variance !== null && scaled(line.variance) !== 0n);
  const [first] = off;
  if (!first) return { text: 'Matched', tone: 'done' };
  if (off.length > 1) return { text: `${off.length} differences`, tone: 'problem' };
  const amount = differenceText(first.variance!, (value) =>
    first.kind === 'CASH'
      ? formatMoney(value, first.currency ?? undefined)
      : measure(value, first.uom ?? '')
  );
  return { text: `${first.label} ${amount}`, tone: 'problem' };
}
