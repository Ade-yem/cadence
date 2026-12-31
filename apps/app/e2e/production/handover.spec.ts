/**
 * @file The Production shift: the outgoing lead counts the materials, the next lead counts them too,
 * sends the count back once, accepts it, and starts the next shift from it.
 */
import { expect, test } from '@playwright/test';
import {
  acceptForm,
  countForm,
  ensureOwnShift,
  expectedCounts,
  fillCounts,
  shiftView,
  waitingNotice,
  type Counts,
} from '../support/stock-shift';
import { goTo, signedIn, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let adedayo: Session;
let bola: Session;
let counted: Counts = {};

test.beforeAll(async ({ browser }) => {
  adedayo = await signedIn(browser, 'adedayo');
  bola = await signedIn(browser, 'bola');
  await ensureOwnShift(adedayo.page, bola.page, 'Adedayo');
});
test.afterAll(async () => {
  await adedayo.context.close();
  await bola.context.close();
});

test('the overview says who is on shift', async () => {
  await goTo(adedayo.page, 'Overview');
  await expect(adedayo.page.getByText(/^On shift since/)).toBeVisible();
  await bola.page.reload();
  await goTo(bola.page, 'Overview');
  await expect(bola.page.getByText(/^Adedayo is on shift since/)).toBeVisible();
});

test('a difference must be explained before handing over', async () => {
  const { page } = adedayo;
  expect(await shiftView(page)).toBe('open');
  const form = countForm(page);
  await form.getByRole('button', { name: 'Hand over' }).click();
  await expect(form.getByText('Count every item before you hand over')).toBeVisible();

  const expected = await expectedCounts(page);
  counted = { ...expected, Flour: String(Number(expected.Flour) - 1) };
  await fillCounts(form, counted);
  await expect(form.getByText('1 kg short')).toBeVisible();
  await form.getByRole('button', { name: 'Hand over' }).click();
  await expect(form.getByText('Explain the difference before you hand over')).toBeVisible();
  await form.getByLabel('What happened to the Flour?').fill('Spilled while weighing');
  await form.getByRole('button', { name: 'Hand over' }).click();
  await expect(waitingNotice(page)).toBeVisible();
  await expect(acceptForm(page)).toHaveCount(0);
});

test('the next lead counts too, and can send it back', async () => {
  const { page } = bola;
  await page.reload();
  await goTo(page, 'Overview');
  await expect(page.getByText('Adedayo is handing over')).toBeVisible();
  expect(await shiftView(page)).toBe('accepting');
  const form = acceptForm(page);
  await expect(form).toContainText('Spilled while weighing');
  await fillCounts(form, { ...counted, Flour: String(Number(counted.Flour) + 1) });
  await form.getByRole('button', { name: 'Accept and start my shift' }).click();
  await expect(form.getByText('Not what Adedayo counted. Count again.')).toBeVisible();
  await form.getByRole('button', { name: 'My count is different' }).click();
  const dialog = page.getByRole('dialog', { name: 'My count is different' });
  await dialog.getByLabel('What did you count?').fill('One kilogram more flour');
  await dialog.getByRole('button', { name: 'Send back' }).click();
  await expect(dialog).toHaveCount(0);

  const outgoing = adedayo.page;
  expect(await shiftView(outgoing)).toBe('open');
  await expect(outgoing.getByText('Bola counted something different')).toBeVisible();
  counted = await expectedCounts(outgoing);
  await fillCounts(countForm(outgoing), counted);
  await countForm(outgoing).getByRole('button', { name: 'Hand over' }).click();
  await expect(waitingNotice(outgoing)).toBeVisible();
});

test('accepting closes the shift and starts the next one', async () => {
  const { page } = bola;
  expect(await shiftView(page)).toBe('accepting');
  await fillCounts(acceptForm(page), counted);
  await acceptForm(page).getByRole('button', { name: 'Accept and start my shift' }).click();
  await expect(page.getByText(/^Bola, on shift since/)).toBeVisible();
  expect(await expectedCounts(page)).toEqual(counted);

  await goTo(page, 'Logs');
  await expect(page.getByRole('table', { name: 'Logs' })).toContainText('Bola');
});
