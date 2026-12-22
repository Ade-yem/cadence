/**
 * @file Reception orders end to end: create an order, take split and partial payments, push it to
 * Dispatch, read its logs, filter and search, cancel, and keep an unfinished order offline.
 */
import { expect, test } from '@playwright/test';
import {
  amountOf,
  createOrder,
  expectFact,
  goTo,
  openOrders,
  signedIn,
  unique,
  type Session,
} from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let adeola: Session;
let kamal: Session;
let orderNumber = '';

test.beforeAll(async ({ browser }) => {
  adeola = await signedIn(browser, 'adeola');
  kamal = await signedIn(browser, 'kamal');
});
test.afterAll(async () => {
  await adeola.context.close();
  await kamal.context.close();
});

test('takes an order, records cash and a bank transfer, and pushes it to Dispatch', async () => {
  const { page } = adeola;
  orderNumber = await createOrder(page, [['Family Loaf', 3]]);
  expect(orderNumber).toMatch(/^ORD-\d+$/);

  // The order was created with products only: nothing is paid yet.
  const pay = page
    .getByRole('heading', { name: 'Payment', exact: true })
    .locator('xpath=ancestor::section[1]');
  await expectFact(pay, 'Balance due', '3600.00');
  await expect(page.getByRole('button', { name: /push to dispatch/i })).toHaveCount(0);

  // Split the payment across cash and a referenced bank transfer.
  const form = page.getByRole('form', { name: new RegExp(`payment for ${orderNumber}`, 'i') });
  await form.getByLabel(/cash received/i).fill('1000');
  await form.getByRole('button', { name: /add payment method/i }).click();
  await form.getByLabel(/transfer amount/i).fill('2600');
  const reference = unique('TRF');
  await form.getByLabel(/transaction reference/i).fill(reference);
  await expect(
    form.getByText('Balance still to record').locator('xpath=following-sibling::strong')
  ).toHaveText(/0\.00$/);
  await form.getByRole('button', { name: 'Save payment' }).click();

  await expect(page.getByText(/is now paid/i)).toBeVisible();
  await expectFact(pay, 'Balance due', '0.00');
  await expect(pay.getByText(reference)).toBeVisible();
  await expect(page.getByRole('form', { name: /payment for/i })).toHaveCount(0);

  // Pushing to Dispatch is a separate, confirmed step.
  await page.getByRole('button', { name: 'Push to Dispatch' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(/will see this order/i);
  await dialog.getByRole('button', { name: 'Push to Dispatch' }).click();
  await expect(page.getByText(`${orderNumber} sent to Dispatch.`)).toBeVisible();
  await expect(page.getByText('Sent to Dispatch for fulfillment.')).toBeVisible();
  await expect(page.getByRole('button', { name: /push to dispatch/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
});

test('logs every step of the order and lets each log row expand', async () => {
  const { page } = adeola;
  const logs = page
    .getByRole('heading', { name: 'Logs', exact: true })
    .locator('xpath=ancestor::section[1]');
  const actions = logs.locator('tbody tr.record-row th button');
  await expect(actions).toHaveText([
    'Sent to Dispatch',
    'Payment recorded',
    'Payment recorded',
    'Order taken',
  ]);
  await logs.getByRole('button', { name: 'Order taken' }).click();
  await expect(logs.locator('tr.record-detail')).toContainText('Adeola');
  await logs.getByRole('button', { name: 'Sent to Dispatch' }).click();
  await expect(logs.locator('tr.record-detail')).toHaveCount(2);
});

test('shows the pushed order to Dispatch without any money', async () => {
  const { page } = kamal;
  await goTo(page, 'Orders to fulfil');
  await expect(page.getByRole('heading', { name: orderNumber, level: 2 })).toBeVisible();
  await expect(page.getByRole('button', { name: `Mark ${orderNumber} fulfilled` })).toBeVisible();
  await expect(page.getByText('3 Family Loaf').first()).toBeVisible();
  // Dispatch sees quantities and names, never prices or payments.
  await expect(page.locator('main')).not.toContainText(/[$₦]\s?\d/);
});

test('lists the pushed order under In dispatch and finds it by number', async () => {
  const { page } = adeola;
  await openOrders(page);
  await page.getByRole('button', { name: 'In dispatch' }).click();
  await expect(page.getByRole('link', { name: orderNumber, exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'All orders' }).click();
  await page.getByLabel('Search orders').fill(orderNumber.toLowerCase());
  const links = page.getByRole('link', { name: /^ORD-/ });
  await expect(links).toHaveCount(1);
  await expect(links).toHaveText(orderNumber);
  await page.getByLabel('Search orders').fill('no-such-order');
  await expect(page.getByText('No orders match this view.')).toBeVisible();
});

test('guards payment entry and takes a payment in two parts', async () => {
  const { page } = adeola;
  const number = await createOrder(page, [['Butter Croissant', 2]]); // 900
  const form = page.getByRole('form', { name: new RegExp(`payment for ${number}`, 'i') });
  const save = form.getByRole('button', { name: /^save/i });

  await save.click();
  await expect(form.getByRole('alert')).toContainText(/number above zero/i);
  await form.getByLabel(/cash received/i).fill('1000');
  await save.click();
  await expect(form.getByRole('alert')).toContainText(/reduce the entered amount/i);
  await form.getByLabel(/^method/i).selectOption('TRANSFER');
  await form.getByLabel(/transfer amount/i).fill('100');
  await save.click();
  await expect(form.getByRole('alert')).toContainText(/reference or note/i);

  await form.getByLabel(/^method/i).selectOption('CASH');
  await form.getByLabel(/cash received/i).fill('400');
  await expect(form.getByRole('button', { name: 'Save partial payment' })).toBeVisible();
  await form.getByRole('button', { name: 'Save partial payment' }).click();
  await expect(page.getByText(/is now part paid/i)).toBeVisible();
  const pay = page
    .getByRole('heading', { name: 'Payment', exact: true })
    .locator('xpath=ancestor::section[1]');
  await expectFact(pay, 'Balance due', '500.00');
  await expect(page.getByRole('button', { name: /push to dispatch/i })).toHaveCount(0);

  const rest = page.getByRole('form', { name: new RegExp(`payment for ${number}`, 'i') });
  await rest.getByLabel(/cash received/i).fill('500');
  await rest.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByText(/is now paid/i)).toBeVisible();

  // A paid order waits in the queue until Reception sends it.
  await openOrders(page);
  await expect(page.getByText(/orders? ready to send to Dispatch/)).toBeVisible();
  await page.getByRole('button', { name: /view orders/i }).click();
  await expect(page.getByRole('button', { name: 'Awaiting dispatch' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page.getByRole('link', { name: number, exact: true }).click();
  await page.getByRole('button', { name: 'Push to Dispatch' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Push to Dispatch' }).click();
  await expect(page.getByText(`${number} sent to Dispatch.`)).toBeVisible();
});

test('cancels an unpaid order only with a reason', async () => {
  const { page } = adeola;
  const number = await createOrder(page, [['Sourdough Boule', 1]]);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('Enter the reason for cancelling.')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Customer changed their mind');
  await dialog.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText(`${number} cancelled.`)).toBeVisible();
  await expect(page.getByRole('form', { name: /payment for/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Order cancelled' })).toBeVisible();
});

test('opens an account for a new customer, who cannot buy on credit until a limit is set', async () => {
  const { page } = adeola;
  const name = unique('E2E Cafe');
  await openOrders(page);
  await page.getByRole('link', { name: 'New order' }).click();
  await page.getByRole('button', { name: 'Add Butter Croissant', exact: true }).click();
  await page.getByRole('combobox').fill(name);
  await page.getByRole('button', { name: /continue to payment/i }).click();
  await expect(page.getByRole('alert')).toContainText(/phone number/i);
  await page.getByLabel(/phone number for the new credit account/i).fill('0800 555 0199');
  await page.getByRole('button', { name: /continue to payment/i }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Order ORD-/ })).toBeVisible();
  await expect(page.getByText(name).first()).toBeVisible();

  // The new account has no credit limit, so the server refuses credit and the order stays open.
  await expect(page.getByText(new RegExp(`will be added to ${name}`))).toBeVisible();
  await page.getByRole('button', { name: 'Push to Dispatch on credit' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Push to Dispatch on credit' })
    .click();
  await expect(page.getByRole('alert')).toContainText(/credit limit/i);
  await expect(page.getByRole('button', { name: 'Push to Dispatch on credit' })).toBeVisible();

  // The account exists and shows on the Credit page with no balance.
  await goTo(page, 'Credit');
  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(row).toContainText('0800 555 0199');
  await expect(row).toContainText('0.00');
});

test('sells to an existing customer on credit and records a repayment', async () => {
  const { page } = adeola;
  const customer = 'Grand Cafe';
  const balance = async () => {
    await goTo(page, 'Credit');
    const row = page
      .getByRole('region', { name: 'Customer accounts' })
      .getByRole('row', { name: new RegExp(customer) });
    await expect(row).toBeVisible();
    await expect
      .poll(async () => (await row.locator('td').nth(1).innerText()).trim())
      .not.toBe('—');
    return Number(amountOf(await row.locator('td').nth(1).innerText()));
  };
  const before = await balance();

  const number = await createOrder(page, [['Butter Croissant', 2]], { customer });
  await expect(
    page.getByText(`900.00 will be added to ${customer}`, { exact: false })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Push to Dispatch on credit' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Push to Dispatch on credit' })
    .click();
  await expect(page.getByText(`${number} sent to Dispatch.`)).toBeVisible();
  const pay = page
    .getByRole('heading', { name: 'Payment', exact: true })
    .locator('xpath=ancestor::section[1]');
  // Credit is not cash: the amount sits on the customer's account and is still due from them.
  await expectFact(pay, 'On customer credit', '900.00');
  await expectFact(pay, 'Balance due', '900.00');
  await expect(page.getByText('Sent to Dispatch for fulfillment.')).toBeVisible();

  expect(await balance()).toBe(before + 900);

  await page.getByRole('link', { name: `Open ${customer}` }).click();
  await expect(page.getByRole('heading', { name: customer, level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Record repayment' }).click();
  await page.getByLabel(/amount received/i).fill('900000000');
  await page.getByRole('button', { name: 'Save repayment' }).click();
  await expect(page.getByRole('alert')).toContainText(/more than the customer owes/i);
  await page.getByLabel(/amount received/i).fill('300');
  await page.getByRole('button', { name: 'Save repayment' }).click();
  await expect(page.getByText(new RegExp(`${customer} now owes`))).toBeVisible();
  await expect(page.getByRole('link', { name: 'Credit sale' }).first()).toBeVisible();
  await expect(page.getByText('−', { exact: false }).first()).toBeVisible();

  expect(await balance()).toBe(before + 600);
});

test('keeps an unfinished order when offline and blocks saving until back online', async () => {
  const { page, context } = adeola;
  await openOrders(page);
  await page.getByRole('link', { name: 'New order' }).click();
  await page.getByRole('button', { name: 'Add Family Loaf', exact: true }).click();
  await context.setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(page.getByText(/you are offline/i)).toBeVisible();
  await expect(page.getByRole('button', { name: /continue to payment/i })).toBeDisabled();
  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByRole('button', { name: /continue to payment/i })).toBeEnabled();
  // The draft survives a reload.
  await page.reload();
  await expect(page.getByLabel('Family Loaf quantity')).toHaveText('1');
});
