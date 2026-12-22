/**
 * @file Split-tender entry shared by new orders and later payments.
 */
import React from 'react';
import { Field } from './kit';
import type { TenderDraft } from './tenders';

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
