# Week 2 Manual Test Checklist

Run this once the tasks in `.specs/week-2-completion/tasks.md` phases 1–4 are done. When every **blocker** item passes, Week 2 is complete and Week 3 can start.

- Spec: `.specs/week-2-completion/`
- Browser verification by Codex on 2026-12-21, using the local Week 2 working tree based on `369ca38`. User sign-off is below.

Checked items passed in Chrome against the isolated demo database. Browser skips are noted below. Items marked **[B]** are blockers.

**Names that changed in the redesign.** The steps below use the old ones.

| In the steps                | On screen now                                   |
| :-------------------------- | :---------------------------------------------- |
| Store workspace             | Manager workspace                               |
| Purchase orders             | Purchasing → Purchase orders                    |
| Receiving ledger            | Purchasing → Deliveries                         |
| Cash                        | Finances                                        |
| Record batch, "destination" | Sending to Dispatch is a separate step after it |

---

## 0. Setup

- [x] 0.1 Automated checks are green (spec task 1.6). Don't start manual testing on a red build.
- [x] 0.2 Start the database: `docker compose up -d`. Run migrations: `pnpm --filter @repo/api db:migrate`.
- [x] 0.3 Seed the demo tenant with operating data (owner database URL): `SEED_OPERATING_DEMO=1 pnpm --filter @repo/api db:seed`. This creates "Tally Artisan Bakery", its departments, materials, a product, opening stock and the customer "Grand Cafe".
- [x] 0.4 Seed staff accounts: `TENANT_NAME="Tally Artisan Bakery" pnpm --filter @repo/api exec tsx scripts/seed-staff.ts`. Password for all of them: `CadenceStaff123!`

  | Person   | Email                    | Role                  | Department |
  | :------- | :----------------------- | :-------------------- | :--------- |
  | Adeyinka | `adeyinka@adehlabs.test` | Manager               | Store      |
  | Adeola   | `adeola@adehlabs.test`   | Receptionist          | Reception  |
  | Adedayo  | `adedayo@adehlabs.test`  | Production supervisor | Production |
  | Bola     | `bola@adehlabs.test`     | Production supervisor | Production |
  | Kamal    | `kamal@adehlabs.test`    | Dispatch officer      | Dispatch   |
  | Ngozi    | `ngozi@adehlabs.test`    | Dispatch officer      | Dispatch   |

- [ ] 0.5 Owner sign-in. The seed creates `owner@tallybakery.local` **without a password**. Set one with "Forgot password" if mail is configured locally. Otherwise, use the manager for the business-admin sections and log the missing owner login as a finding.
- [x] 0.6 Start the API (`pnpm --filter @repo/api start:dev`) and the app (`pnpm dev:app`). Use a separate browser profile or private window for each person, so sessions don't mix.
- [x] 0.7 Note the opening raw materials in Store **Stock** and the finished product in business admin **Inventory**, using the Dispatch department row. Later steps check it against these numbers.

| Item        | Department | Opening qty |
| :---------- | :--------- | :---------- |
| Flour       | Store      | 200 kg      |
| Sugar       | Store      | 50 kg       |
| Family Loaf | Dispatch   | 40 each     |

---

## 1. Procurement and petty cash (Module 3), as Adeyinka (Store)

- [x] 1.1 **[B]** **Purchase orders → raise a PO** for a supplier with 2 lines. It appears with a number and status "Open". - first, the department is not store, rather, it is manager department, - there is no way to raise a PO against a supplier, - there is no place to take any action, is![alt text](image.png) - the ui is poor for recording cash that goes out and that is the only thing that can be done on the cash page, the page should be finances page, it should be able to record money received from the reception at the end of every day, then there is the option to reject or approve a decision yourself too, that is pure shit. on the admin page, I cannot do anything or approve anything on the payments page on the admin page.
- [x] 1.2 **Record delivery** against that PO: the lines pre-fill. Receive part of one line. The PO shows "Partially received".
- [x] 1.3 **[B]** Store **Stock** goes up by exactly the received quantities. **Receiving ledger** shows the receipt with supplier reference and total.
- [ ] 1.4 Try a receipt with quantity `0`, a negative cost, or no supplier reference. Each is refused with a clear message, and nothing is saved.
- [x] 1.5 **[B]** **Reverse** the receipt with a reason. Stock goes back down. The original receipt is still listed, marked reversed, with a linked reversal (nothing deleted).
- [ ] 1.6 Double-click submit, or submit twice quickly on a slow connection (DevTools → Network → Slow 3G). Only **one** receipt is created.
- [ ] 1.7 As Adeola (Reception), log an expense **under** the approval limit (Business Settings → expense approval amount). It is approved straight away.
- [x] 1.8 **[B]** Log an expense **over** the limit. It shows "Pending approval". As Adeyinka, approve it. The status changes and the approver is recorded.
- [ ] 1.9 A manager can't approve their own expense: log one as Adeyinka and confirm the approve action is refused.
- [x] 1.10 Reverse an approved expense. A negative record appears, and the original stays.

## 2. Production and yield (Module 4), as Adedayo (Production)

- [x] 2.1 **[B]** **Record batch**: pick Store as the source and Dispatch as the destination. Use 2 raw materials, 1 output with an expected quantity, and 1 waste line with a reason.
- [x] 2.2 **[B]** Store stock of each material goes down by exactly the amount used.
- [x] 2.3 **Batch records** shows the batch with output, waste and **yield variance** (actual minus expected) calculated correctly.
- [x] 2.4 Try to use more material than Store holds. It is refused, and no stock changes.
- [x] 2.5 **[B] Boundary:** nowhere in Adedayo's workspace are prices, sales, cash, orders or customer details visible. Check the navigation, tables and item pickers.
- [ ] 2.6 Reverse a batch while its transfer is still pending. Materials return to Store, and the transfer disappears from Dispatch's queue.

## 3. Transfer acceptance (Module 5), as Kamal (Dispatch)

- [x] 3.1 **Incoming stock** lists the pending transfer from 2.1, **without** the sent quantity (blind count).
- [x] 3.2 **[B]** Accept with the **same** count. Dispatch stock rises by that amount. The transfer leaves the queue.
- [x] 3.3 **[B]** For a second batch, accept with a **different** count. The count is locked and the page asks for a reason.
- [x] 3.4 Add a reason and accept. Dispatch stock rises by the **counted** amount. An intake-discrepancy incident appears under **Incidents**.
- [ ] 3.5 Open the same transfer in two windows and accept in both. Only one acceptance succeeds; the other gets a clear "already accepted" message.
- [x] 3.6 **[B] Boundary:** Kamal sees no money amounts, supplier costs or procurement data anywhere.

## 4. Orders, payments and credit (Module 6), as Adeola (Reception)

- [x] 4.1 **[B]** **New order** with 2 lines. The price comes from the catalogue (you can't type one). The total is correct to the kobo.
- [x] 4.2 **[B]** Pay with a **split tender**: part cash, part transfer with a bank reference. The order goes to "Paid, pending dispatch" and is **not** in Dispatch's queue yet.
- [ ] 4.3 A transfer tender without a bank reference is refused.
- [x] 4.4 For Grand Cafe, place an order paid partly by **debt** (credit) within the credit ceiling. It succeeds. **Customer credit** shows the new balance and the aging bucket.
- [x] 4.5 **[B]** Place a debt order that would take Grand Cafe **over** the ceiling. It is refused, and nothing is recorded.
- [x] 4.6 Record a **repayment** for Grand Cafe. The balance goes down. The ledger shows charge, repayment and running balance.
- [x] 4.7 **[B]** **Push to Dispatch** for the order from 4.2. It now appears in Kamal's **Orders to fulfil**.
- [x] 4.8 **Cancel** a separate unpushed paid order with a reason. Reversing payment entries appear. Use a debt order with no repayment applied to verify that cancellation reduces the customer balance.
- [ ] 4.9 You can't cancel or add payments to an order that has been pushed.
- [x] 4.10 **[B] Boundary:** Adeola sees no production, raw material, batch or fulfilment controls.

## 5. Dispatch fulfilment and stock counts (Module 7), as Kamal

- [x] 5.1 **[B]** **Orders to fulfil** shows only pushed orders, with items and quantities, and **no** prices, totals or customer contact details.
- [x] 5.2 **[B]** Fulfil the order. Its status becomes "Fulfilled". Dispatch stock goes down by the ordered quantities. Fulfilment actor and time are recorded.
- [ ] 5.3 Click fulfil twice, or in two windows. Stock goes down only **once**.
- [ ] 5.4 Fulfilling more than Dispatch holds is refused, and nothing changes.
- [x] 5.5 **Stock count**: enter a count that differs from the system figure. The count is saved with expected quantity and variance, and stock does **not** change.

## 6. Stock reconciles (all modules)

- [x] 6.1 **[B]** For each item in the 0.7 table, check: opening + received − used − reversed + accepted − fulfilled = the current balance in business admin **Inventory**. Write the numbers down:

| Item        | Opening | + In          | − Out                            | Expected | Shown   | Match? |
| :---------- | :------ | :------------ | :------------------------------- | :------- | :------ | :----- |
| Flour       | 200 kg  | 2 kg received | 2 kg reversed and 11 kg consumed | 189 kg   | 189 kg  | Yes    |
| Sugar       | 50 kg   | 0 kg          | 4 kg consumed                    | 46 kg    | 46 kg   | Yes    |
| Family Loaf | 40 each | 15 accepted   | 1 fulfilled                      | 54 each  | 54 each | Yes    |
|             |         |               |                                  |          |         |        |

- [ ] 6.2 **Activity** (history) lists each action above with the right person and time.

## 7. Business admin (new in this spec), as owner or Adeyinka

- [x] 7.1 **[B]** Open each **Operations** page: Inventory, Procurement, Production, Orders, Expenses and Credits. (Sales no longer exists; Payments is now Expenses.) Each shows real data from sections 1–5. None shows "Awaiting Backend API".
- [x] 7.2 Numbers on these pages match what the staff workspaces showed (spot-check 3 values).
- [ ] 7.3 **Orders** has status filters (All, Awaiting payment, At Reception, In Dispatch, Fulfilled, Cancelled). Each lists only matching orders, and a row shows a Payment chip.
- [ ] 7.3a Click an Orders row. A modal shows where the order is now (Reception, Dispatch or Fulfilled), whether it is paid, part paid or on credit, the tenders, items and history. Escape, the backdrop and the close button dismiss it, and focus returns to the row.
- [ ] 7.3b `/business/operations/sales` shows "Page not found". `/business/operations/payments` redirects to `/business/operations/expenses`.
- [ ] 7.3c Rows on Procurement, Production, Credits, Inventory and Expenses open a detail modal that looks the same. At 375 px each is a bottom sheet.
- [x] 7.4 Credits: selecting Grand Cafe shows the same balance and aging as Reception's **Customer credit**.
- [x] 7.5 The pages are read-only: no create, approve, reverse, push or fulfil buttons.
- [ ] 7.6 Paging works on a list with more than 25 rows (or the page size set in the UI).
- [x] 7.7 **Overview → Stock alerts** shows the discrepancy incident from 3.4, and any item at zero stock.
- [x] 7.8 **Overview → Sales trend** and **Reports → reconciliation** say which week they arrive in. They don't say "Awaiting Backend API".
- [x] 7.9 **[B]** Sign in as Kamal and Adedayo and try to open `/business/operations/orders` directly. Access is refused (no money shown).

## 8. Cross-cutting

- [x] 8.1 **[B] Tenant isolation:** register a second business with a new owner. None of Tally Artisan Bakery's items, orders, stock or customers are visible.
- [x] 8.2 Turn the network off (DevTools → Offline) and submit a form. A clear error appears, and no record is half-saved. (Offline queueing is Week 3; this only checks for a clean failure.)
- [x] 8.3 Check the main pages at 375 px (phone) and 1,440 px (desktop) widths. Nothing overlaps or is cut off.
- [ ] 8.4 Keyboard only: you can reach and submit the order and batch forms with Tab and Enter. Focus is visible.
- [x] 8.5 Money shows the tenant currency (NGN or ₦) with 2 decimal places, and no `NaN` or long floats appear anywhere.

---

## Verification notes

- Store created PO-000002 and partially received it through RCV-000002. Restoring stock created the linked reversal RCV-000003.
- Production recorded BAT-000001 and BAT-000002. Dispatch accepted 8 and 7 loaves, respectively. The second transfer generated an incident after Dispatch supplied a reason.
- Reception split ORD-000001 between NGN 500 cash and NGN 700 transfer. Dispatch saw it only after push and consumed one loaf on fulfilment. A separate cancelled credit order was absent from Sales.
- Grand Cafe’s balance and aging matched between Reception and business admin. After the reconciliation snapshot above, a separate batch used the remaining Sugar. The stock-alerts card showed both the discrepancy and the active zero Sugar balance.
- The expense approval and reversal passed on EXP-000001. The seeded approval limit is zero, so the below-threshold case needs a positive test setting.
- A second owner registered in the browser against the test-mode API. Email delivery was disabled, and the browser and API showed no data from the first business.

## Browser skips

| Steps                             | Reason                                                                                                                         |
| :-------------------------------- | :----------------------------------------------------------------------------------------------------------------------------- |
| 0.5, 1.7                          | The demo used the manager fallback, with mail disabled and the default zero expense threshold.                                 |
| 1.4, 4.3                          | The browser covered the zero-quantity receipt. The API E2E suite covered invalid cost and missing supplier or bank references. |
| 1.6, 1.9, 2.6, 3.5, 4.9, 5.3, 5.4 | Covered by automated operating tests. The browser run used the normal submission path and one active session per role.         |
| 6.2                               | The department feed has bounded event types. Audit history and the domain ledgers retain the other actions.                    |
| 7.6                               | Next offset page and movement cursor were tested with automated fixtures. The browser demo lists were smaller than one page.   |
| 8.4                               | The run used browser controls through Playwright. A keyboard-only pass remains for user verification.                          |

## Findings

| #   | Step     | What happened                                                                                                                                               | Expected                                                                                                 | Severity (blocker/major/minor) | Decision (fix now / defer to week N)                                           | Fixed in              |
| :-- | :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------- | :----------------------------- | :----------------------------------------------------------------------------- | :-------------------- |
| 1   | 0.5      | The demo owner has no password and local email delivery was disabled. The seeded manager completed the admin checks.                                        | An owner can complete the login flow in a mail-enabled environment.                                      | minor                          | Defer the mail-enabled owner login to Week 4 pilot verification.               | Manager fallback used |
| 2   | 0.7, 6.1 | The Dispatch workspace has Stock count. It has no Stock destination.                                                                                        | The checklist points to a reachable finished-stock read view.                                            | minor                          | Corrected the checklist to use business admin Inventory for Dispatch balances. | This checklist        |
| 3   | 4.8      | The API correctly refused cancellation after a repayment was applied to the order.                                                                          | Verify cancellation with an unpushed order that has no repayment.                                        | minor                          | Repeated with a separate order and verified its compensating entries.          | This checklist        |
| 4   | 6.2      | Department Activity covers permitted procurement, expense, inventory control and shift events. The checklist initially expected a single cross-module feed. | Verify cross-module history through the activity, audit and domain views provided to the relevant roles. | minor                          | Defer wider feed coverage to Week 3 reconciliation and incident work.          |                       |

## Sign-off

- [x] Every **[B]** item passed in the Chrome run.
- [x] Every recorded finding is fixed or deferred with a target week.
- [ ] `docs/tasks.md` Week 2 status confirmed as **Completed**.

Signed: __________ Date: __________
