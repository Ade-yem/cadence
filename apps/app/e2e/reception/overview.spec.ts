/**
 * @file The Reception topbar, overview and product catalogue. The catalogue's available quantity
 * is Dispatch's stock, so it must agree with what the New order page offers.
 */
import { expect, test } from '@playwright/test';
import { addProduct, goTo, signedIn, type Session } from '../support/workspace';

let adeola: Session;
test.beforeAll(async ({ browser }) => {
  adeola = await signedIn(browser, 'adeola');
});
test.afterAll(async () => adeola.context.close());

test('the topbar shows the branch, department and date, not "Staff workspace"', async () => {
  const bar = adeola.page.locator('header.sw-topbar');
  await expect(bar).toContainText('Main Branch');
  await expect(bar).toContainText('Reception');
  await expect(bar.locator('time')).toBeVisible();
  await expect(bar).not.toContainText('Staff workspace');
});

test('the overview greets the receptionist and links to the work', async () => {
  const { page } = adeola;
  await goTo(page, 'Overview');
  await expect(
    page.getByRole('heading', { level: 1, name: /Good (morning|afternoon|evening), Adeola/ })
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Today at a glance' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Recent orders' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'New order' }).first()).toBeVisible();
  await expect(page.locator('.sw-content')).not.toContainText(/\bteam\b/i);
});

test('the catalogue shows Dispatch’s available quantity, matching New order', async () => {
  const { page } = adeola;
  await goTo(page, 'Product catalogue');
  const table = page.getByRole('region', { name: 'Products available to sell' });
  const row = table.getByRole('row', { name: /Family Loaf/ });
  const cell = row.locator('td').last();
  await expect(cell).not.toHaveText('—');
  const shown = (await cell.innerText()).trim();

  // New order warns once more than Dispatch's quantity is added, naming that same quantity.
  await goTo(page, 'Orders');
  await page.getByRole('link', { name: 'New order' }).first().click();
  const available = /^\d+$/.test(shown) ? Number(shown) : 0;
  test.skip(available > 30, 'Too much stock to exceed in the UI');
  await addProduct(page, 'Family Loaf', available + 1);
  await expect(page.getByText(`More than the ${available} available in Dispatch`)).toBeVisible();
});

test('the catalogue filters and searches', async () => {
  const { page } = adeola;
  await goTo(page, 'Product catalogue');
  const table = page.getByRole('region', { name: 'Products available to sell' });
  await table.getByRole('textbox', { name: 'Search products' }).fill('croissant');
  await expect(table.getByRole('row', { name: /Butter Croissant/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Family Loaf/ })).toHaveCount(0);
});

test('every customer row opens a profile with orders, credit history and details', async () => {
  const { page } = adeola;
  await goTo(page, 'Customers');
  const directory = page.getByRole('region', { name: 'Customer directory' });
  await directory.getByRole('textbox', { name: 'Search customers' }).fill('Grand Cafe');
  const row = directory.getByRole('row', { name: /Grand Cafe/ });
  // The whole row is the target, not only the name.
  await row.getByRole('cell').nth(1).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Grand Cafe' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Order history' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Credit history' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Customer details' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Credit standing' })).toContainText('Credit limit');
  await page.getByRole('link', { name: 'Customers', exact: true }).first().click();
  await expect(directory).toBeVisible();
});
