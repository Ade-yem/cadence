/**
 * @file The Dispatch pages: overview, incoming stock, orders to fulfil and stock count.
 * Dispatch never sees money.
 */
import { expect, test } from '@playwright/test';
import { goTo, signedIn, type Session } from '../support/workspace';

let kamal: Session;
test.beforeAll(async ({ browser }) => {
  kamal = await signedIn(browser, 'kamal');
});
test.afterAll(async () => kamal.context.close());

test('the overview shows what is waiting to be counted and packed', async () => {
  const { page } = kamal;
  await goTo(page, 'Overview');
  await expect(
    page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening)/ })
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Today at a glance' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Incoming stock' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Orders waiting' })).toBeVisible();
});

test('incoming stock is a blind count and needs a number for every item', async () => {
  const { page } = kamal;
  await goTo(page, 'Incoming stock');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Incoming from Production' })
  ).toBeVisible();
  const accept = page.getByRole('button', { name: /^Accept TRF-/ }).first();
  if (await accept.count()) {
    await accept.click();
    await expect(page.getByRole('alert')).toContainText(/Count .*Enter 0/);
  }
});

test('orders to fulfil show items and customer, with no money', async () => {
  const { page } = kamal;
  await goTo(page, 'Orders to fulfil');
  await expect(page.getByRole('heading', { level: 1, name: 'Orders to fulfil' })).toBeVisible();
  const card = page.getByRole('region', { name: /^ORD-/ }).first();
  if (await card.count()) {
    await expect(card.getByRole('button', { name: /Mark ORD-.* fulfilled/ })).toBeVisible();
    await card.getByRole('button', { name: /Mark ORD-.* fulfilled/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Stock will be reduced');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /cancel/i })
      .click();
  }
  await expect(page.locator('.sw-content')).not.toContainText(/[$₦]\s?\d/);
});

test('stock count asks for at least one item and shows progress', async () => {
  const { page } = kamal;
  await goTo(page, 'Stock count');
  await expect(page.getByRole('heading', { level: 1, name: 'Stock count' })).toBeVisible();
  await expect(page.getByText(/0 of \d+ items counted/)).toBeVisible();
  await page.getByRole('button', { name: 'Record count' }).click();
  await expect(page.getByRole('alert')).toContainText(/at least one/i);
  await page.getByLabel(/Family Loaf/).fill('5');
  await expect(page.getByText(/1 of \d+ items counted/)).toBeVisible();
});
