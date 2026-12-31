/**
 * @file The Dispatch shift: a count with no figure to aim at, locked once saved, explained when it
 * is off, then counted and accepted by the next lead.
 */
import { expect, test } from '@playwright/test';
import {
  acceptForm,
  blindForm,
  ensureOwnShift,
  fillCounts,
  savedForm,
  shiftView,
  stockCounts,
  waitingNotice,
  type Counts,
} from '../support/stock-shift';
import { goTo, signedIn, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let kamal: Session;
let ngozi: Session;
let counted: Counts = {};

test.beforeAll(async ({ browser }) => {
  kamal = await signedIn(browser, 'kamal');
  ngozi = await signedIn(browser, 'ngozi');
  await ensureOwnShift(kamal.page, ngozi.page, 'Kamal');
});
test.afterAll(async () => {
  await kamal.context.close();
  await ngozi.context.close();
});

test('the count is blind, then locked and compared', async () => {
  const { page } = kamal;
  const stock = await stockCounts(page);
  expect(await shiftView(page)).toBe('open');
  const form = blindForm(page);
  await expect(form).not.toContainText('Should be');
  await expect(page.getByRole('region', { name: 'This shift' })).toContainText('Batches accepted');
  await form.getByRole('button', { name: 'Save count' }).click();
  await expect(form.getByText('Count every item before you save')).toBeVisible();

  counted = { ...stock, 'Family Loaf': String(Number(stock['Family Loaf']) - 1) };
  await fillCounts(form, counted);
  await form.getByRole('button', { name: 'Save count' }).click();
  const saved = savedForm(page);
  await expect(saved).toContainText('1 short');
  await expect(saved.getByRole('textbox', { name: /counted$/ })).toHaveCount(0);
  await page.reload();
  await expect(saved).toContainText('1 short');

  await saved.getByRole('button', { name: 'Hand over' }).click();
  await expect(saved.getByText('Explain the difference before you hand over')).toBeVisible();
  await saved.getByLabel('What happened to the Family Loaf?').fill('One fell off the shelf');
  await saved.getByRole('button', { name: 'Hand over' }).click();
  await expect(waitingNotice(page)).toBeVisible();
});

test('the next lead counts, accepts and starts the next shift', async () => {
  const { page } = ngozi;
  await goTo(page, 'Overview');
  await page.reload();
  await expect(page.getByText('Kamal is handing over')).toBeVisible();
  expect(await shiftView(page)).toBe('accepting');
  const form = acceptForm(page);
  await expect(form).toContainText('One fell off the shelf');
  await fillCounts(form, counted);
  await form.getByRole('button', { name: 'Accept and start my shift' }).click();
  await expect(page.getByText(/^Ngozi, on shift since/)).toBeVisible();
  await expect(blindForm(page)).toBeVisible();

  await goTo(page, 'Logs');
  await expect(page.getByRole('table', { name: 'Logs' })).toContainText('Ngozi');
});
