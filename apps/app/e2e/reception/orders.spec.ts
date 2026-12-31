/**
 * @file Reception orders end to end: take an order, split and part payments, send it to Dispatch,
 * history, filters and search, cancelling, credit, and an unfinished order kept while offline.
 */
import { expect, test, type Page } from '@playwright/test';
import { REGULAR } from '../support/accounts';
import { waitingOrder } from '../support/dispatch';
import {
  amountOf,
  createOrder,
  expectFact,
  goTo,
  openNewOrder,
  openOrders,
  setQuantity,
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

const payFor = (page: Page, number: string) =>
  page.getByRole('form', { name: `Payment for ${number}` });
const later = (page: Page) => page.getByRole('button', { name: 'Send now, take payment later' });

test('takes an order, splits cash and a bank transfer, and sends it to Dispatch', async () => {
  const { page } = adeola;
  orderNumber = await createOrder(page, [['Family Loaf', 3]]);
  await expect(page.getByRole('button', { name: 'Send to Dispatch' })).toHaveCount(0);
  await expect(later(page)).toBeDisabled();

  const form = payFor(page, orderNumber);
  await expect(form.getByLabel('Cash amount')).toHaveValue('3600');
  await form.getByLabel('Cash amount').fill('1000');
  await form.getByLabel('Bank transfer', { exact: true }).check();
  await expect(form.getByLabel('Bank transfer amount')).toHaveValue('2600');
  const reference = unique('TRF');
  await form.getByLabel('Transfer reference').fill(reference);
  await expectFact(form, 'Still to record', '0.00');
  await form.getByRole('button', { name: 'Save payment' }).click();

  await expect(page.getByText('Payment saved')).toBeVisible();
  await expect(form).toHaveCount(0);
  await expectFact(page.getByRole('region', { name: 'Payment' }), 'Balance due', '0.00');
  await expect(page.getByText(`Reference ${reference}`)).toBeVisible();

  await page.getByRole('button', { name: 'Send to Dispatch' }).click();
  await expect(page.getByText(`${orderNumber} sent to Dispatch`)).toBeVisible();
  await expect(page.getByText(/It can no longer be changed or cancelled/)).toBeVisible();
  await expect(page.getByRole('button', { name: /send|cancel order/i })).toHaveCount(0);
});

test('keeps the history of the order', async () => {
  const entries = adeola.page.getByRole('region', { name: 'History' }).getByRole('listitem');
  await expect(entries).toHaveCount(4);
  await expect(entries.first()).toContainText(/Sent to .* by Adeola/);
  await expect(entries.last()).toContainText('Order taken by Adeola');
});

test('shows the sent order to Dispatch without any money', async () => {
  const { page } = kamal;
  const line = (await waitingOrder(page, orderNumber)).getByRole('listitem');
  await expect(line).toContainText('Family Loaf');
  await expect(line.locator('[data-heading="Quantity"]')).toHaveText('3');
  // Dispatch sees quantities and names, never prices or payments.
  await expect(page.locator('main')).not.toContainText(/[$₦]\s?\d/);
});

test('filters by status, searches, and keeps both when coming back', async () => {
  const { page } = adeola;
  await openOrders(page);
  await page.getByRole('button', { name: 'In Dispatch' }).click();
  const links = page.getByRole('table', { name: 'Orders' }).getByRole('link');
  await expect(links.filter({ hasText: orderNumber })).toBeVisible();
  await page.getByLabel('Order number or customer').fill(orderNumber.toLowerCase());
  await expect(links).toHaveCount(1);
  await links.first().click();
  await expect(page.getByRole('heading', { name: `Order ${orderNumber}` })).toBeVisible();
  await page.goBack();
  await expect(page.getByLabel('Order number or customer')).toHaveValue(orderNumber.toLowerCase());
  await expect(page.getByRole('button', { name: 'In Dispatch' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page.getByLabel('Order number or customer').fill('no-such-order');
  await expect(page.getByText('No orders match “no-such-order”')).toBeVisible();
});

test('checks a payment beside its field and takes it in two parts', async () => {
  const { page } = adeola;
  const number = await createOrder(page, [['Butter Croissant', 2]]); // 900
  const form = payFor(page, number);
  const save = form.getByRole('button', { name: /^Save/ });

  await form.getByLabel('Cash amount').fill('');
  await save.click();
  await expect(form.getByText('Enter an amount above zero, without commas')).toBeVisible();
  await form.getByLabel('Cash amount').fill('1000');
  await save.click();
  await expect(form.getByText('This is ₦100.00 more than is left to pay.')).toBeVisible();

  await form.getByLabel('Cash amount').fill('400');
  await form.getByRole('button', { name: 'Save part payment' }).click();
  await expect(form.getByLabel('Cash amount')).toHaveValue('500');
  await expect(page.getByRole('button', { name: 'Send to Dispatch' })).toHaveCount(0);
  await form.getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByRole('button', { name: 'Send to Dispatch' })).toBeVisible();

  // A paid order waits on the overview and under Ready to send until Reception sends it.
  await goTo(page, 'Overview');
  await expect(page.getByText(/orders? to send to Dispatch/)).toBeVisible();
  await openOrders(page);
  await page.getByRole('button', { name: 'Ready to send' }).click();
  await page.getByRole('link', { name: new RegExp(number) }).click();
  await page.getByRole('button', { name: 'Send to Dispatch' }).click();
  await expect(page.getByText(`${number} sent to Dispatch`)).toBeVisible();
});

test('pressing Save twice records one payment', async () => {
  const { page } = adeola;
  const number = await createOrder(page, [['Butter Croissant', 1]]);
  await payFor(page, number).getByRole('button', { name: 'Save payment' }).dblclick();
  await expect(page.getByRole('button', { name: 'Send to Dispatch' })).toBeVisible();
  await expect(page.getByText(/Cash payment of ₦450\.00 taken/)).toHaveCount(1);
});

test('cancels an unpaid order only with a reason', async () => {
  const { page } = adeola;
  await createOrder(page, [['Sourdough Boule', 1]]);
  await page.getByRole('button', { name: 'Cancel order' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(dialog.getByText('Say why it is being cancelled')).toBeVisible();
  await dialog.getByLabel('Reason').fill('Customer changed their mind');
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByText('This order was cancelled')).toBeVisible();
  await expect(page.getByText('Customer changed their mind').first()).toBeVisible();
  await expect(page.getByRole('form')).toHaveCount(0);
});

test('adds a new customer in the middle of an order', async () => {
  const { page } = adeola;
  const name = unique('E2E Cafe');
  await openNewOrder(page);
  await setQuantity(page, 'Butter Croissant', 1);
  await page.getByRole('combobox', { name: /customer/i }).fill(name);
  await page.getByRole('option', { name: `Add “${name}” as a new customer` }).click();
  const drawer = page.getByRole('dialog', { name: 'Add customer' });
  await expect(drawer.getByLabel('Name')).toHaveValue(name);
  await drawer.getByLabel(/Phone/).fill('0800 555 0199');
  await drawer.getByRole('button', { name: 'Add customer' }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByLabel('Quantity of Butter Croissant')).toHaveValue('1');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByText(new RegExp(`^${name}, taken by Adeola`))).toBeVisible();

  await goTo(page, 'Customers');
  await page.getByLabel('Name or phone').fill(name);
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('0800 555 0199');
});

test('sells on credit, sends an unpaid order, and records a repayment', async () => {
  const { page } = adeola;
  const owes = async () => {
    await goTo(page, 'Customers');
    await page.getByLabel('Name or phone').fill(REGULAR.name);
    const cell = page
      .getByRole('row', { name: new RegExp(REGULAR.name) })
      .locator('td')
      .last();
    await expect(cell).toHaveText(/₦/);
    return Number(amountOf(await cell.innerText()));
  };
  const before = await owes();

  const number = await createOrder(page, [['Butter Croissant', 2]], { customer: REGULAR.name });
  const form = payFor(page, number);
  await form.getByLabel('Cash', { exact: true }).uncheck();
  await form.getByLabel('On credit', { exact: true }).check();
  await form.getByRole('button', { name: 'Save payment' }).click();
  await expectFact(page.getByRole('region', { name: 'Payment' }), 'On credit', '900.00');
  expect(await owes()).toBe(before + 900);

  // An unpaid order goes out against the same limit, and is still to be paid.
  const unpaid = await createOrder(page, [['Butter Croissant', 1]], { customer: REGULAR.name });
  await expect(page.getByText(/^Uses ₦450\.00 of the/)).toBeVisible();
  await later(page).click();
  await expect(page.getByText('This order was sent before it was paid')).toBeVisible();
  await payFor(page, unpaid).getByRole('button', { name: 'Save payment' }).click();
  await expect(page.getByText('This order was sent before it was paid')).toHaveCount(0);

  await goTo(page, 'Credit');
  await page.getByRole('link', { name: 'Record repayment' }).click();
  await page.getByLabel('Customer').selectOption({ label: REGULAR.name });
  await page.getByLabel('Amount received').fill('900000000');
  await expect(page.getByText(/^This is more than the ₦/)).toBeVisible();
  await page.getByLabel('Amount received').fill('900');
  await page.getByRole('button', { name: 'Save repayment' }).click();
  await expect(page.getByRole('heading', { name: REGULAR.name, level: 1 })).toBeVisible();
  const history = page.getByRole('table', { name: 'Credit history' });
  await expect(history.getByRole('row').nth(1)).toContainText('Repayment, cash');
  await expect(history.getByRole('row').nth(2)).toContainText(number);
  expect(await owes()).toBe(before);
});

test('keeps an unfinished order while offline', async () => {
  const { page, context } = adeola;
  await openNewOrder(page);
  await setQuantity(page, 'Family Loaf', 1);
  await context.setOffline(true);
  await expect(page.getByText('You are offline')).toBeVisible();
  const next = page.getByRole('button', { name: 'Continue to payment' });
  await expect(next).toBeDisabled();
  await context.setOffline(false);
  await expect(next).toBeEnabled();
  await page.reload();
  await expect(page.getByLabel('Quantity of Family Loaf')).toHaveValue('1');
  await setQuantity(page, 'Family Loaf', 0);
});

test('takes an order with the keyboard alone', async () => {
  const { page } = adeola;
  await openNewOrder(page);
  await page.getByLabel('Quantity of Family Loaf').focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('2');
  await page.getByRole('combobox', { name: /customer/i }).focus();
  await page.keyboard.type(REGULAR.name.slice(0, 7));
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Continue to payment' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText(new RegExp(`^${REGULAR.name}, taken by Adeola`))).toBeVisible();
});
