/**
 * @file A batch end to end: recorded with a count that is short, kept in Production, sent as its own
 * step, counted blind by Dispatch, and shown with the difference.
 */
import { expect, test } from '@playwright/test';
import { MATERIALS } from '../support/accounts';
import { goTo, signedIn, unique, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

const [FLOUR, SUGAR] = MATERIALS;
let adedayo: Session;
let kamal: Session;
let number = '';
let transfer = '';
const why = unique('Bag split');

test.beforeAll(async ({ browser }) => {
  adedayo = await signedIn(browser, 'adedayo');
  kamal = await signedIn(browser, 'kamal');
});
test.afterAll(async () => {
  await adedayo.context.close();
  await kamal.context.close();
});

const onHand = async (name: string) => {
  const { page } = adedayo;
  await goTo(page, 'Overview');
  await page.reload();
  const row = page.getByRole('table', { name: 'Materials left' }).getByRole('row', { name });
  return parseFloat(await row.locator('td').last().innerText());
};

test('the form shows what is wrong beside each field', async () => {
  const { page } = adedayo;
  await goTo(page, 'Record batch');
  await page.getByRole('button', { name: 'Record batch' }).click();
  await expect(page.getByRole('alert')).toContainText('Nothing was saved');
  await page.getByLabel('Material 1', { exact: true }).selectOption({ label: FLOUR.name });
  await page.getByLabel('Flour used').fill('999999');
  await expect(page.getByText(/^Only [\d.]+ kg in store$/)).toBeVisible();
});

test('a batch takes its materials out of stock and explains a short count', async () => {
  const flour = await onHand(FLOUR.name);
  const sugar = await onHand(SUGAR.name);
  const { page } = adedayo;
  await goTo(page, 'Record batch');
  await page.getByLabel('Material 1', { exact: true }).selectOption({ label: FLOUR.name });
  await page.getByLabel('Flour used').fill('2');
  await expect(page.getByText(`${flour - 2} kg`, { exact: true })).toBeVisible();
  await page.getByLabel('Flour counted left').fill(String(flour - 3));
  await page.getByRole('button', { name: 'Add material' }).click();
  await page.getByLabel('Material 2', { exact: true }).selectOption({ label: SUGAR.name });
  await page.getByLabel('Sugar used').fill('0.5');
  await page.getByLabel('Sugar counted left').fill(String(sugar - 0.5));
  await page.getByLabel('Product 1', { exact: true }).selectOption({ label: 'Family Loaf' });
  await page.getByLabel('Family Loaf made').fill('20');
  await page.getByLabel('Family Loaf expected').fill('22');
  await page.getByRole('button', { name: 'Add waste' }).click();
  await page.getByLabel('Wasted item 1').selectOption({ label: 'Family Loaf' });
  await page.getByLabel('Family Loaf wasted', { exact: true }).fill('1');
  await page.getByLabel('Why Family Loaf was wasted').selectOption({ label: 'Burnt' });

  await page.getByRole('button', { name: 'Record batch' }).click();
  await expect(page.getByText('Say what happened before you record the batch')).toBeVisible();
  await page.getByLabel('What happened to the Flour?').fill(why);
  await page.getByRole('button', { name: 'Record batch' }).click();
  const toast = page.getByText(/^BAT-\d+ recorded$/);
  await expect(toast).toBeVisible();
  number = (await toast.innerText()).replace(' recorded', '');

  // The count is a record, not a correction: stock falls by what was used.
  expect(await onHand(FLOUR.name)).toBe(flour - 2);
  expect(await onHand(SUGAR.name)).toBe(sugar - 0.5);
});

test('the batch waits in Production, and sending it makes the transfer', async () => {
  const { page } = adedayo;
  await goTo(page, 'Batch records');
  await page.getByLabel('Batch number or product').fill(number);
  const table = page.getByRole('table', { name: 'Batches' });
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table).toContainText('Not sent yet');
  await table.getByRole('button', { name: number }).click();
  const drawer = page.getByRole('dialog', { name: number });
  await expect(drawer).toContainText('Made when you send it');
  await expect(drawer).toContainText('1 kg short');
  await expect(drawer).toContainText(why);

  await drawer.getByRole('button', { name: 'Send to Dispatch' }).click();
  const confirm = page.getByRole('dialog', { name: `Send ${number} to Dispatch?` });
  await confirm.getByRole('button', { name: 'Send to Dispatch' }).click();
  await expect(page.getByText(`${number} sent to Dispatch`)).toBeVisible();
  await expect(table).toContainText('Waiting for Dispatch');

  await table.getByRole('button', { name: number }).click();
  await expect(drawer).toContainText(/TRF-\d+/);
  transfer = (await drawer.innerText()).match(/TRF-\d+/)![0];
  await drawer.getByRole('button', { name: /close/i }).click();
});

test('Dispatch counts it blind, and Production sees what was counted', async () => {
  const { page } = adedayo;
  await goTo(kamal.page, 'Incoming stock');
  const card = kamal.page.getByRole('form', { name: `Count ${transfer}` });
  await expect(card).not.toContainText(/\b20\b/);
  await card.getByLabel('Family Loaf counted').fill('19');
  await card.getByRole('button', { name: 'Accept' }).click();
  await card.getByLabel('Reason').fill('One was crushed');
  await card.getByRole('button', { name: 'Accept with a difference' }).click();
  await expect(card).toHaveCount(0);

  await page.reload();
  await page.getByLabel('Batch number or product').fill(number);
  const table = page.getByRole('table', { name: 'Batches' });
  await expect(table.locator('tbody tr')).toHaveCount(1);
  await expect(table).toContainText('Accepted, 1 short');
  await page.getByLabel('Status').selectOption({ label: 'Not sent yet' });
  await expect(page.getByText(`Nothing matches “${number}”`)).toBeVisible();
});

test('the logs open the batch they mention', async () => {
  const { page } = adedayo;
  await goTo(page, 'Logs');
  await page.getByLabel('Batch, product or person').fill(number);
  const logs = page.getByRole('table', { name: 'Logs' });
  await expect(logs).toContainText(`${number} sent to Dispatch`);
  await logs.getByRole('link', { name: `${number} recorded` }).click();
  await expect(page.getByRole('dialog', { name: number })).toBeVisible();
});

test('no Production page shows money or sideways scrolling on a phone', async () => {
  const { page } = adedayo;
  const base = page.url().replace(/(\/workspace\/[^/?]+).*/, '$1');
  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of ['', '/batches/new', '/records', '/shift', '/history']) {
    await page.goto(`${base}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText(/[$₦]\s?\d/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    ).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
});
