/** @file What the Dispatch specs need from the other departments, and how they find their work. */
import { expect, type Locator, type Page } from '@playwright/test';
import { apiAs, type Api } from './api';
import { createOrder, goTo } from './workspace';

/** Records a batch as Production and sends it to Dispatch. Returns both numbers. */
export async function sendBatch(
  production: Page,
  product: string,
  quantity: number
): Promise<{ batch: string; transfer: string }> {
  const api = await apiAs(production);
  const { materials, products, stores, stock } = await api.get('/production/options');
  const flour = materials.find((m: { name: string }) => m.name === 'Flour');
  const store = stores.find((s: { id: string }) =>
    stock.some(
      (row: { departmentId: string; itemId: string; quantity: string }) =>
        row.departmentId === s.id && row.itemId === flour.id && Number(row.quantity) >= 1
    )
  );
  const batch = await api.send('POST', '/production/batches', {
    departmentId: new URL(production.url()).pathname.split('/')[2],
    sourceDepartmentId: store.id,
    materials: [{ itemId: flour.id, quantity: '0.1' }],
    outputs: [
      {
        itemId: products.find((p: { name: string }) => p.name === product).id,
        quantity: String(quantity),
      },
    ],
  });
  const sent = await api.send('POST', `/production/batches/${batch.id}/send`, {});
  return { batch: batch.number, transfer: sent.transfer.number };
}

/** Takes a paid order as Reception and sends it to Dispatch. */
export async function sendOrder(
  reception: Page,
  products: [name: string, quantity: number][]
): Promise<string> {
  const number = await createOrder(reception, products);
  const form = reception.getByRole('form', { name: `Payment for ${number}` });
  await form.getByRole('button', { name: 'Save payment' }).click();
  await reception.getByRole('button', { name: 'Send to Dispatch' }).click();
  await expect(reception.getByText(`${number} sent to Dispatch`)).toBeVisible();
  return number;
}

/** Pages through a waiting list, oldest first, until the card shows. */
async function findCard(page: Page, card: Locator, ready: Locator): Promise<Locator> {
  await page.reload();
  const next = page.getByRole('button', { name: /next/i }).first();
  for (;;) {
    await expect(ready.first()).toBeVisible();
    if (await card.isVisible()) return card;
    // The newest is on the last page; without one, this waits and says what is missing.
    if (!(await next.isVisible()) || (await next.isDisabled())) break;
    const first = await ready.first().innerText();
    await next.click();
    await expect(ready.first()).not.toHaveText(first);
  }
  await expect(card).toBeVisible();
  return card;
}

export async function waitingOrder(page: Page, number: string): Promise<Locator> {
  await goTo(page, 'Orders to fulfil');
  return findCard(
    page,
    page.getByRole('region', { name: number }),
    page.getByRole('heading', { level: 2, name: /^ORD-/ })
  );
}

export async function waitingTransfer(page: Page, number: string): Promise<Locator> {
  await goTo(page, 'Incoming stock');
  return findCard(
    page,
    page.getByRole('form', { name: `Count ${number}` }),
    page.getByRole('heading', { level: 2, name: /^TRF-/ })
  );
}

/** What Dispatch's Stock page says it holds of a product. */
export async function onHand(page: Page, product: string): Promise<number> {
  await goTo(page, 'Stock');
  await page.reload();
  await page.getByLabel('Product name').fill(product);
  const rows = page.getByRole('table', { name: 'Stock' }).locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(product);
  return parseFloat(await rows.locator('td').last().innerText());
}

/** Changes Dispatch's stock of a product, as the manager. */
export async function adjust(api: Api, product: string, by: number): Promise<void> {
  const { departments } = await api.get('/inventory/availability');
  const catalogue: { id: string; name: string }[] = (await api.get('/items?pageSize=100')).data;
  await api.send('POST', '/inventory/adjustments', {
    departmentId: departments[0].id,
    itemId: catalogue.find((item) => item.name === product)!.id,
    quantity: String(by),
    reason: 'Checked by the end-to-end tests',
  });
}
