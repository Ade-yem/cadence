/**
 * @file Orders to fulfil: what Reception sent, without its money, marked fulfilled once, and held
 * back while something is short.
 */
import { expect, test } from '@playwright/test';
import { apiAs } from '../support/api';
import { adjust, onHand, sendOrder, waitingOrder } from '../support/dispatch';
import { goTo, signedIn, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let adeola: Session;
let kamal: Session;
let ngozi: Session;
let adeyinka: Session;
test.beforeAll(async ({ browser }) => {
  adeola = await signedIn(browser, 'adeola');
  kamal = await signedIn(browser, 'kamal');
  ngozi = await signedIn(browser, 'ngozi');
  adeyinka = await signedIn(browser, 'adeyinka');
});
test.afterAll(async () => {
  for (const s of [adeola, kamal, ngozi, adeyinka]) await s.context.close();
});

test('fulfilling asks first, takes stock down and is logged', async () => {
  const { page } = kamal;
  const before = await onHand(page, 'Family Loaf');
  const number = await sendOrder(adeola.page, [['Family Loaf', 3]]);
  const card = await waitingOrder(page, number);
  await expect(card).toContainText('Walk-in customer');
  await expect(card).toContainText(`${before} in stock`);

  const mark = card.getByRole('button', { name: `Mark ${number} as fulfilled` });
  await mark.click();
  const dialog = page.getByRole('dialog', { name: `Fulfil ${number}?` });
  await expect(dialog).toContainText('Family Loaf');
  await dialog.getByRole('button', { name: 'Not yet' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(mark).toBeFocused();
  expect(await onHand(page, 'Family Loaf')).toBe(before);

  await (await waitingOrder(page, number)).getByRole('button').click();
  await dialog.getByRole('button', { name: 'Mark as fulfilled' }).click();
  await expect(page.getByText(`${number} fulfilled`)).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(await onHand(page, 'Family Loaf')).toBe(before - 3);

  await goTo(page, 'Logs');
  await page.getByLabel('Transfer, order or person').fill(number);
  await expect(page.getByRole('table', { name: 'Logs' })).toContainText(`${number} fulfilled`);
  // Reception sees the same order as fulfilled.
  await adeola.page.reload();
  await expect(adeola.page.locator('main')).toContainText('Fulfilled');
});

test('an order open on two devices leaves stock once', async () => {
  const before = await onHand(kamal.page, 'Family Loaf');
  const number = await sendOrder(adeola.page, [['Family Loaf', 2]]);
  const dialogs = [];
  for (const { page } of [kamal, ngozi]) {
    await (await waitingOrder(page, number)).getByRole('button').click();
    dialogs.push(page.getByRole('dialog', { name: `Fulfil ${number}?` }));
  }
  await dialogs[0]!.getByRole('button', { name: 'Mark as fulfilled' }).click();
  await expect(kamal.page.getByText(`${number} fulfilled`)).toBeVisible();
  await dialogs[1]!.getByRole('button', { name: 'Mark as fulfilled' }).click();
  await expect(ngozi.page.getByText(`${number} is no longer waiting`)).toBeVisible();
  await expect(ngozi.page.getByText(/already fulfilled/)).toBeVisible();
  await expect(dialogs[1]!).toHaveCount(0);
  expect(await onHand(ngozi.page, 'Family Loaf')).toBe(before - 2);
});

test('an order that is short waits until the stock is there', async () => {
  const { page } = kamal;
  const manager = await apiAs(adeyinka.page);
  const number = await sendOrder(adeola.page, [['Sourdough Boule', 2]]);
  const held = await onHand(page, 'Sourdough Boule');
  await adjust(manager, 'Sourdough Boule', 1 - held);
  try {
    const card = await waitingOrder(page, number);
    await expect(card).toContainText('Only 1 in stock');
    await expect(card).toContainText('1 Sourdough Boule short');
    await expect(card.getByRole('button')).toBeDisabled();
  } finally {
    await adjust(manager, 'Sourdough Boule', held - 1);
  }
  const card = await waitingOrder(page, number);
  await expect(card).not.toContainText('short');
  await card.getByRole('button').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as fulfilled' }).click();
  await expect(page.getByText(`${number} fulfilled`)).toBeVisible();
});
