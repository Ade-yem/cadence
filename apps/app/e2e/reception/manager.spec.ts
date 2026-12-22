/**
 * @file The Manager workspace (the department formerly called "Store"): naming and every page.
 */
import { expect, test } from '@playwright/test';
import { goTo, signedIn, type Session } from '../support/workspace';

let manager: Session;
test.beforeAll(async ({ browser }) => {
  manager = await signedIn(browser, 'adeyinka');
});
test.afterAll(async () => manager.context.close());

test('the workspace is called Manager workspace, never Store', async () => {
  const { page } = manager;
  await expect(page.locator('header.sw-topbar')).toContainText('Manager workspace');
  await expect(page.locator('aside, nav').first()).toContainText('Manager workspace');
  await expect(page.locator('body')).not.toHaveText(/\bStore\b/);
});

for (const [link, heading] of [
  ['Record delivery', /Record a delivery|Record delivery/],
  ['Receiving ledger', /Receiving ledger/],
  ['Purchase orders', /Purchase orders/],
  ['Stock', /Raw-material stock/],
  ['Incidents', /Incidents/],
  ['Activity', /Activity/],
  ['Shift', /Shift/],
  ['Cash', /Cash/],
] as const)
  test(`${link} opens with the design heading`, async () => {
    const { page } = manager;
    await goTo(page, link);
    const title = page.getByRole('heading', { level: 1 });
    await expect(title).toHaveText(heading);
    // Department and branch live in the topbar, not above the title.
    await expect(page.locator('.pg-kicker').first()).toHaveCSS('width', '1px');
  });
