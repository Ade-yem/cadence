/**
 * @file The Reception overview, catalogue and customers, and that every page fits a phone. What is
 * left is Dispatch's stock, so the catalogue must agree with the New order page.
 */
import { expect, test } from '@playwright/test';
import { REGULAR } from '../support/accounts';
import { goTo, openNewOrder, setQuantity, signedIn, type Session } from '../support/workspace';

let adeola: Session;
test.beforeAll(async ({ browser }) => {
  adeola = await signedIn(browser, 'adeola');
});
test.afterAll(async () => adeola.context.close());

test('the overview greets the receptionist and leads to the work', async () => {
  const { page } = adeola;
  await goTo(page, 'Overview');
  await expect(
    page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening), Adeola/ })
  ).toBeVisible();
  await expect(page.locator('.cd-sidebar')).toContainText('Main Branch');
  await expect(page.getByRole('region', { name: 'Waiting for you' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Today’s orders' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New order' })).toBeVisible();
  await page.getByRole('button', { name: 'See what’s available' }).click();
  const panel = page.getByRole('dialog', { name: 'What’s available' });
  await expect(panel.getByRole('row', { name: /Family Loaf/ })).toContainText('₦1,200.00');
  await panel.getByRole('link', { name: 'Open catalogue' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();
});

test('the catalogue and the New order page agree on what is left', async () => {
  const { page } = adeola;
  await goTo(page, 'Catalogue');
  const row = page
    .getByRole('table', { name: 'Products' })
    .getByRole('row', { name: /Family Loaf/ });
  const left = Number((await row.locator('td').nth(2).innerText()).replaceAll(',', ''));
  expect(left).toBeGreaterThan(0);

  await openNewOrder(page);
  await setQuantity(page, 'Family Loaf', left);
  await expect(page.getByText(/^Only .* left$/)).toHaveCount(0);
  await setQuantity(page, 'Family Loaf', left + 1);
  await expect(page.getByText(/^Only .* left$/)).toBeVisible();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByText('Fix the quantity for Family Loaf to continue.')).toBeVisible();
  await setQuantity(page, 'Family Loaf', 0);
});

test('the catalogue filters and searches', async () => {
  const { page } = adeola;
  await goTo(page, 'Catalogue');
  const table = page.getByRole('table', { name: 'Products' });
  await page.getByLabel('Product name or code').fill('croissant');
  await expect(table.getByRole('row', { name: /Butter Croissant/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Family Loaf/ })).toHaveCount(0);
  await page.getByLabel('Show').selectOption('out');
  await expect(page.getByText('No products match “croissant”')).toBeVisible();
});

test('a customer row opens their credit and orders', async () => {
  const { page } = adeola;
  await goTo(page, 'Customers');
  await page.getByLabel('Name or phone').fill(REGULAR.name);
  // The whole row is the target, not only the name.
  await page.getByRole('row', { name: new RegExp(REGULAR.name) }).click();
  await expect(page.getByRole('heading', { level: 1, name: REGULAR.name })).toBeVisible();
  await expect(page.getByText('Can still use')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Credit history' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Orders' })).toBeVisible();
  await page.getByRole('link', { name: 'New order' }).click();
  await expect(page.getByRole('combobox', { name: /customer/i })).toHaveValue(REGULAR.name);
});

test('no Reception page scrolls sideways on a phone', async () => {
  const { page } = adeola;
  await goTo(page, 'Overview');
  const base = page.url().replace(/\/$/, '');
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of [
    '',
    '/orders/new',
    '/records',
    '/credits',
    '/credits/repayment',
    '/customers',
    '/shift',
    '/catalogue',
    '/history',
  ]) {
    await page.goto(base + path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main [role=status]').filter({ hasText: /loading/i })).toHaveCount(0);
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(extra, `${path || '/'} is wider than the phone`).toBe(0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
});
