/**
 * @file Signs each seeded account in once through the real login form and saves its session, so
 * the specs start already authenticated.
 */
import { expect, test as setup } from '@playwright/test';
import { ACCOUNTS, PASSWORD, authFile, type AccountKey } from './support/accounts';

for (const key of Object.keys(ACCOUNTS) as AccountKey[]) {
  setup(`sign in as ${key}`, async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email or Username').fill(ACCOUNTS[key].email);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Login' }).click();
    const expectedUrl =
      key === 'owner' ? /\/business\/dashboard/ : /\/workspace\/[0-9a-f-]+/;
    await expect(page).toHaveURL(expectedUrl);
    await page.context().storageState({ path: authFile(key) });
  });
}
