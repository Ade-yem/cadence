/**
 * @file Drives the Reception shift page and the two-person handover through the real UI. The
 * helpers cope with whatever state earlier runs left the shift in.
 */
import { expect, type Page } from '@playwright/test';
import { amountOf, fact, goTo } from './workspace';

export const FLOAT = '10000';

export async function openShiftPage(page: Page): Promise<void> {
  await goTo(page, 'Shift');
  await expect(page.getByRole('heading', { name: 'Shift', level: 1 })).toBeVisible();
  await expect(page.getByText('Loading shift…')).toHaveCount(0);
}

export type ShiftView = 'none' | 'open' | 'waiting' | 'accepting';

/** What this signed-in person can currently do with the department's shift. */
export async function shiftView(page: Page): Promise<ShiftView> {
  // The other person changes the shift from their own browser; reload to see their latest step.
  await page.reload();
  await openShiftPage(page);
  const states: [ShiftView, ReturnType<Page['locator']>][] = [
    ['none', page.getByRole('form', { name: 'Open shift' })],
    ['open', page.getByRole('form', { name: 'Submit handover' })],
    ['waiting', page.getByText(/stays open until another receptionist accepts/i)],
    ['accepting', page.getByRole('form', { name: 'Accept handover' })],
  ];
  const found = await Promise.race(
    states.map(async ([name, locator]) => {
      await locator.waitFor({ state: 'visible' });
      return name;
    })
  );
  return found;
}

export async function openShift(page: Page, float = FLOAT): Promise<void> {
  await page.getByLabel(/opening float/i).fill(float);
  await page.getByRole('button', { name: 'Open shift' }).click();
  await expect(page.getByRole('form', { name: 'Submit handover' })).toBeVisible();
}

/** The cash the drawer should hold, as the page shows it. */
export async function expectedCash(page: Page): Promise<string> {
  return amountOf(
    await fact(
      page.getByRole('heading', { name: 'Cash drawer' }).locator('xpath=ancestor::section[1]'),
      'Expected cash'
    )
  );
}

/** Confirms every total and submits the count; adds a note when the page or server asks for one. */
export async function submitHandover(
  page: Page,
  {
    count,
    note = 'Counted against recorded sales and outflows.',
  }: { count?: string; note?: string } = {}
): Promise<string> {
  const form = page.getByRole('form', { name: 'Submit handover' });
  for (const box of await form.getByRole('checkbox').all()) await box.check();
  const counted = count ?? (await expectedCash(page));
  await form.getByLabel(/physical cash count/i).fill(counted);
  const explain = form.getByLabel(/explain the difference/i);
  if (await explain.isVisible()) await explain.fill(note);
  await form.getByRole('button', { name: /submit handover/i }).click();
  const waiting = page.getByText(/stays open until another receptionist accepts/i);
  // The server also asks for a reason when its own reconciliation differs from the count.
  await Promise.race([
    waiting.waitFor({ state: 'visible' }),
    explain.waitFor({ state: 'visible' }).then(async () => {
      if (!(await waiting.isVisible())) {
        await explain.fill(note);
        await form.getByRole('button', { name: /submit handover/i }).click();
      }
    }),
  ]);
  await expect(waiting).toBeVisible();
  return counted;
}

/** The count the outgoing lead submitted, as the incoming lead sees it. */
export async function submittedCount(page: Page): Promise<string> {
  return amountOf(
    await fact(
      page.getByRole('heading', { name: 'Cash drawer' }).locator('xpath=ancestor::section[1]'),
      'Counted cash'
    )
  );
}

export async function acceptHandover(page: Page, count?: string): Promise<void> {
  const form = page.getByRole('form', { name: 'Accept handover' });
  for (const box of await form.getByRole('checkbox').all()) await box.check();
  await form.getByLabel(/independent cash count/i).fill(count ?? (await submittedCount(page)));
  await form.getByRole('button', { name: /sign/i }).click();
  await expect(page.getByText('Shift closed. The handover was accepted.')).toBeVisible();
}

/**
 * Leaves an OPEN shift that `outgoing` can hand over. Whoever submitted a pending handover is
 * accepted by the other person, who then opens the next shift.
 */
export async function ensureOpenShift(outgoing: Page, incoming: Page): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const view = await shiftView(outgoing);
    if (view === 'open') {
      // A handover an earlier run flagged is resubmitted and accepted so a fresh shift starts.
      if (!(await outgoing.getByText(/flagged a discrepancy/i).isVisible())) return;
      await submitHandover(outgoing);
      continue;
    }
    if (view === 'none') {
      await openShift(outgoing);
      return;
    }
    if (view === 'accepting') {
      await acceptHandover(outgoing);
      await openShift(outgoing);
      return;
    }
    // Our own earlier handover is waiting: the other lead accepts it and opens the next shift.
    expect(await shiftView(incoming)).toBe('accepting');
    await acceptHandover(incoming);
    await openShift(incoming);
  }
}
