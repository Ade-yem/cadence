/**
 * @file Incoming stock: counted without the figure Production sent, accepted as counted, and
 * explained when it is not what was sent.
 */
import { expect, test } from '@playwright/test';
import { onHand, sendBatch, waitingTransfer } from '../support/dispatch';
import { goTo, signedIn, unique, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let kamal: Session;
let adedayo: Session;
test.beforeAll(async ({ browser }) => {
  kamal = await signedIn(browser, 'kamal');
  adedayo = await signedIn(browser, 'adedayo');
});
test.afterAll(async () => {
  await kamal.context.close();
  await adedayo.context.close();
});

const today = () => kamal.page.getByRole('table', { name: 'Accepted today' });

test('a matching count goes straight into stock', async () => {
  const { page } = kamal;
  const before = await onHand(page, 'Family Loaf');
  const { batch, transfer } = await sendBatch(adedayo.page, 'Family Loaf', 37);
  await goTo(page, 'Overview');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Waiting for you' })).toContainText(/to count/);

  // What was sent is kept from the page and from the response behind it.
  const [response] = await Promise.all([
    page.waitForResponse(
      async (r) => r.url().includes('/transfers/pending') && (await r.text()).includes(transfer)
    ),
    waitingTransfer(page, transfer),
  ]);
  const sent = (await response.json()).data.find((t: { number: string }) => t.number === transfer);
  expect(JSON.stringify(sent.lines)).not.toMatch(/"37(\.0+)?"/);
  const card = page.getByRole('form', { name: `Count ${transfer}` });
  await expect(card).toContainText(batch);
  await expect(card).toContainText('Adedayo');
  await expect(card).not.toContainText(/\b37\b/);

  await card.getByRole('button', { name: 'Accept' }).click();
  await expect(card.getByText('Enter 0 if none came')).toBeVisible();
  await card.getByLabel('Family Loaf counted').fill('37');
  await card.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText('37 Family Loaf added to stock')).toBeVisible();
  await expect(card).toHaveCount(0);
  const row = today().getByRole('row', { name: transfer });
  await expect(row).toContainText('Kamal');
  await expect(row.locator('td').last()).toHaveText('Accepted');
  expect(await onHand(page, 'Family Loaf')).toBe(before + 37);
});

test('a different count is locked, explained and accepted as counted', async () => {
  const { page } = kamal;
  const before = await onHand(page, 'Family Loaf');
  const { transfer } = await sendBatch(adedayo.page, 'Family Loaf', 20);
  let card = await waitingTransfer(page, transfer);
  await card.getByLabel('Family Loaf counted').fill('18');
  await card.getByRole('button', { name: 'Accept' }).click();
  await expect(card.getByText('Your count is different from what Production sent')).toBeVisible();
  await expect(card).not.toContainText(/\b20\b/);
  await expect(card.getByLabel('Family Loaf counted')).toHaveCount(0);

  // The first count stands, even after the page is opened again.
  card = await waitingTransfer(page, transfer);
  await expect(card.getByText('Your count is different from what Production sent')).toBeVisible();
  await card.getByRole('button', { name: 'Accept with a difference' }).click();
  await expect(card.getByText('Say why it might differ', { exact: true })).toBeVisible();
  const reason = unique('Two were crushed');
  await card.getByLabel('Reason').fill(reason);
  await card.getByRole('button', { name: 'Accept with a difference' }).click();
  await expect(card).toHaveCount(0);
  const row = today().getByRole('row', { name: transfer });
  await expect(row).toContainText('Accepted, 2 short');
  await expect(row).toContainText(reason);
  expect(await onHand(page, 'Family Loaf')).toBe(before + 18);

  await goTo(page, 'Logs');
  await page.getByLabel('Transfer, order or person').fill(transfer);
  const logs = page.getByRole('table', { name: 'Logs' });
  await expect(logs).toContainText(`${transfer} accepted with a difference`);
  await expect(logs).toContainText(reason);
});

test('a transfer open on two devices is accepted once', async ({ browser }) => {
  const ngozi = await signedIn(browser, 'ngozi');
  const before = await onHand(kamal.page, 'Family Loaf');
  const { transfer } = await sendBatch(adedayo.page, 'Family Loaf', 5);
  const cards = [];
  for (const { page } of [kamal, ngozi]) {
    const card = await waitingTransfer(page, transfer);
    await card.getByLabel('Family Loaf counted').fill('5');
    cards.push(card);
  }
  await cards[0]!.getByRole('button', { name: 'Accept' }).click();
  await expect(cards[0]!).toHaveCount(0);
  await cards[1]!.getByRole('button', { name: 'Accept' }).click();
  await expect(cards[1]!.getByText(/already dealt with this/)).toBeVisible();
  expect(await onHand(ngozi.page, 'Family Loaf')).toBe(before + 5);
  await ngozi.context.close();
});
