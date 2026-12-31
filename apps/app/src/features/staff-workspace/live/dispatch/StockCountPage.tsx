/** @file A spot count of the shelf. It moves nothing; a manager reviews any difference. */
import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Button,
  Columns,
  EmptyMessage,
  Facts,
  FormLine,
  FormLines,
  Notice,
  PageHeader,
  Panel,
  TextAreaField,
  TextField,
} from '@repo/ui/kit';
import { isQuantity } from '../../../api/decimal';
import { parseStockCount } from '../../../api/operations';
import { plural, unitOf } from '../common';
import { useDraft, useOnline, useSubmit, type LiveContext } from '../kit-hooks';
import type { StockItem } from '../shift/StockShiftPage';

interface Draft {
  counts: Record<string, string>;
  note: string;
}
const emptyDraft = (): Draft => ({ counts: {}, note: '' });
const isDraft = (value: unknown): value is Draft => {
  const draft = value as Draft | null;
  return (
    typeof draft?.note === 'string' &&
    !!draft.counts &&
    Object.values(draft.counts).every((v) => typeof v === 'string')
  );
};

export function StockCountPage({
  context,
  items: products,
}: {
  context: LiveContext;
  items: readonly StockItem[];
}): React.ReactElement {
  const items = [...products].sort((a, b) => a.name.localeCompare(b.name));
  const { departmentId } = context.session;
  const [draft, setDraft, clear] = useDraft(context.session, 'stock-count', emptyDraft, isDraft);
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const entered = items.filter((item) => draft.counts[item.id]?.trim());
  const problem = (item: StockItem) => {
    const value = draft.counts[item.id]?.trim();
    if (!value || isQuantity(value, item.uom, { allowZero: true })) return null;
    return item.uom === 'EACH' ? 'Enter a whole number, or 0' : 'Enter what you counted, or 0';
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!entered.length || entered.some(problem)) return;
    const saved = await submit(
      '/api/v1/inventory/counts',
      {
        departmentId,
        lines: entered.map((item) => ({
          itemId: item.id,
          countedQuantity: draft.counts[item.id]!.trim(),
        })),
        ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
      },
      parseStockCount
    );
    if (!saved) return;
    toast.success(`Count of ${plural(entered.length, 'product')} saved`);
    clear();
    setChecked(false);
  };

  return (
    <>
      <PageHeader
        title="Stock count"
        description="Count the shelf. The expected figure is hidden so your count is independent."
        back={{ to: `/workspace/${departmentId}/stock`, label: 'Stock' }}
      />
      {items.length === 0 ? (
        <Panel>
          <EmptyMessage title="There is nothing to count yet">
            Products appear here once they are in the catalogue.
          </EmptyMessage>
        </Panel>
      ) : (
        <form onSubmit={save} noValidate aria-label="Stock count">
          <Columns>
            <Panel>
              <FormLines layout="check" headings={[{ label: 'Product' }, { label: 'Counted' }]}>
                {items.map((item) => (
                  <FormLine key={item.id}>
                    <strong>{item.name}</strong>
                    <TextField
                      label={`${item.name} counted`}
                      hideLabel
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="Not counted"
                      unit={unitOf(item.uom)}
                      value={draft.counts[item.id] ?? ''}
                      onChange={(value) =>
                        setDraft((now) => ({
                          ...now,
                          counts: { ...now.counts, [item.id]: value },
                        }))
                      }
                      error={checked ? problem(item) : null}
                    />
                  </FormLine>
                ))}
              </FormLines>
            </Panel>
            <Panel title="Save the count" padded>
              <div className="cd-form">
                <Facts
                  items={[{ label: 'Counted', value: `${entered.length} of ${items.length}` }]}
                />
                <TextAreaField
                  label="Notes"
                  optional
                  maxLength={500}
                  value={draft.note}
                  onChange={(note) => setDraft((now) => ({ ...now, note }))}
                />
                <p className="cd-hint">
                  Saving does not change stock. A manager reviews any difference.
                </p>
                {checked && !entered.length && (
                  <Notice tone="problem" title="Count at least one product first" />
                )}
                {error && <Notice tone="problem" title={error} />}
                <Button type="submit" tone="primary" wide busy={busy} disabled={!online}>
                  Save count
                </Button>
              </div>
            </Panel>
          </Columns>
        </form>
      )}
    </>
  );
}
