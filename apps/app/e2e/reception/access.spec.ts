/**
 * @file Role boundaries around Reception: what a receptionist can reach, and that Dispatch and
 * Production staff cannot reach Reception or see its money.
 */
import { expect, test } from '@playwright/test';
import { sidebarLinks, signedIn, type Session } from '../support/workspace';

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

const links = (s: Session) => sidebarLinks(s.page);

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
  for (const name of ['Orders', 'Credit', 'Customers', 'Catalogue'])
    expect(names).not.toContain(name);
  await expect(kamal.page.getByRole('link', { name: 'New order' })).toHaveCount(0);
});

test('Production staff get no Reception pages and see no money', async () => {
  const names = await links(adedayo);
  for (const name of ['Orders', 'Credit', 'Customers', 'Catalogue'])
    expect(names).not.toContain(name);
  await expect(adedayo.page.getByText(/[$₦]\s?\d[\d,]*\.\d{2}/)).toHaveCount(0);
});

test('typing a Reception address as Dispatch or Production does not open the page', async () => {
  for (const s of [kamal, adedayo]) {
    const base = s.page.url().replace(/\/?$/, '');
    for (const [path, name] of [
      ['orders/new', 'New order'],
      ['credits', 'Credit'],
      ['customers', 'Customers'],
    ]) {
      await s.page.goto(`${base}/${path}`);
      await expect(s.page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(s.page.getByRole('heading', { name, level: 1 })).toHaveCount(0);
    }
  }
});
