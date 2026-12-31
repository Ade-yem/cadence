# Week 2 review

Checked on 30 December 2026 in Chrome, against a separate local database with the demo and staff seeds. The app included the uncommitted changes in the working tree. No app code was changed.

**Verdict: Week 2 is not finished.** The API and ledgers are sound. The screens on top of them are inconsistent, some jobs cannot be done at all, and a newly registered business locks out its manager.

The proposed screens are in [mockups/index.html](mockups/index.html).

## What is right

- Stock balances equalled the sum of their movements for every item checked.
- Double-clicking Record delivery saved one delivery.
- Using more material than the store holds is refused, and stock stays the same.
- Nobody can approve their own spending.
- Dispatch never sees the quantity sent, and sees no money.
- Production and Reception were refused every page tried outside their role.
- Every page loaded at 1,440 px and 375 px without console errors or failed requests.
- An order can be taken with the keyboard alone, and the batch form's submit button can be reached.

## What is wrong

### Stops people working

| #   | Problem                                                                                                                                                                                    | Cause                                                                                                                   |
| :-- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| 1   | A manager in the new "Manager" department sees "Workspace unavailable". New businesses are given this department. ([screenshot](week-2-review/manager-locked-out.png))                     | `tenant-template-seeder.service.ts` creates type `MANAGER`, which `DEPARTMENT_TYPES` and `departmentKind()` do not know |
| 2   | A transfer gets stuck if Dispatch miscounts and reloads. The server accepts only the first count, and the page does not show what it was. ([screenshot](week-2-review/transfer-stuck.png)) | `lockedCount` is saved but never sent to the page                                                                       |
| 3   | No screen creates or edits products, materials or prices, so a new business cannot sell.                                                                                                   | API exists, no screen                                                                                                   |
| 4   | The text on the Record batch and Stock count buttons cannot be read. Contrast is 1.21 to 1; the minimum is 4.5. ([screenshot](week-2-review/record-batch-button.png))                      | Dark text on dark green                                                                                                 |

### Makes work slow or misleading

| #   | Problem                                                                                                                                                                          |
| :-- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5   | Order quantities go up one click at a time. 200 loaves is 200 clicks.                                                                                                            |
| 6   | The Cash page records money out only. Money received is not shown.                                                                                                               |
| 7   | No screen changes a credit limit, edits a supplier, reverses a batch or corrects stock.                                                                                          |
| 8   | Form mistakes appear only as a pop-up, which can cover the form. Making the same mistake twice shows nothing the second time. ([screenshot](week-2-review/cash-error-toast.png)) |
| 9   | If orders fail to load, the page says "Loading records…" for ever, with no retry. ([screenshot](week-2-review/orders-failed-load.png))                                           |
| 10  | Refusing your own expense says "You do not have access to this workspace" instead of the real reason.                                                                            |
| 11  | "Open shift" on the Production overview returns to the same page. Production has no shift page.                                                                                  |
| 12  | Dispatch has no stock page.                                                                                                                                                      |
| 13  | The batch form does not show how much material is left.                                                                                                                          |

### Looks unfinished

| #   | Problem                                                                                                                                                    |
| :-- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 14  | Titles, corners, buttons and sidebars differ between areas, because three styling systems are in use.                                                      |
| 15  | Units appear as `KILOGRAM` and `EACH`. Settings shows `0.0000` for money.                                                                                  |
| 16  | Text meant for developers is on screen, such as "Tenant Session Context".                                                                                  |
| 17  | The owner's overview opens with counts of branches and roles, and a chart that says it arrives in Week 4. ([screenshot](week-2-review/owner-overview.png)) |
| 18  | Department Config and Shift Scheduling are empty pages. The notification bell does nothing.                                                                |
| 19  | Every page has two nested main landmarks, which confuses screen readers.                                                                                   |

### Code and setup

- About 9,000 lines of old workspace code are never used.
- CI calls `pnpm test:e2e`, which does not exist. Playwright does not run in CI.
- `SEED_OPERATING_DEMO=1`, step 0.3 of the checklist, no longer does anything.
- Starter Yearly was seeded at ₦1,650,000. Decided, per month and per year (12 months less 10%): Starter ₦45,000 and ₦486,000, Growth ₦50,000 and ₦540,000, Enterprise ₦65,000 and ₦702,000. The seed is corrected; databases seeded earlier keep the old price until it is changed there.

## Pages by role

"Pass" means the page loaded and its main job was completed. "Loads" means it opened without errors but its actions were not tried.

| Role       | Pass                                                         | Fail                                                                             | Loads                                                                                                 |
| :--------- | :----------------------------------------------------------- | :------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| Manager    | Record delivery, purchase orders, stock, incidents, activity | Overview when in the Manager department (1), Cash (6, 8)                         | Receiving ledger (reverse button present, not pressed), suppliers, material catalogue, shift, profile |
| Production | Batch records                                                | Record batch (4, 13; the batch does save), overview (11)                         | Catalogue, profile                                                                                    |
| Dispatch   | None                                                         | Incoming stock (2), stock count (4; the count does save)                         | Overview, orders to fulfil, catalogue, profile                                                        |
| Reception  | Order and payment                                            | New order (5), orders (9)                                                        | Overview, credit, customers, shift, logs, catalogue, profile                                          |
| Owner      | None                                                         | Overview (17), department config and shifts (18), settings (15), departments (1) | Six operations pages, staff, roles, branches, reports, profile, subscription                          |

## Automated tests

These ran with the uncommitted changes in place. They were not compared with the last commit.

| Suite          | Pass | Fail | Main causes                                                         |
| :------------- | ---: | ---: | :------------------------------------------------------------------ |
| API unit       |  229 |    1 | Expects 4 departments, now 5                                        |
| App unit       |  819 |   79 | Messages moved to pop-ups, renamed navigation, changed colour token |
| API end to end |  473 |   10 | Department count in at least 2. The cause of 8 is not yet traced    |
| Playwright     |   23 |   11 | 1 skipped and 11 not run. The same 11 failed on a second run        |

One untraced API failure matters most: the test that an item with no price, or in another currency, is refused. The order was accepted.

## Not checked in the browser

| Item                                       | Covered by an API test?                                       |
| :----------------------------------------- | :------------------------------------------------------------ |
| Accepting one transfer in two windows      | Attempted, blocked by problem 2                               |
| Fulfilling twice, or more than is in stock | The ledger refuses overdrawn stock; the screen was not tested |
| Credit limit, repayment, cancelling        | Yes for credit limit and reversals                            |
| Partly received purchase order             | Yes                                                           |
| One business seeing another's data         | Yes                                                           |
| Shift handover                             | Playwright, with one failing test                             |
| Submitting the batch form by keyboard      | No                                                            |

## Way forward

1. Approve the mockups, all together or area by area.
2. Fix problems 1 to 4 first, whichever area is approved.
3. Build the shared pieces, then Reception, Production, Dispatch, Manager and business admin, with tests for each.
4. Add the missing API work: other income, one view of money in and out, and material balances for Production.
5. Remove the unused code, then re-run the full checklist.
