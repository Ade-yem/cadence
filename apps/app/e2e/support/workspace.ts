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
  await page.locator('.cd-sidebar nav').getByRole('link', { name, exact: true }).click();
}

/** Opens the Orders list from the sidebar and waits for it. */
export async function openOrders(page: Page): Promise<void> {
  await goTo(page, 'Orders');
  await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
  await expect(page.getByText('Loading orders…')).toHaveCount(0);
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

/** Types a quantity on the New order page. */
export async function setQuantity(page: Page, name: string, quantity: number): Promise<void> {
  await page.getByLabel(`Quantity of ${name}`, { exact: true }).fill(String(quantity));
}

export async function openNewOrder(page: Page): Promise<void> {
  await openOrders(page);
  await page.getByRole('link', { name: 'New order' }).click();
  await expect(page.getByRole('heading', { name: 'New order', level: 1 })).toBeVisible();
}

/** Creates an order from the New order page and returns its number once its page opens. */
export async function createOrder(
  page: Page,
  products: [name: string, quantity: number][],
  options: { customer?: string } = {}
): Promise<string> {
  await openNewOrder(page);
  for (const [name, quantity] of products) await setQuantity(page, name, quantity);
  if (options.customer) {
    await page.getByRole('combobox', { name: /customer/i }).fill(options.customer);
    // The full name of one customer chooses them; their credit then shows.
    await expect(page.getByText(/^(Owes|This customer has no credit limit)/)).toBeVisible();
  }
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  const heading = page.getByRole('heading', { level: 1, name: /^Order ORD-/ });
  await expect(heading).toBeVisible();
  return (await heading.innerText()).replace('Order ', '').trim();
}

/** Every link in the sidebar, by name. */
export const sidebarLinks = async (page: Page): Promise<string[]> =>
  (await page.locator('.cd-sidebar nav').getByRole('link').allInnerTexts()).map((t) => t.trim());

/** Waits until a labelled value reads as the given plain decimal, e.g. `expectFact(section, 'Balance due', '0.00')`. */
export async function expectFact(
  scope: Page | ReturnType<Page['locator']>,
  label: string,
  decimal: string
): Promise<void> {
  await expect.poll(async () => amountOf(await fact(scope, label))).toBe(decimal);
}
