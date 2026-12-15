/**
 * @file Petty cash: record an expense; managers review and decide.
 */
import React, { useState } from 'react';
import { EXPENSE_CATEGORIES, type CashExpenseDto, type ExpenseCategory } from '@repo/shared';
import { formatMoney, isAmount } from '../../api/decimal';
import { parseExpense } from '../../api/operations';
import { StaffHeading } from '../StaffPages';
import { Confirmation, Field, ListState, Problem, SubmitButton } from './kit';
import { can, useDraft, useList, useOnline, useSubmit, type LiveContext } from './kit-hooks';

interface Draft {
  category: ExpenseCategory;
  amount: string;
  reason: string;
  payee: string;
}
const emptyDraft = (): Draft => ({ category: 'FUEL', amount: '', reason: '', payee: '' });
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    !!d &&
    EXPENSE_CATEGORIES.includes(d.category) &&
    [d.amount, d.reason, d.payee].every((v) => typeof v === 'string')
  );
};

const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

export function ExpensesPage({ context }: { context: LiveContext }): React.ReactElement {
  const { session } = context;
  const canCreate = can(session, 'expenses:create');
  const canRead = can(session, 'expenses:read');
  const canApprove = can(session, 'expenses:approve');
  const list = useList(context, '/api/v1/expenses', parseExpense, canRead);
  const [draft, setDraft, clear] = useDraft(session, 'expense', emptyDraft, isDraft);
  const entry = useSubmit(context);
  const decision = useSubmit(context);
  const online = useOnline();
  const [saved, setSaved] = useState<string | null>(null);
  const set = (key: keyof Draft) => (value: string) =>
    setDraft((d) => ({ ...d, [key]: value }) as Draft);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaved(null);
    if (!isAmount(draft.amount.trim()))
      return entry.setError('Enter an amount above zero, with at most 4 decimal places.');
    if (!draft.reason.trim()) return entry.setError('Explain what the money was for.');
    const expense = await entry.submit(
      '/api/v1/expenses',
      {
        departmentId: session.departmentId,
        category: draft.category,
        amount: draft.amount.trim(),
        reason: draft.reason.trim(),
        ...(draft.payee.trim() ? { payee: draft.payee.trim() } : {}),
      },
      parseExpense
    );
    if (!expense) return;
    clear();
    setSaved(
      `${expense.number} recorded. ${expense.status === 'APPROVED' ? 'It is within the approved limit.' : 'It is waiting for approval.'}`
    );
    if (canRead) list.reload();
  };

  const decide = async (expense: CashExpenseDto, action: 'approve' | 'reject') => {
    setSaved(null);
    const result = await decision.submit(
      `/api/v1/expenses/${expense.id}/${action}`,
      { expectedVersion: expense.version },
      parseExpense
    );
    if (result) setSaved(`${result.number} ${action === 'approve' ? 'approved' : 'rejected'}.`);
    list.reload();
  };

  return (
    <>
      <StaffHeading title="Petty cash" description="Small cash payments, with a reason for each." />
      <Confirmation message={saved} />
      {canCreate && (
        <form className="sw-panel sw-detail" onSubmit={onSubmit} noValidate>
          <Field label="Category">
            {(id) => (
              <select
                id={id}
                value={draft.category}
                onChange={(e) => set('category')(e.target.value)}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {label(c)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Amount">
            {(id) => (
              <input
                id={id}
                inputMode="decimal"
                value={draft.amount}
                onChange={(e) => set('amount')(e.target.value)}
              />
            )}
          </Field>
          <Field label="Reason">
            {(id) => (
              <input
                id={id}
                maxLength={500}
                value={draft.reason}
                onChange={(e) => set('reason')(e.target.value)}
              />
            )}
          </Field>
          <Field label="Paid to (optional)">
            {(id) => (
              <input
                id={id}
                maxLength={160}
                value={draft.payee}
                onChange={(e) => set('payee')(e.target.value)}
              />
            )}
          </Field>
          <Problem message={entry.error} />
          <SubmitButton busy={entry.busy} online={online}>
            Record expense
          </SubmitButton>
        </form>
      )}
      <Problem message={decision.error} />
      {canRead && (
        <ListState list={list} empty="No expenses have been recorded.">
          <section className="sw-panel sw-table-scroll">
            <table className="sw-table">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>For</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {list.rows?.map((expense) => (
                  <tr key={expense.id}>
                    <td>{expense.number}</td>
                    <td>
                      {label(expense.category)}: {expense.reason}
                    </td>
                    <td>{formatMoney(expense.amount, expense.currency)}</td>
                    <td>
                      {label(expense.status)}
                      {canApprove && expense.status === 'PENDING_APPROVAL' && (
                        <>
                          <button
                            className="sw-quiet"
                            disabled={decision.busy || !online}
                            aria-label={`Approve ${expense.number}`}
                            onClick={() => void decide(expense, 'approve')}
                          >
                            Approve
                          </button>
                          <button
                            className="sw-quiet"
                            disabled={decision.busy || !online}
                            aria-label={`Reject ${expense.number}`}
                            onClick={() => void decide(expense, 'reject')}
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </ListState>
      )}
    </>
  );
}
