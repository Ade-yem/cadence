/** @file Buying: raise an order, receive part of it, cancel the rest, and take a delivery back. */
import { expect, test } from '@playwright/test';
import { apiAs } from '../support/api';
import { inStore, newMaterial, newSupplier, toast } from '../support/manager';
import { goTo, signedIn, unique, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let manager: Session;
let material: string;
let supplier: string;
let order: string;
const reference = unique('INV');

test.beforeAll(async ({ browser }) => {
  manager = await signedIn(browser, 'adeyinka');
  const api = await apiAs(manager.page);
  material = (await newMaterial(api)).name;
  supplier = (await newSupplier(api)).name;
  // The workspace read its materials and suppliers before these existed.
  await manager.page.reload();
});
test.afterAll(async () => manager.context.close());

test('raises an order, keeping what was typed through a reload', async () => {
  const { page } = manager;
  await goTo(page, 'Purchasing');
  await page.getByRole('link', { name: 'Raise purchase order' }).click();
  await page.getByRole('button', { name: 'Raise purchase order' }).click();
  await expect(page.getByText('Choose who you are buying from')).toBeVisible();
  await page.getByLabel('Material 1', { exact: true }).selectOption({ label: material });
  await page.getByLabel(`Quantity of ${material}`).fill('100');
  await page.getByLabel(`Unit cost of ${material}`).fill('850.50');
  await page.reload();
  await expect(page.getByLabel(`Quantity of ${material}`)).toHaveValue('100');
  await page.getByLabel('Supplier', { exact: true }).selectOption({ label: supplier });
  await expect(page.getByText('₦85,050.00').first()).toBeVisible();
  await page.getByRole('button', { name: 'Raise purchase order' }).click();
  await expect(toast(page, /PO-\d+ raised/)).toBeVisible();
  const row = page
    .getByRole('table', { name: 'Purchase orders' })
    .getByRole('row', { name: new RegExp(supplier) });
  order = (await row.innerText()).match(/PO-\d+/)![0];
  await expect(row).toContainText('Open');
});

test('receives part of it, and the store’s stock goes up by what arrived', async () => {
  const { page } = manager;
  await goTo(page, 'Purchasing');
  await page.getByRole('button', { name: new RegExp(order) }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Record delivery' }).click();
  await expect(page.getByText('100 kg still to come')).toBeVisible();
  await page.getByLabel(`${material} arrived`).fill('101');
  await expect(page.getByText('Only 100 kg is still to come')).toBeVisible();
  await page.getByLabel(`${material} arrived`).fill('60');
  await page.getByLabel(/^Supplier’s reference/).fill(reference);
  await page.getByRole('button', { name: 'Record delivery' }).click();
  await expect(toast(page, /RCV-\d+ recorded/)).toBeVisible();
  expect(await inStore(page, material)).toBe(60);

  await goTo(page, 'Purchasing');
  await expect(page.getByRole('row', { name: new RegExp(order) }).last()).toContainText(
    '40 kg still to come'
  );
});

test('cancels the rest with a reason, and nothing more can be received', async () => {
  const { page } = manager;
  await page.getByRole('button', { name: new RegExp(order) }).click();
  await page.getByRole('button', { name: 'Cancel the rest' }).click();
  await page.getByRole('button', { name: 'Cancel the rest' }).click();
  await expect(page.getByText('Say why')).toBeVisible();
  await page.getByLabel('Reason').fill('The supplier ran out');
  await page.getByRole('button', { name: 'Cancel the rest' }).click();
  await expect(toast(page, `The rest of ${order} is cancelled`)).toBeVisible();
  await page.getByRole('button', { name: new RegExp(order) }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('The supplier ran out');
  await expect(drawer.getByRole('link', { name: 'Record delivery' })).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('takes the delivery back, and the stock leaves again', async () => {
  const { page } = manager;
  await page.getByRole('link', { name: 'Deliveries' }).click();
  await page.getByLabel(/^Delivery number/).fill(reference);
  const row = page.getByRole('table', { name: 'Deliveries' }).locator('tbody tr');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('₦51,030.00');
  await row.getByRole('button').click();
  await page.getByRole('button', { name: 'Reverse delivery' }).click();
  await page.getByLabel('Reason').fill('Recorded twice');
  await page.getByRole('button', { name: 'Reverse delivery' }).click();
  await expect(toast(page, /reversed/)).toBeVisible();
  await expect(row).toContainText('Reversed');
  expect(await inStore(page, material)).toBe(0);
});

test('a delivery cannot be saved twice by pressing twice', async () => {
  const { page } = manager;
  const again = unique('INV');
  await goTo(page, 'Purchasing');
  await page.getByRole('link', { name: 'Record delivery' }).click();
  await page.getByLabel('Material 1', { exact: true }).selectOption({ label: material });
  await page.getByLabel(`Quantity of ${material}`).fill('5');
  await page.getByLabel(`Unit cost of ${material}`).fill('850');
  await page.getByLabel('Supplier', { exact: true }).selectOption({ label: supplier });
  await page.getByLabel(/^Supplier’s reference/).fill(again);
  await page.getByRole('button', { name: 'Record delivery' }).dblclick();
  await expect(toast(page, /RCV-\d+ recorded/)).toBeVisible();
  expect(await inStore(page, material)).toBe(5);
});
