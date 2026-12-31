/** @file What the manager sets up and looks after: stock, catalogue, suppliers, credit, incidents. */
import { expect, test } from '@playwright/test';
import { REGULAR } from '../support/accounts';
import { apiAs } from '../support/api';
import { homeOf, inStore, newMaterial, toast } from '../support/manager';
import { goTo, sidebarLinks, signedIn, unique, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let manager: Session;
test.beforeAll(async ({ browser }) => {
  manager = await signedIn(browser, 'adeyinka');
});
test.afterAll(async () => manager.context.close());

const PAGES: [link: string, heading: string][] = [
  ['Purchasing', 'Purchasing'],
  ['Stock', 'Stock'],
  ['Batches', 'Batches'],
  ['Finances', 'Finances'],
  ['Incidents', 'Incidents'],
  ['Shifts', 'Shifts'],
  ['Catalogue', 'Catalogue'],
  ['Suppliers', 'Suppliers'],
  ['Customers', 'Customers'],
  ['Logs', 'Logs'],
];

test('every page opens without an error, and none is called Store', async () => {
  const { page } = manager;
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  expect(await sidebarLinks(page)).toEqual(['Overview', ...PAGES.map(([link]) => link)]);
  for (const [link, heading] of PAGES) {
    await goTo(page, link);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  await expect(page.locator('.cd-sidebar')).toContainText('Manager');
  expect(problems).toEqual([]);
});

test('no page scrolls sideways on a phone', async () => {
  const { page } = manager;
  const home = homeOf(page);
  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of [
    '',
    '/purchase-orders',
    '/purchase-orders/new',
    '/deliveries',
    '/deliveries/new',
    '/stock',
    '/batches',
    '/finances',
    '/incidents',
    '/shifts',
    '/shifts?view=schedule',
    '/shift',
    '/catalogue',
    '/suppliers',
    '/customers',
    '/history',
    '/profile',
  ]) {
    await page.goto(`${home}${path}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText(/^Loading/)).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      path
    ).toBeLessThanOrEqual(0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(home);
});

test('a low material is flagged, and a shelf count corrects it', async () => {
  const { page } = manager;
  const { name } = await newMaterial(await apiAs(page), { reorderLevel: '10' });
  await page.reload();
  const adjust = async (counted: string) => {
    await goTo(page, 'Stock');
    await page.getByRole('button', { name: 'Adjust stock' }).click();
    await page.getByLabel('Material', { exact: true }).selectOption({ label: name });
    await page.getByLabel('Counted on the shelf').fill(counted);
    await page.getByLabel('Reason').fill('Counted by a test');
    await page.getByRole('button', { name: 'Save correction' }).click();
    await expect(toast(page, `${name} is now ${counted} kg`)).toBeVisible();
  };
  await adjust('25');
  expect(await inStore(page, name)).toBe(25);
  await expect(page.getByRole('row', { name: new RegExp(name) })).not.toContainText('Low');
  await adjust('8.5');
  await page.goto(`${homeOf(page)}/stock?show=low`);
  await page.getByLabel('Material name').fill(name);
  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toContainText('Low');
  await row.getByRole('button').click();
  await expect(page.getByRole('dialog', { name })).toContainText('−16.5');
  await page.keyboard.press('Escape');
  await adjust('30');
});

test('adds a product, and Reception sells it at the new price', async ({ browser }) => {
  const { page } = manager;
  const name = unique('Test Bun');
  await goTo(page, 'Catalogue');
  await page.getByRole('button', { name: 'Add product' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Name').fill(name);
  await drawer.getByLabel('Code').fill(unique('BUN'));
  await drawer.getByLabel('Sold by').selectOption('EACH');
  await drawer.getByLabel(/^Price/).fill('300');
  await drawer.getByRole('button', { name: 'Add product' }).click();
  await expect(toast(page, `${name} added`)).toBeVisible();
  await page.getByLabel('Name or code').fill(name);
  await page.getByRole('button', { name, exact: true }).click();
  await drawer.getByLabel(/^Price/).fill('350');
  await expect(drawer.getByText(/Was ₦300\.00/)).toBeVisible();
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(toast(page, `${name} saved`)).toBeVisible();

  const cashier = await signedIn(browser, 'adeola');
  await cashier.page.goto(`${homeOf(cashier.page)}/orders/new`);
  await cashier.page
    .getByLabel(/^Search|name or code/i)
    .first()
    .fill(name);
  await expect(cashier.page.locator('main')).toContainText('₦350.00');
  await cashier.context.close();

  await page.getByRole('button', { name, exact: true }).click();
  await drawer.getByRole('button', { name: 'Archive' }).click();
  await expect(toast(page, `${name} archived`)).toBeVisible();
});

test('adds, edits and archives a supplier', async () => {
  const { page } = manager;
  const name = unique('Test Eggs Ltd');
  await goTo(page, 'Suppliers');
  await page.getByRole('button', { name: 'Add supplier' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByLabel('Name').fill(name);
  await drawer.getByLabel(/^Phone/).fill('12');
  await drawer.getByRole('button', { name: 'Add supplier' }).click();
  await expect(drawer.getByText('Enter a full phone number')).toBeVisible();
  await drawer.getByLabel(/^Phone/).fill('0800 555 0199');
  await drawer.getByRole('button', { name: 'Add supplier' }).click();
  await page.getByLabel('Supplier or contact').fill(name);
  await page.getByRole('button', { name, exact: true }).click();
  await drawer.getByLabel(/^Contact/).fill('Ngozi Eze');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Ngozi Eze');
  await page.getByRole('button', { name, exact: true }).click();
  await drawer.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText(`Nothing matches “${name}”`)).toBeVisible();
});

test('sets how much a customer may owe, within the owner’s maximum', async () => {
  const { page } = manager;
  await goTo(page, 'Customers');
  await page.getByLabel('Name or phone').fill(REGULAR.name);
  const open = () => page.getByRole('button', { name: REGULAR.name, exact: true }).click();
  await open();
  const field = page.getByLabel('New credit limit');
  await field.fill('999999999');
  await expect(page.getByText(/^The most your business allows is/)).toBeVisible();
  const before = await field.evaluate((input: HTMLInputElement) => input.defaultValue);
  expect(before).toBeTruthy();
  await field.fill('21000');
  await page.getByRole('button', { name: 'Save limit' }).click();
  await expect(toast(page, 'can now owe up to ₦21,000.00')).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(REGULAR.name) })).toContainText(
    '₦21,000.00'
  );
  await open();
  await field.fill('20000');
  await page.getByRole('button', { name: 'Save limit' }).click();
  await expect(toast(page, 'can now owe up to ₦20,000.00')).toBeVisible();
});

test('logs cover other departments and filter by them', async () => {
  const { page } = manager;
  await goTo(page, 'Logs');
  await page.getByLabel('Department').selectOption({ label: 'Production' });
  const rows = page.getByRole('table', { name: 'Logs' }).locator('tbody tr');
  await expect(rows.first()).toContainText('Production');
  await expect(rows.filter({ hasNotText: 'Production' })).toHaveCount(0);
});

test('nobody else reaches the manager’s pages', async ({ browser }) => {
  const manage = homeOf(manager.page);
  for (const [who, paths] of [
    ['adeola', ['/finances', '/suppliers', '/incidents', '/purchase-orders']],
    ['adedayo', ['/finances', '/suppliers', '/customers', '/purchase-orders']],
    ['kamal', ['/finances', '/suppliers', '/customers', '/purchase-orders']],
  ] as const) {
    const { page, context } = await signedIn(browser, who);
    const own = homeOf(page);
    for (const path of paths) {
      await page.goto(`${own}${path}`);
      await expect(
        page.getByRole('heading', { name: /^(Page not found|Access denied)$/ })
      ).toBeVisible();
    }
    await page.goto(`${manage}/finances`);
    await expect(page.locator('main')).not.toContainText(/₦\s?\d/);
    await expect(page.getByRole('heading', { name: 'Finances' })).toHaveCount(0);
    const refused = await page.request.get(
      `${process.env.E2E_API_URL ?? 'http://localhost:3000'}/api/v1/finances/summary?from=2026-01-01T00:00:00.000Z&to=2026-01-02T00:00:00.000Z`
    );
    expect(refused.status()).toBeGreaterThanOrEqual(400);
    await context.close();
  }
});
