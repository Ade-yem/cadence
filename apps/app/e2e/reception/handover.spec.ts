/**
 * @file The Reception shift and two-person handover end to end: the drawer adds up, cash leaves it,
 * the outgoing lead counts, the next lead counts too, sends it back once, accepts, and opens theirs.
 */
import { expect, test, type Locator } from '@playwright/test';
import {
  acceptForm,
  acceptHandover,
  countForm,
  ensureOpenShift,
  expectedCash,
  handOver,
  openShift,
  openShiftPage,
  shiftView,
} from '../support/shift';
import { createOrder, goTo, signedIn, unique, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let adeola: Session;
let tunde: Session;
let adeyinka: Session;
let counted = '';

test.beforeAll(async ({ browser }) => {
  adeola = await signedIn(browser, 'adeola');
  tunde = await signedIn(browser, 'tunde');
  adeyinka = await signedIn(browser, 'adeyinka');
  await ensureOpenShift(adeola.page, tunde.page);
});
test.afterAll(async () => {
  await adeola.context.close();
  await tunde.context.close();
  await adeyinka.context.close();
});

/** The label also names the role, which a business can rename. */
const adeyinkaOption = async (drawer: Locator) => {
  const option = drawer.getByRole('option', { name: /^Adeyinka, / });
  await expect(option).toHaveCount(1);
  return { label: (await option.innerText()).trim() };
};

test('a cash sale is added to the drawer', async () => {
  const { page } = adeola;
  await openShiftPage(page);
  const before = Number(await expectedCash(page));
  await createOrder(page, [['Family Loaf', 1]]);
  await page.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByText('Payment saved')).toBeVisible();
  await openShiftPage(page);
  await expect.poll(async () => Number(await expectedCash(page))).toBe(before + 1200);
});

test('spending is recorded with what it was for', async () => {
  const { page } = adeola;
  const before = Number(await expectedCash(page));
  await page.getByRole('button', { name: 'Record cash taken out' }).click();
  const drawer = page.getByRole('dialog', { name: 'Record cash taken out' });
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer.getByText('Enter an amount above zero, without commas')).toBeVisible();
  await drawer.getByLabel('Amount').fill('99999999');
  await expect(drawer.getByText(/^The drawer has ₦/)).toBeVisible();
  const what = unique('Diesel for the generator');
  await drawer.getByLabel('Amount').fill('250');
  await drawer.getByLabel('Category').selectOption('FUEL');
  await drawer.getByLabel('What it was for').fill(what);
  await drawer.getByLabel('Paid to').fill('Total Station');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer).toHaveCount(0);

  const row = page.getByRole('row', { name: new RegExp(what) });
  await expect(row).toContainText('₦250.00');
  // Approved spending leaves the drawer now; the rest waits for a manager and is still in it.
  const approved = await row.getByText('Approved', { exact: true }).isVisible();
  await expect
    .poll(async () => Number(await expectedCash(page)))
    .toBe(approved ? before - 250 : before);
});

test('cash given to the manager leaves the drawer, and the manager confirms it', async () => {
  const { page } = adeola;
  const before = Number(await expectedCash(page));
  const why = unique('To bank');
  await page.getByRole('button', { name: 'Record cash taken out' }).click();
  const drawer = page.getByRole('dialog', { name: 'Record cash taken out' });
  await drawer.getByLabel('Give to someone').check();
  await drawer.getByLabel('Amount').fill('500');
  await drawer.getByLabel('Given to').selectOption(await adeyinkaOption(drawer));
  await drawer.getByLabel(/^Reason/).fill(why);
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => Number(await expectedCash(page))).toBe(before - 500);
  const row = page.getByRole('row', { name: new RegExp(why) });
  await expect(row).toContainText('Not confirmed yet');

  const manager = adeyinka.page;
  await goTo(manager, 'Finances');
  const waiting = manager
    .getByRole('region', { name: 'Cash handed to you' })
    .getByRole('listitem')
    .filter({ hasText: why });
  await expect(waiting).toContainText('Confirm ₦500.00 from Adeola');
  await waiting.getByRole('button').click();
  const confirm = manager.getByRole('dialog', { name: 'Confirm cash from Adeola' });
  await confirm.getByLabel('Amount you counted').fill('400');
  await confirm.getByRole('button', { name: 'Confirm ₦500.00' }).click();
  await expect(confirm.getByText(/^Adeola recorded ₦500\.00/)).toBeVisible();
  await confirm.getByLabel('Amount you counted').fill('500');
  await confirm.getByRole('button', { name: 'Confirm ₦500.00' }).click();
  await expect(waiting).toHaveCount(0);

  await page.reload();
  await expect(row).toContainText('Given');
});

test('the outgoing lead counts the drawer and hands it over', async () => {
  const { page } = adeola;
  const form = countForm(page);
  await form.getByRole('button', { name: 'Hand over' }).click();
  await expect(form.getByText('Enter the cash you counted, without commas')).toBeVisible();

  const expected = Number(await expectedCash(page));
  await form.getByLabel('Cash you counted').fill(String(expected - 100));
  await expect(form.getByText('₦100.00 short')).toBeVisible();
  await form.getByRole('button', { name: 'Hand over' }).click();
  await expect(form.getByText('Explain the difference before you hand over')).toBeVisible();
  await form.getByLabel('Cash you counted').fill(String(expected));
  await expect(form.getByLabel('What happened?')).toHaveCount(0);

  counted = await handOver(page);
  // They cannot accept their own handover or touch the drawer afterwards.
  await expect(acceptForm(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Record cash taken out' })).toHaveCount(0);
});

test('the next lead must count the same cash, and can send it back', async () => {
  const { page } = tunde;
  await goTo(page, 'Overview');
  await page.reload();
  await expect(page.getByText(/is handing over the drawer/)).toBeVisible();
  expect(await shiftView(page)).toBe('accepting');
  const form = acceptForm(page);
  await form.getByLabel('Cash you counted').fill(String(Number(counted) + 500));
  await form.getByRole('button', { name: 'Accept and close shift' }).click();
  await expect(form.getByText(/^This does not match/)).toBeVisible();

  await form.getByRole('button', { name: 'Report a problem' }).click();
  const dialog = page.getByRole('dialog', { name: 'Report a problem' });
  await dialog.getByRole('button', { name: 'Send back' }).click();
  await expect(dialog.getByText('Say what is wrong')).toBeVisible();
  await dialog.getByLabel('What is wrong?').fill('One note is torn.');
  await dialog.getByRole('button', { name: 'Send back' }).click();
  await expect(dialog).toHaveCount(0);

  const outgoing = adeola.page;
  expect(await shiftView(outgoing)).toBe('open');
  await expect(outgoing.getByText('Tunde reported a problem with the drawer')).toBeVisible();
  await expect(outgoing.getByText('“One note is torn.”')).toBeVisible();
  counted = await handOver(outgoing);
});

test('the next lead accepts, and opens their shift with the cash carried over', async () => {
  const { page } = tunde;
  expect(await shiftView(page)).toBe('accepting');
  await acceptHandover(page, counted);
  await expect
    .poll(async () => Number(await page.getByLabel('Cash in the drawer now').inputValue()))
    .toBe(Number(counted));
  await openShift(page, '10000');
  expect(Number(await expectedCash(page))).toBe(10000);
});

test('the logs keep the handover, the cash and who did each', async () => {
  const { page } = adeola;
  await goTo(page, 'Logs');
  const logs = page.getByRole('table', { name: 'Logs' });
  await expect(logs.getByRole('row').nth(1)).toContainText('Tunde');
  await page.getByLabel('Order, customer or person').fill('To bank');
  await expect(logs.getByRole('row').nth(1)).toContainText('₦500.00');
  await expect(logs.getByRole('row').nth(1)).toContainText('Adeola');
});
