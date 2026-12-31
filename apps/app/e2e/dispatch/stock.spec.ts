/** @file Dispatch's stock, what moved it, the spot count, and that no Dispatch page shows money. */
import { expect, test } from '@playwright/test';
import { apiAs } from '../support/api';
import { adjust, onHand } from '../support/dispatch';
import { goTo, signedIn, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let kamal: Session;
let adeyinka: Session;
test.beforeAll(async ({ browser }) => {
  kamal = await signedIn(browser, 'kamal');
  adeyinka = await signedIn(browser, 'adeyinka');
});
test.afterAll(async () => {
  await kamal.context.close();
  await adeyinka.context.close();
});

test('a product shows every movement and what was left after it', async () => {
  const { page } = kamal;
  const manager = await apiAs(adeyinka.page);
  await adjust(manager, 'Butter Croissant', 7);
  const held = await onHand(page, 'Butter Croissant');
  await page
    .getByRole('table', { name: 'Stock' })
    .getByRole('button', { name: 'Butter Croissant' })
    .click();
  const drawer = page.getByRole('dialog', { name: 'Butter Croissant' });
  await expect(drawer).toContainText(`${held} on hand in Dispatch`);
  const first = drawer.getByRole('table', { name: 'Movements' }).locator('tbody tr').first();
  await expect(first).toContainText(/Adjusted ADJ-/);
  await expect(first).toContainText('Adeyinka');
  await expect(first).toContainText('+7');
  await expect(first).toContainText(new RegExp(`\\+7\\s*${held}\\sleft`));
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);

  await page.getByLabel('Product name').fill('no-such-product');
  await expect(page.getByText('Nothing matches “no-such-product”')).toBeVisible();
  await page.getByRole('button', { name: 'Show all stock' }).click();
  await expect(page.getByRole('table', { name: 'Stock' })).toContainText('Family Loaf');
});

test('a spot count hides the expected figure, survives a reload and moves nothing', async () => {
  const { page } = kamal;
  const held = await onHand(page, 'Butter Croissant');
  await page.getByRole('link', { name: 'Count stock' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Stock count' })).toBeVisible();
  const form = page.getByRole('form', { name: 'Stock count' });
  const field = form.getByLabel('Butter Croissant counted');
  await field.fill('');
  await form.getByRole('button', { name: 'Save count' }).click();
  await expect(form.getByText('Count at least one product first')).toBeVisible();
  await field.fill('1.5');
  await expect(form.getByText('Enter a whole number, or 0')).toBeVisible();
  await field.fill(String(held + 1));
  await page.reload();
  await expect(field).toHaveValue(String(held + 1));
  await form.getByRole('button', { name: 'Save count' }).click();
  await expect(page.getByText('Count of 1 product saved')).toBeVisible();
  await expect(field).toHaveValue('');
  expect(await onHand(page, 'Butter Croissant')).toBe(held);
});

test('no Dispatch page shows money or sideways scrolling on a phone', async () => {
  const { page } = kamal;
  const base = page.url().replace(/(\/workspace\/[^/?]+).*/, '$1');
  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of ['', '/transfers', '/fulfilment', '/stock', '/counts', '/shift', '/history']) {
    await page.goto(`${base}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/[$₦]\s?\d/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await goTo(page, 'Overview');
});
