/** @file The day's money: recording it, who may approve it, and taking it back. */
import { expect, test, type Page } from '@playwright/test';
import { apiAs } from '../support/api';
import { toast, workspaceOf } from '../support/manager';
import { amountOf, goTo, signedIn, unique, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let manager: Session;
let cashier: Session;
test.beforeAll(async ({ browser }) => {
  manager = await signedIn(browser, 'adeyinka');
  cashier = await signedIn(browser, 'adeola');
});
test.afterAll(async () => {
  await manager.context.close();
  await cashier.context.close();
});

/** A figure from the day's line, once it has loaded. */
async function dayTotal(page: Page, label: string): Promise<number> {
  const part = page.locator('.cd-balance').first().locator('div', { hasText: label }).last();
  return Number(amountOf((await part.innerText()).replace(label, '')));
}
const records = (page: Page) => page.getByRole('table', { name: 'Money records' });

test('money in raises the day’s total, and taking it back puts it right', async () => {
  const { page } = manager;
  const reason = unique('Empty sacks');
  await goTo(page, 'Finances');
  const before = await dayTotal(page, 'Other income');
  await page.getByRole('button', { name: 'Record money in' }).click();
  await page.getByRole('button', { name: 'Save money in' }).click();
  await expect(page.getByText('Choose where it came from')).toBeVisible();
  await page.getByLabel('Amount').fill('1250.50');
  await page.getByLabel('Where it came from').selectOption('SCRAP_SALES');
  await page.getByRole('radio', { name: 'Bank transfer' }).check({ force: true });
  await page.getByLabel('Reason').fill(reason);
  await page.getByRole('button', { name: 'Save money in' }).click();
  await expect(toast(page, '₦1,250.50 in, recorded')).toBeVisible();
  await expect.poll(() => dayTotal(page, 'Other income')).toBeCloseTo(before + 1250.5, 2);
  await expect(
    records(page)
      .getByRole('row', { name: new RegExp(reason) })
      .first()
  ).toContainText('+₦1,250.50');

  await page.getByRole('button', { name: reason, exact: true }).click();
  await page.getByRole('button', { name: 'Take it back' }).click();
  await page.getByLabel('Reason').fill('Recorded by a test');
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expect(toast(page, 'taken back')).toBeVisible();
  await expect.poll(() => dayTotal(page, 'Other income')).toBeCloseTo(before, 2);
  // Both records stay.
  await expect(records(page)).toContainText(`Taken back: ${reason}`);
});

test('large spending waits for someone else', async () => {
  const { page } = manager;
  const reason = unique('New mixer');
  await goTo(page, 'Finances');
  const before = await dayTotal(page, 'Paid out');
  await page.getByRole('button', { name: 'Record money out' }).click();
  await page.getByLabel('Amount').fill('900000');
  await page.getByLabel('Category').selectOption('REPAIRS');
  await page.getByRole('radio', { name: 'Bank transfer' }).check({ force: true });
  await page.getByLabel('Reason').fill(reason);
  await page.getByRole('button', { name: 'Save money out' }).click();
  await expect(toast(page, 'waiting for approval')).toBeVisible();
  await page.getByRole('button', { name: reason, exact: true }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toContainText('You recorded this, so someone else has to approve it');
  await expect(drawer.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await dayTotal(page, 'Paid out')).toBeCloseTo(before, 2);
});

test('approves and rejects what Reception asked for, from the overview', async () => {
  const { page } = manager;
  const reception = await apiAs(cashier.page);
  const ask = (reason: string) =>
    reception.send('POST', '/expenses', {
      departmentId: workspaceOf(cashier.page),
      category: 'FUEL',
      method: 'TRANSFER',
      amount: '750000',
      reason,
    });
  const [yes, no] = [unique('Diesel'), unique('Party')];
  await ask(yes);
  await ask(no);
  await goTo(page, 'Finances');
  await page.reload();
  await page.getByRole('button', { name: yes, exact: true }).click();
  await page.getByRole('button', { name: 'Approve ₦750,000.00' }).click();
  await expect(toast(page, '₦750,000.00 approved')).toBeVisible();

  await page.getByRole('button', { name: no, exact: true }).click();
  await page.getByRole('button', { name: 'Reject' }).click();
  await page.getByLabel('Reason').fill('Not a business cost');
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(records(page).getByRole('row', { name: new RegExp(no) })).toContainText('Rejected');

  // Put the day back, so repeated runs do not pile up spending.
  await page.getByRole('button', { name: yes, exact: true }).click();
  await page.getByRole('button', { name: 'Take it back' }).click();
  await page.getByLabel('Reason').fill('Recorded by a test');
  await page.getByRole('button', { name: 'Take it back' }).click();
  await expect(toast(page, 'taken back')).toBeVisible();
});

test('an earlier day is one tap away and survives a reload', async () => {
  const { page } = manager;
  await goTo(page, 'Finances');
  await page.getByRole('button', { name: 'Previous day' }).click();
  await expect(page.getByText('Net for the day')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Net for the day')).toBeVisible();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.getByText('Net today')).toBeVisible();
});
