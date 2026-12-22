/**
 * @file The Reception shift and two-person handover end to end: running totals, a cash outflow,
 * the outgoing lead's count, the incoming lead's independent review, a flagged discrepancy and
 * its resubmission, acceptance, and the next shift.
 */
import { expect, test } from '@playwright/test';
import {
  acceptHandover,
  ensureOpenShift,
  expectedCash,
  openShift,
  openShiftPage,
  shiftView,
  submitHandover,
} from '../support/shift';
import {
  createOrder,
  expectFact,
  goTo,
  signedIn,
  unique,
  type Session,
} from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let adeola: Session;
let tunde: Session;
let counted = '';

test.beforeAll(async ({ browser }) => {
  adeola = await signedIn(browser, 'adeola');
  tunde = await signedIn(browser, 'tunde');
  await ensureOpenShift(adeola.page, tunde.page);
});
test.afterAll(async () => {
  await adeola.context.close();
  await tunde.context.close();
});

const drawer = (page: Session['page']) =>
  page.getByRole('heading', { name: 'Cash drawer' }).locator('xpath=ancestor::section[1]');

test('shows the shift totals and the cash the drawer should hold', async () => {
  const { page } = adeola;
  // A cash sale in this shift is added to the drawer.
  const number = await createOrder(page, [['Family Loaf', 1]]);
  const form = page.getByRole('form', { name: new RegExp(`payment for ${number}`, 'i') });
  await form.getByLabel(/cash received/i).fill('1200');
  await form.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByText(/is now paid/i)).toBeVisible();

  await openShiftPage(page);
  const strip = page.getByLabel('Current shift totals');
  await expect(strip.getByText('Cash received')).toBeVisible();
  await expect(strip.getByText('Bank transfers received')).toBeVisible();
  await expect(strip.getByText('Credit accrued')).toBeVisible();
  await expect(drawer(page).getByText('Expected cash')).toBeVisible();
  await expect(
    drawer(page).getByText('Counted cash').locator('xpath=following-sibling::dd')
  ).toHaveText('—');
});

test('records a cash outflow and takes it out of the expected cash', async () => {
  const { page } = adeola;
  await openShiftPage(page);
  const before = await expectedCash(page);
  await page.getByRole('button', { name: 'Record cash outflow' }).click();
  const form = page.getByRole('form', { name: 'Record cash outflow' });
  await form.getByRole('button', { name: 'Save cash outflow' }).click();
  await expect(form.getByRole('alert')).toContainText(/positive amount/i);
  await form.getByLabel(/^amount/i).fill('250');
  await form.getByLabel(/paid to/i).fill('E2E Generator Fuel');
  await form.getByLabel(/category/i).selectOption('FUEL');
  await form.getByLabel(/what was it for/i).fill(unique('Diesel for the generator'));
  await form.getByRole('button', { name: 'Save cash outflow' }).click();

  await expect(page.getByText(/^Cash outflow recorded\./)).toBeVisible();
  const list = page.getByRole('list', { name: 'Recorded cash outflows' });
  await expect(list).toContainText('E2E Generator Fuel');
  await expect(list).toContainText('250.00');
  // An approved outflow leaves the drawer, so the expected cash falls by the amount paid out.
  await expect(list).toContainText('Approved');
  await expect.poll(async () => Number(await expectedCash(page))).toBe(Number(before) - 250);
});

test('hands the shift over: totals confirmed, cash counted, shift stays open', async () => {
  const { page } = adeola;
  await openShiftPage(page);
  const form = page.getByRole('form', { name: 'Submit handover' });

  // Every total must be confirmed, and the drawer counted, before submitting.
  await form.getByRole('button', { name: /submit handover/i }).click();
  await expect(page.getByRole('alert')).toContainText(/confirm each shift total/i);
  for (const box of await form.getByRole('checkbox').all()) await box.check();
  await form.getByRole('button', { name: /submit handover/i }).click();
  await expect(page.getByRole('alert')).toContainText(/physical cash count/i);

  // A count that differs from the expected cash asks for an explanation.
  const expected = Number(await expectedCash(page));
  await form.getByLabel(/physical cash count/i).fill(String(expected - 100));
  await expect(
    drawer(page).getByText('Difference').locator('xpath=following-sibling::dd')
  ).toContainText('100.00');
  await expect(form.getByLabel(/explain the difference/i)).toBeVisible();
  await form.getByLabel(/physical cash count/i).fill(String(expected));
  await expect(form.getByLabel(/explain the difference/i)).toHaveCount(0);

  counted = await submitHandover(page);
  await expect(page.getByText(/stays open until another receptionist accepts/i)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Awaiting acceptance' })).toBeVisible();
  // The outgoing lead cannot sign their own handover or change the drawer afterwards.
  await expect(page.getByRole('form', { name: 'Accept handover' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Record cash outflow' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Orders handed over' })).toBeVisible();
  await expectFact(drawer(page), 'Counted cash', counted.replace(/\.00$/, '.00'));
});

test('the incoming lead reviews the handed-over orders and must count independently', async () => {
  const { page } = tunde;
  expect(await shiftView(page)).toBe('accepting');
  const handed = page.getByRole('region', { name: 'Orders handed over' });
  await expect(handed.getByRole('link', { name: /^ORD-/ }).first()).toBeVisible();

  const form = page.getByRole('form', { name: 'Accept handover' });
  await form.getByRole('button', { name: /sign/i }).click();
  await expect(page.getByRole('alert')).toContainText(/confirm each shift total/i);
  for (const box of await form.getByRole('checkbox').all()) await box.check();
  await form.getByRole('button', { name: /sign/i }).click();
  await expect(page.getByRole('alert')).toContainText(/independent cash count/i);
  await form.getByLabel(/independent cash count/i).fill(String(Number(counted) + 500));
  await form.getByRole('button', { name: /sign/i }).click();
  await expect(page.getByRole('alert')).toContainText(/differs from the submitted count/i);
});

test('a flagged discrepancy returns the handover to the outgoing lead, who resubmits', async () => {
  const incoming = tunde.page;
  await incoming.getByRole('button', { name: 'Flag a discrepancy' }).click();
  await incoming.getByRole('button', { name: 'Return for review' }).click();
  await expect(incoming.getByRole('alert')).toContainText(/describe the discrepancy/i);
  await incoming
    .getByLabel(/describe the discrepancy/i)
    .fill('Two cash orders are missing from the list.');
  await incoming.getByRole('button', { name: 'Return for review' }).click();
  await expect(incoming.getByText('Handover returned for review.')).toBeVisible();

  const outgoing = adeola.page;
  expect(await shiftView(outgoing)).toBe('open');
  await expect(outgoing.getByText(/flagged a discrepancy/i)).toBeVisible();
  counted = await submitHandover(outgoing, { note: 'Rechecked: nothing is missing.' });
});

test('the incoming lead accepts, the shift closes, and they open the next one', async () => {
  const { page } = tunde;
  expect(await shiftView(page)).toBe('accepting');
  await acceptHandover(page, counted);
  await expect(page.getByRole('heading', { name: 'Open next shift' })).toBeVisible();
  await expect(page.getByLabel(/opening float/i)).toHaveValue(/\d/);
  await openShift(page, '10000');
  await expect(page.getByRole('status').filter({ hasText: 'Shift open' }).first()).toBeVisible();
  await expect(
    drawer(page).getByText('Opening float').locator('xpath=following-sibling::dd')
  ).toContainText('10,000.00');
});

test('the closed handover is on the record in Logs', async () => {
  const { page } = adeola;
  await goTo(page, 'Logs');
  await expect(page.getByRole('heading', { name: 'Activity', level: 1 })).toBeVisible();
  await expect(page.getByText(/handover|shift/i).first()).toBeVisible();
});
