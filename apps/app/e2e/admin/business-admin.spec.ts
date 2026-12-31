/**
 * @file Playwright e2e suite for the Business Admin area (`admin` project).
 * Covers ADM-01.1, ADM-01.6, ADM-NF-05, and owner navigation across every implemented page.
 */
import { expect, test } from '@playwright/test';
import { authFile } from '../support/accounts';

test.describe('Business admin owner flows', () => {
  test.use({ storageState: authFile('owner') });

  test('redirects /business/departments/config to /business/departments', async ({ page }) => {
    await page.goto('/business/departments/config');
    await expect(page).toHaveURL(/\/business\/departments$/);
  });

  test('opens core business admin pages without errors', async ({ page }) => {
    const routes: Array<[string, RegExp]> = [
      ['/business/dashboard', /Overview|Finish setting up|Money across all branches/i],
      ['/business/reports', /Reports/i],
      ['/business/logs', /Logs/i],
      ['/business/operations/catalogue', /Catalogue/i],
      ['/business/staff', /Staff/i],
      ['/business/roles', /Roles/i],
      ['/business/departments', /Department/i],
      ['/business/branches', /Branch/i],
      ['/business/profile', /Business Profile/i],
      ['/business/me', /Your profile/i],
      ['/business/settings', /Business Settings/i],
    ];

    for (const [path, headingPattern] of routes) {
      await page.goto(path);
      await expect(page.locator('body')).toContainText(headingPattern);
      await expect(page.locator('body')).not.toContainText(/Workspace Page Not Found/i);
    }
  });

  test('has no horizontal overflow at 390 px phone width', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const path of ['/business/dashboard', '/business/reports', '/business/me', '/business/settings']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `Horizontal overflow on ${path}`).toBe(false);
    }
  });
});

test.describe('Business admin role boundaries', () => {
  test('production user cannot access /business/dashboard', async ({ browser }) => {
    const context = await browser.newContext({ storageState: authFile('adedayo') });
    const page = await context.newPage();
    await page.goto('/business/dashboard');
    await expect(page).not.toHaveURL(/\/business\/dashboard$/);
    await context.close();
  });

  test('dispatch user cannot access /business/dashboard', async ({ browser }) => {
    const context = await browser.newContext({ storageState: authFile('kamal') });
    const page = await context.newPage();
    await page.goto('/business/dashboard');
    await expect(page).not.toHaveURL(/\/business\/dashboard$/);
    await context.close();
  });
});
