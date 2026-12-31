/** @file What the Manager specs share: the pages' own figures and a fresh supplier or material. */
import { expect, type Locator, type Page } from '@playwright/test';
import type { Api } from './api';
import { goTo, unique } from './workspace';

/** `1,240 kg` as 1240. */
const figure = (text: string): number => parseFloat(text.replace(/[^\d.-]/g, ''));

/** What the store's Stock page says it holds of a material. */
export async function inStore(page: Page, material: string): Promise<number> {
  await goTo(page, 'Stock');
  await page.reload();
  await page.getByLabel('Material name').fill(material);
  const rows = page.getByRole('table', { name: 'Stock' }).locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(material);
  return figure(await rows.locator('td').last().innerText());
}

/** A material nobody else uses, so its stock is only what the spec does to it. */
export async function newMaterial(
  api: Api,
  extra: object = {}
): Promise<{ id: string; name: string }> {
  const name = unique('Test yeast');
  return api.send('POST', '/items', {
    itemType: 'RAW_MATERIAL',
    sku: unique('YST'),
    name,
    uom: 'KILOGRAM',
    ...extra,
  });
}

export const newSupplier = (api: Api): Promise<{ id: string; name: string }> =>
  api.send('POST', '/suppliers', { name: unique('Test Mills') });

export const toast = (page: Page, text: string | RegExp): Locator =>
  page.locator('[data-sonner-toast]').filter({ hasText: text }).first();

/** The department a signed-in person's workspace address names. */
export const workspaceOf = (page: Page): string => new URL(page.url()).pathname.split('/')[2]!;
export const homeOf = (page: Page): string => `/workspace/${workspaceOf(page)}`;
