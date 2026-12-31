/**
 * @file Makes sure the products, stock and customer the specs sell to exist, through the public API
 * as the manager. Safe to run again: it only adds what is missing or running low.
 */
import { test as setup } from '@playwright/test';
import { MATERIALS, PRODUCTS, REGULAR } from './support/accounts';
import { apiAs } from './support/api';
import { signedIn } from './support/workspace';

const ENOUGH = 60;

setup('products, stock and a customer with credit', async ({ browser }) => {
  const { page, context } = await signedIn(browser, 'adeyinka');
  const { get, send } = await apiAs(page);

  const items: { id: string; name: string }[] = (await get('/items?pageSize=100')).data;
  const stock = await get('/inventory/availability');
  for (const { name, sku, price } of PRODUCTS) {
    const item =
      items.find((i) => i.name === name) ??
      (await send('POST', '/items', {
        itemType: 'FINISHED_GOOD',
        sku,
        name,
        uom: 'EACH',
        sellingPrice: price,
        currency: 'NGN',
      }));
    const left = stock.items
      .filter((row: { itemId: string }) => row.itemId === item.id)
      .reduce((sum: number, row: { quantity: string }) => sum + Number(row.quantity), 0);
    if (left < ENOUGH)
      await send('POST', '/inventory/adjustments', {
        departmentId: stock.departments[0].id,
        itemId: item.id,
        quantity: String(ENOUGH - left),
        reason: 'Stock for the end-to-end tests',
      });
  }

  // Production takes its materials from the store, so that is where they are topped up.
  const departments: { id: string; type: string }[] = (await get('/departments?pageSize=100')).data;
  const store = departments.find((d) => d.type === 'STORE')!;
  const balances: { itemId: string; departmentId: string; quantity: string }[] = (
    await get('/inventory/balances?pageSize=100')
  ).data;
  for (const { name, sku } of MATERIALS) {
    const item =
      items.find((i) => i.name === name) ??
      (await send('POST', '/items', { itemType: 'RAW_MATERIAL', sku, name, uom: 'KILOGRAM' }));
    const left = Number(
      balances.find((b) => b.itemId === item.id && b.departmentId === store.id)?.quantity ?? 0
    );
    if (left < ENOUGH)
      await send('POST', '/inventory/adjustments', {
        departmentId: store.id,
        itemId: item.id,
        quantity: String(ENOUGH - left),
        reason: 'Stock for the end-to-end tests',
      });
  }

  const found = await get(`/customers?pageSize=100&search=${REGULAR.name}`);
  const customer =
    found.data.find((c: { displayName: string }) => c.displayName === REGULAR.name) ??
    (await send('POST', '/customers', { displayName: REGULAR.name, phone: REGULAR.phone }));
  // The specs repay what they put on credit, so an ordinary limit lasts. The manager can only give
  // one once the owner has set a maximum in Settings; `SEED_OPERATING_DEMO=1` seeds it directly.
  if (Number(customer.creditCeiling ?? 0) < 20_000)
    await send('PATCH', `/customers/${customer.id}`, { creditCeiling: '20000' });
  await context.close();
});
