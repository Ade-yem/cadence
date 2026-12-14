/**
 * @file Split-tender entry shared by new orders and later payments.
 */
import React from 'react';
import type { TenderType } from '@repo/shared';
import { isAmount, scaled } from '../../api/decimal';
import { Field } from './kit';

export interface TenderDraft {
  cash: string;
  transfer: string;
  reference: string;
  debt: string;
}
export const emptyTenders = (): TenderDraft => ({
  cash: '',
  transfer: '',
  reference: '',
  debt: '',
});

export interface Tender {
  tenderType: TenderType;
  amount: string;
  bankReference?: string;
}

/**
 * @description Turns the fields into tenders, or explains what is wrong. The server re-checks all of it.
 * @param outstanding Scaled amount still owed on the order.
 */
export function readTenders(
  draft: TenderDraft,
  { outstanding, hasCustomer }: { outstanding: bigint; hasCustomer: boolean }
): { tenders: Tender[] } | { problem: string } {
  const tenders: Tender[] = [];
  for (const [value, tenderType] of [
    [draft.cash, 'CASH'],
    [draft.transfer, 'TRANSFER'],
    [draft.debt, 'DEBT'],
  ] as const) {
    const amount = value.trim();
    if (!amount) continue;
    if (!isAmount(amount))
      return { problem: 'Enter each amount as a number above zero, without commas.' };
    if (tenderType === 'TRANSFER' && !draft.reference.trim())
      return { problem: 'Enter the transfer reference.' };
    if (tenderType === 'DEBT' && !hasCustomer)
      return { problem: 'Choose a customer to sell on credit.' };
    tenders.push({
      tenderType,
      amount,
      ...(tenderType === 'TRANSFER' ? { bankReference: draft.reference.trim() } : {}),
    });
  }
  if (tenders.reduce((sum, t) => sum + scaled(t.amount), 0n) > outstanding)
    return { problem: 'The payments add up to more than is outstanding.' };
  return { tenders };
}

export function TenderInputs({
  value,
  onChange,
  allowCredit = true,
}: {
  value: TenderDraft;
  onChange: (value: TenderDraft) => void;
  allowCredit?: boolean;
}): React.ReactElement {
  const input = (label: string, key: keyof TenderDraft, decimal = true) => (
    <Field label={label}>
      {(id) => (
        <input
          id={id}
          inputMode={decimal ? 'decimal' : 'text'}
          maxLength={100}
          value={value[key]}
          onChange={(e) => onChange({ ...value, [key]: e.target.value })}
        />
      )}
    </Field>
  );
  return (
    <>
      {input('Cash received', 'cash')}
      {input('Bank transfer', 'transfer')}
      {input('Transfer reference', 'reference', false)}
      {allowCredit && input('On credit', 'debt')}
    </>
  );
}
