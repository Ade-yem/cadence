/**
 * @file Helpers shared by the e2e specs: signed-in pages, navigation and amount parsing.
 */
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { authFile, type AccountKey } from './accounts';

export interface Session {
  page: Page;
  context: BrowserContext;
}

/** A fresh browser context signed in as the account, opened on its workspace. */
export async function signedIn(browser: Browser, key: AccountKey): Promise<Session> {
  const context = await browser.newContext({ storageState: authFile(key) });
  const page = await context.newPage();
  await page.goto('/workspace');
  await expect(page).toHaveURL(/\/workspace\/[0-9a-f-]+/);
  return { page, context };
}

/** Follows a sidebar link such as "Orders", "Credit" or "Shift". */
export async function goTo(page: Page, name: string): Promise<void> {
  await page.locator('nav').getByRole('link', { name, exact: true }).click();
}

/** Opens the Orders list from the sidebar and waits for it. */
export async function openOrders(page: Page): Promise<void> {
  await goTo(page, 'Orders');
  await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
  await expect(page.getByText('Loading records…')).toHaveCount(0);
}

/** `$1,234.50`, `₦1,234.50` or `−₦20.00` as a plain decimal string: `1234.50`, `-20.00`. */
export function amountOf(text: string): string {
  const negative = /^[-−]/.test(text.trim());
  const digits = text.replace(/[^0-9.]/g, '');
  return `${negative ? '-' : ''}${digits}`;
}

/** The value beside a label in a `dl`: `fact(section, 'Expected cash')`. */
export async function fact(
  scope: Page | ReturnType<Page['locator']>,
  label: string
): Promise<string> {
  const term = scope.locator('dt', { hasText: new RegExp(`^${label}$`) }).first();
  return (await term.locator('xpath=following-sibling::dd[1]').innerText()).trim();
}

/** A reference unique to this run, so repeated runs never clash. */
export const unique = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Adds `quantity` of a product on the New order page. */
export async function addProduct(page: Page, name: string, quantity = 1): Promise<void> {
  for (let i = 0; i < quantity; i += 1)
    await page.getByRole('button', { name: `Add ${name}`, exact: true }).click();
}

/** Creates an order from the New order page and returns its number once its page opens. */
export async function createOrder(
  page: Page,
  products: [name: string, quantity: number][],
  options: { customer?: string } = {}
): Promise<string> {
  await openOrders(page);
  await page.getByRole('link', { name: 'New order' }).click();
  await expect(page.getByRole('heading', { name: 'New order', level: 1 })).toBeVisible();
  for (const [name, quantity] of products) await addProduct(page, name, quantity);
  if (options.customer) {
    const field = page.getByRole('combobox');
    await field.fill(options.customer);
    await page.getByRole('option', { name: new RegExp(options.customer, 'i') }).click();
  }
  await page.getByRole('button', { name: /continue to payment/i }).click();
  const heading = page.getByRole('heading', { level: 1, name: /^Order ORD-/ });
  await expect(heading).toBeVisible();
  return (await heading.innerText()).replace('Order ', '').trim();
}

/** Waits until a labelled value reads as the given plain decimal, e.g. `expectFact(section, 'Balance due', '0.00')`. */
export async function expectFact(
  scope: Page | ReturnType<Page['locator']>,
  label: string,
  decimal: string
): Promise<void> {
  await expect.poll(async () => amountOf(await fact(scope, label))).toBe(decimal);
}
