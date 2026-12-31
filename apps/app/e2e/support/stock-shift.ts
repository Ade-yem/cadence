/**
 * @file Drives the shift page of a department that counts stock, and its two-person handover. The
 * helpers cope with whatever state earlier runs left the shift in.
 */
import { expect, type Page } from '@playwright/test';
import { goTo } from './workspace';

export const startForm = (page: Page) => page.getByRole('form', { name: 'Start your shift' });
export const countForm = (page: Page) => page.getByRole('form', { name: 'Count and hand over' });
/** Dispatch counts without seeing what should be there, then hands the saved count over. */
export const blindForm = (page: Page) => page.getByRole('form', { name: 'Count for handover' });
export const savedForm = (page: Page) => page.getByRole('form', { name: 'Hand over the count' });
export const acceptForm = (page: Page) => page.getByRole('form', { name: 'Accept the handover' });
export const waitingNotice = (page: Page) =>
  page.getByText('Waiting for the next lead to count and accept');

const number = (text: string): number => parseFloat(text.replace(/,/g, ''));

export type Counts = Record<string, string>;
export type ShiftView = 'none' | 'open' | 'saved' | 'waiting' | 'accepting';

/** Opens the page afresh, since the other lead works in their own browser. */
export async function shiftView(page: Page): Promise<ShiftView> {
  await goTo(page, 'Shift');
  await page.reload();
  const states: [ShiftView, ReturnType<Page['locator']>][] = [
    ['none', startForm(page)],
    ['open', countForm(page).or(blindForm(page))],
    ['saved', savedForm(page)],
    ['waiting', waitingNotice(page)],
    ['accepting', acceptForm(page)],
  ];
  return Promise.race(
    states.map(async ([name, locator]) => {
      await locator.waitFor({ state: 'visible' });
      return name;
    })
  );
}

/** What each item should be, as the page shows it. */
export async function expectedCounts(page: Page): Promise<Counts> {
  const counts: Counts = {};
  for (const line of await countForm(page).getByRole('listitem').all()) {
    const name = await line.locator('strong').innerText();
    counts[name] = String(number(await line.locator('[data-heading="Should be"]').innerText()));
  }
  return counts;
}

export async function fillCounts(
  form: ReturnType<typeof countForm>,
  counts: Counts
): Promise<void> {
  for (const [name, value] of Object.entries(counts))
    await form.getByLabel(`${name} counted`, { exact: true }).fill(value);
}

/** Every product Dispatch holds, from its Stock page. */
export async function stockCounts(page: Page): Promise<Counts> {
  await goTo(page, 'Stock');
  await page.reload();
  return tableCounts(page.getByRole('table', { name: 'Stock' }));
}

async function tableCounts(table: ReturnType<Page['locator']>): Promise<Counts> {
  const rows = table.locator('tbody tr');
  await expect(rows.first()).toContainText(/\d/);
  const counts: Counts = {};
  for (const row of await rows.all()) {
    const cells = await row.locator('td').allInnerTexts();
    counts[cells[0]!.trim()] = String(number(cells.at(-1)!));
  }
  return counts;
}

/** Fills every field: what the stock says, or nothing left for what it does not list. */
async function fillFromStock(page: Page, form: ReturnType<typeof countForm>, counts: Counts) {
  await expect(form).toBeVisible();
  for (const field of await form.getByRole('textbox', { name: /counted$/ }).all()) {
    const name = await field.evaluate((input: HTMLInputElement) =>
      (input.labels?.[0]?.textContent ?? '').replace(/ counted$/, '').trim()
    );
    await field.fill(counts[name] ?? '0');
  }
}

/** Hands over a count that Dispatch already saved, explaining any difference. */
async function handOverSaved(page: Page): Promise<void> {
  const why = savedForm(page).getByLabel(/^What happened to/);
  if (await why.isVisible()) await why.fill('Left by an earlier test');
  await savedForm(page).getByRole('button', { name: 'Hand over' }).click();
  await expect(waitingNotice(page)).toBeVisible();
}

/** Counts exactly what should be there and hands over. */
export async function handOver(page: Page): Promise<void> {
  if (await blindForm(page).isVisible()) {
    const counts = await stockCounts(page);
    await goTo(page, 'Shift');
    await fillFromStock(page, blindForm(page), counts);
    await blindForm(page).getByRole('button', { name: 'Save count' }).click();
    await expect(savedForm(page)).toBeVisible();
    return handOverSaved(page);
  }
  const counts = await expectedCounts(page);
  await fillCounts(countForm(page), counts);
  await countForm(page).getByRole('button', { name: 'Hand over' }).click();
  await expect(waitingNotice(page)).toBeVisible();
}

/** Starts a shift with the stock the department's own pages report. */
export async function startShift(page: Page): Promise<void> {
  const dispatch = await page
    .locator('.cd-sidebar nav')
    .getByRole('link', { name: 'Stock', exact: true })
    .isVisible();
  let counts: Counts;
  if (dispatch) counts = await stockCounts(page);
  else {
    await goTo(page, 'Overview');
    counts = await tableCounts(page.getByRole('table', { name: 'Materials left' }));
  }
  await goTo(page, 'Shift');
  await fillFromStock(page, startForm(page), counts);
  await startForm(page).getByRole('button', { name: 'Start shift' }).click();
  await expect(countForm(page).or(blindForm(page))).toBeVisible();
}

/** What the outgoing lead counted: what should be there, and the difference listed beside it. */
async function submittedCounts(page: Page): Promise<Counts> {
  const form = acceptForm(page);
  const said = await form.getByRole('region', { name: 'Accept' }).innerText();
  const counts: Counts = {};
  for (const line of await form.getByRole('listitem').all()) {
    const name = await line.locator('strong').innerText();
    const expected = number(await line.locator('[data-heading="Should be"]').innerText());
    const [, amount, way] = said.match(new RegExp(`${name}: ([\\d.,]+)[^\\n]* (short|over)`)) ?? [];
    const by = amount ? number(amount) * (way === 'short' ? -1 : 1) : 0;
    counts[name] = String(+(expected + by).toFixed(4));
  }
  return counts;
}

/** Leaves an open shift that `outgoing`, called `name`, started and can hand over. */
export async function ensureOwnShift(outgoing: Page, incoming: Page, name: string): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const view = await shiftView(outgoing);
    if (view === 'none') return startShift(outgoing);
    if (view === 'open') {
      const mine = await outgoing.getByText(`${name}, on shift since`).isVisible();
      const sentBack = await outgoing.getByText(/counted something different$/).isVisible();
      if (mine && !sentBack) return;
      // Whoever leads it hands it over, so the other person can start the next one.
      if (!mine) expect(await shiftView(incoming)).toBe('open');
      await handOver(mine ? outgoing : incoming);
      continue;
    }
    if (view === 'saved') {
      await handOverSaved(outgoing);
      continue;
    }
    // An earlier run may have handed over a difference, so accept what was counted, not what should be.
    const other = view === 'waiting' ? incoming : outgoing;
    if (view === 'waiting') expect(await shiftView(incoming)).toBe('accepting');
    await fillCounts(acceptForm(other), await submittedCounts(other));
    await acceptForm(other).getByRole('button', { name: 'Accept and start my shift' }).click();
    await expect(countForm(other).or(blindForm(other))).toBeVisible();
    if (other === outgoing) return;
  }
  throw new Error('The shift could not be brought to an open state.');
}
