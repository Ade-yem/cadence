/**
 * @file Role boundaries around Reception: what a receptionist can reach, and that Dispatch and
 * Production staff cannot reach Reception or see its money.
 */
import { expect, test } from '@playwright/test';
import { signedIn, type Session } from '../support/workspace';

let adeola: Session;
let kamal: Session;
let adedayo: Session;

test.beforeAll(async ({ browser }) => {
  adeola = await signedIn(browser, 'adeola');
  kamal = await signedIn(browser, 'kamal');
  adedayo = await signedIn(browser, 'adedayo');
});
test.afterAll(async () => {
  await adeola.context.close();
  await kamal.context.close();
  await adedayo.context.close();
});

const links = async (s: Session): Promise<string[]> =>
  (await s.page.locator('nav').getByRole('link').allInnerTexts()).map((t) => t.trim());

test('a receptionist sees the Reception pages and nothing from stock or production', async () => {
  const names = await links(adeola);
  for (const name of ['Orders', 'Credit', 'Shift', 'Logs']) expect(names).toContain(name);
  for (const name of [
    'Record batch',
    'Batch records',
    'Stock count',
    'Receiving ledger',
    'Purchase orders',
  ])
    expect(names).not.toContain(name);
});

test('Dispatch staff get no Reception pages', async () => {
  const names = await links(kamal);
  for (const name of ['Credit', 'Shift', 'Logs']) expect(names).not.toContain(name);
  expect(names).not.toContain('Orders');
  await expect(kamal.page.getByRole('link', { name: 'New order' })).toHaveCount(0);
});

test('Production staff get no Reception pages and see no money', async () => {
  const names = await links(adedayo);
  for (const name of ['Orders', 'Credit', 'Shift']) expect(names).not.toContain(name);
  await expect(adedayo.page.getByText(/[$₦]\s?\d[\d,]*\.\d{2}/)).toHaveCount(0);
});

test('typing a Reception address as Dispatch or Production does not open the page', async () => {
  for (const s of [kamal, adedayo]) {
    const base = s.page.url().replace(/\/?$/, '');
    await s.page.goto(`${base}/shift`);
    await expect(s.page.getByRole('heading', { name: 'Shift', level: 1 })).toHaveCount(0);
    await expect(s.page.getByRole('form', { name: 'Submit handover' })).toHaveCount(0);
    await s.page.goto(`${base}/credits`);
    await expect(s.page.getByRole('heading', { name: 'Credit', level: 1 })).toHaveCount(0);
  }
});
