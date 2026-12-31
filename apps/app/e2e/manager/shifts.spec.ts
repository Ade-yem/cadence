/** @file Shifts: the schedule, the manager's own shift, and accepting for a department on its own. */
import { expect, test } from '@playwright/test';
import { homeOf, toast } from '../support/manager';
import {
  acceptForm,
  countForm,
  ensureOwnShift,
  expectedCounts,
  fillCounts,
  startForm,
} from '../support/stock-shift';
import { goTo, signedIn, type Session } from '../support/workspace';

test.describe.configure({ mode: 'serial' });

let manager: Session;
let adedayo: Session;
let bola: Session;
test.beforeAll(async ({ browser }) => {
  manager = await signedIn(browser, 'adeyinka');
  adedayo = await signedIn(browser, 'adedayo');
  bola = await signedIn(browser, 'bola');
});
test.afterAll(async () => {
  for (const { context } of [manager, adedayo, bola]) await context.close();
});

/** The Monday at least eight weeks ahead: far from any real plan, with days left after it. */
const planned = (() => {
  const date = new Date();
  date.setDate(date.getDate() + 56 + ((8 - date.getDay()) % 7));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
})();

test('plans a shift, sees it on the schedule, and takes it off again', async () => {
  const { page } = manager;
  await page.goto(`${homeOf(page)}/shifts?view=schedule&day=${planned}`);
  const schedule = page.getByRole('table', { name: 'Schedule' });
  const slot = schedule.getByRole('button', { name: /Reception, morning/ });
  await expect(slot).toBeVisible();
  if (/^Change/.test((await slot.getAttribute('aria-label'))!)) {
    await slot.click();
    await page.getByRole('button', { name: 'Take off' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await schedule.getByRole('button', { name: 'Assign Reception, morning' }).click();
  await page.getByLabel('Person').selectOption({ label: 'Tunde' });
  await page.getByRole('button', { name: 'Assign shift' }).click();
  await expect(toast(page, 'Tunde assigned to the morning')).toBeVisible();
  await page.reload();
  await schedule.getByRole('button', { name: 'Change Reception, morning: Tunde' }).click();
  await page.getByRole('button', { name: 'Take off' }).click();
  await expect(schedule.getByRole('button', { name: 'Assign Reception, morning' })).toBeVisible();
});

test('only people of the department can be chosen', async () => {
  const { page } = manager;
  await page.getByRole('button', { name: 'Assign Production, morning' }).click();
  const person = page.getByLabel('Person');
  await expect(person.getByRole('option', { name: 'Bola' })).toBeAttached();
  await expect(person.getByRole('option', { name: 'Tunde' })).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('starts the manager’s own shift with a count of materials and cash', async () => {
  const { page } = manager;
  await page.goto(`${homeOf(page)}/shift`);
  const start = startForm(page);
  await expect(start.or(countForm(page)).first()).toBeVisible();
  // An earlier run may have left it open; nobody else can accept a manager's shift here.
  if (await start.isVisible()) {
    await start.getByRole('button', { name: 'Start shift' }).click();
    await expect(start.getByText(/^Enter/).first()).toBeVisible();
    for (const field of await start.getByRole('textbox', { name: /counted$/ }).all())
      await field.fill('0');
    await start.getByRole('button', { name: 'Start shift' }).click();
  }
  await expect(countForm(page)).toBeVisible();
  await expect(page.getByText('Cash paid out')).toBeVisible();
  await goTo(page, 'Shifts');
  await expect(
    page.getByRole('table', { name: 'Shifts on now' }).getByRole('row', { name: /Adeyinka/ })
  ).toBeVisible();
});

test('counts and accepts for Production, without starting a shift there', async () => {
  const lead = adedayo.page;
  await ensureOwnShift(lead, bola.page, 'Adedayo');
  await goTo(lead, 'Shift');
  const counts = await expectedCounts(lead);
  await fillCounts(countForm(lead), counts);
  await countForm(lead).getByRole('button', { name: 'Hand over' }).click();
  await expect(lead.getByText('Waiting for the next lead to count and accept')).toBeVisible();

  const { page } = manager;
  await goTo(page, 'Shifts');
  await page.reload();
  await page.getByRole('link', { name: 'Count and accept Production' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Production handover' })).toBeVisible();
  await expect(page.getByText('Adedayo is handing over to you, Adeyinka.')).toBeVisible();
  await fillCounts(acceptForm(page), counts);
  await acceptForm(page).getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Shifts' })).toBeVisible();
  await expect(
    page.getByRole('table', { name: 'Shifts on now' }).getByRole('row', { name: /^Production/ })
  ).toContainText('Nobody');
  const latest = page.getByRole('table', { name: 'Handovers' }).locator('tbody tr').first();
  await expect(latest).toContainText('Production');
  await expect(latest).toContainText('Adeyinka');
  await latest.getByRole('button').click();
  await expect(page.getByRole('dialog', { name: 'Production handover' })).toContainText('Flour');
  await page.keyboard.press('Escape');
  // Leave Production working, as the other specs expect.
  await ensureOwnShift(lead, bola.page, 'Adedayo');
});
