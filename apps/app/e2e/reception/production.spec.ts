/**
 * @file The Production pages: the batch form, batch records and the material catalogue.
 */
import { expect, test } from '@playwright/test';
import { goTo, signedIn, type Session } from '../support/workspace';

let adedayo: Session;
test.beforeAll(async ({ browser }) => {
  adedayo = await signedIn(browser, 'adedayo');
});
test.afterAll(async () => adedayo.context.close());

test('the batch form lays out materials, goods, waste and details, and validates', async () => {
  const { page } = adedayo;
  await goTo(page, 'Record batch');
  await expect(page.getByRole('heading', { level: 1, name: 'Record a batch' })).toBeVisible();
  for (const name of ['Materials used', 'Goods produced', 'Waste'])
    await expect(page.getByRole('group', { name })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Batch details' })).toBeVisible();
  await page.getByRole('button', { name: 'Add material' }).click();
  await expect(page.getByLabel('Material 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove material 2' }).click();
  await expect(page.getByLabel('Material 2', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Record batch' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
});

test('batch records filter by transfer state and search by number', async () => {
  const { page } = adedayo;
  await goTo(page, 'Batch records');
  const table = page.getByRole('region', { name: 'Recorded batches' });
  await expect(table.getByRole('row').nth(1)).toBeVisible();
  await table.getByRole('button', { name: 'Cancelled' }).click();
  await expect(table.getByRole('row', { name: /BAT-000004/ })).toBeVisible();
  await table.getByRole('button', { name: 'All' }).click();
  await table.getByRole('textbox', { name: 'Search batches' }).fill('BAT-000002');
  await expect(table.getByRole('row', { name: /BAT-000002/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /BAT-000005/ })).toHaveCount(0);
});

test('the material catalogue shows stock on hand and filters it', async () => {
  const { page } = adedayo;
  await goTo(page, 'Material catalogue');
  const table = page.getByRole('region', { name: 'Catalogue of materials' });
  await expect(table.getByRole('row', { name: /Flour/ })).toBeVisible();
  await expect(table.getByRole('columnheader', { name: 'On hand' })).toBeVisible();
  await table.getByRole('textbox', { name: 'Search catalogue' }).fill('sugar');
  await expect(table.getByRole('row', { name: /Sugar/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Flour/ })).toHaveCount(0);
});
