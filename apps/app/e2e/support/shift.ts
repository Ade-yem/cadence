/**
 * @file Drives the Reception shift page and the two-person handover through the real UI. The
 * helpers cope with whatever state earlier runs left the shift in.
 */
import { expect, type Page } from '@playwright/test';
import { amountOf, fact, goTo } from './workspace';

export const FLOAT = '10000';

export const countForm = (page: Page) => page.getByRole('form', { name: 'Count and hand over' });
export const acceptForm = (page: Page) => page.getByRole('form', { name: 'Accept the drawer' });
const openForm = (page: Page) => page.getByRole('form', { name: 'Open a shift' });
export const waitingNotice = (page: Page) =>
  page.getByText('Waiting for the next lead to count and accept');

export async function openShiftPage(page: Page): Promise<void> {
  await goTo(page, 'Shift');
  await expect(page.getByRole('heading', { name: 'Shift', level: 1 })).toBeVisible();
  await expect(page.getByText('Loading the shift…')).toHaveCount(0);
}

export type ShiftView = 'none' | 'open' | 'waiting' | 'accepting';

/** What this signed-in person can currently do with the department's shift. */
export async function shiftView(page: Page): Promise<ShiftView> {
  // The other person changes the shift from their own browser; reload to see their latest step.
  await page.reload();
  await openShiftPage(page);
  const states: [ShiftView, ReturnType<Page['locator']>][] = [
    ['none', openForm(page)],
    ['open', countForm(page)],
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

export async function openShift(page: Page, float = FLOAT): Promise<void> {
  await page.getByLabel('Cash in the drawer now').fill(float);
  await page.getByRole('button', { name: 'Open shift' }).click();
  await expect(countForm(page)).toBeVisible();
}

/** The cash the drawer should hold, as the page shows it. */
export const expectedCash = async (page: Page): Promise<string> =>
  amountOf(await fact(countForm(page), 'Should be'));

/** Counts the drawer, explaining any difference, and hands it over. Returns the count. */
export async function handOver(
  page: Page,
  { count, note = 'Counted twice.' }: { count?: string; note?: string } = {}
): Promise<string> {
  const form = countForm(page);
  const counted = count ?? (await expectedCash(page));
  await form.getByLabel('Cash you counted').fill(counted);
  const explain = form.getByLabel('What happened?');
  if (await explain.isVisible()) await explain.fill(note);
  await form.getByRole('button', { name: 'Hand over' }).click();
  await expect(waitingNotice(page)).toBeVisible();
  return counted;
}

/** Accepts with the count the outgoing lead gave, which this page also shows. */
export async function acceptHandover(page: Page, count?: string): Promise<void> {
  const panel = page.getByRole('region', { name: 'Your count' });
  const theirs = amountOf(await panel.locator('dd').first().innerText());
  await acceptForm(page)
    .getByLabel('Cash you counted')
    .fill(count ?? theirs);
  await acceptForm(page).getByRole('button', { name: 'Accept and close shift' }).click();
  await expect(openForm(page)).toBeVisible();
}

/**
 * Leaves an OPEN shift that `outgoing` can hand over. Whoever submitted a pending handover is
 * accepted by the other person, who then opens the next shift.
 */
export async function ensureOpenShift(outgoing: Page, incoming: Page): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const view = await shiftView(outgoing);
    if (view === 'open') {
      // A handover an earlier run sent back is finished first, so a fresh shift starts.
      if (!(await outgoing.getByText(/reported a problem with the drawer/).isVisible())) return;
      await handOver(outgoing);
      continue;
    }
    if (view === 'accepting') await acceptHandover(outgoing);
    if (view === 'none' || view === 'accepting') {
      await openShift(outgoing);
      return;
    }
    // Our own earlier handover is waiting: the other lead accepts it and opens the next shift.
    expect(await shiftView(incoming)).toBe('accepting');
    await acceptHandover(incoming);
    await openShift(incoming);
  }
}
