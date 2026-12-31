/**
 * @file Records a batch: materials used and what is left of them, goods made, and waste. Saving
 * takes the materials out of stock; the goods wait here until they are sent. Never shows money.
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import type { ProductionOptionsDto } from '@repo/shared';
import {
  Button,
  Columns,
  EmptyMessage,
  Facts,
  FormLine,
  FormLines,
  LineCell,
  Notice,
  PageHeader,
  Panel,
  SelectField,
  Shortfall,
  TextAreaField,
  TextField,
} from '@repo/ui/kit';
import { parseBatch, parseProductionOptions } from '../../../api/operations';
import { measure, unitOf } from '../common';
import { useDraft, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import {
  WASTE_OPTIONS,
  againstText,
  checkDraft,
  emptyDraft,
  gapText,
  isDraft,
  isShort,
  newMade,
  newUsed,
  newWaste,
  type BatchDraft,
  type Item,
} from './model';

type Lists = 'materials' | 'outputs' | 'waste';

const DESCRIPTION =
  'Enter what you used and count what is left. Saving takes the materials out of stock.';
const choices = (items: readonly Item[]) =>
  items.map((item) => ({ value: item.id, label: item.name }));

export function RecordBatchPage({ context }: { context: LiveContext }): React.ReactElement {
  const options = useResource(context, '/api/v1/production/options', parseProductionOptions);
  // Keeps the form on screen while fresh stock figures load.
  const [data, setData] = useState<ProductionOptionsDto | null>(null);
  if (options.data && options.data !== data) setData(options.data);

  if (data) return <BatchForm context={context} options={data} onStale={options.reload} />;
  return (
    <>
      <PageHeader title="Record batch" description={DESCRIPTION} />
      {options.error ? (
        <Panel>
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load the materials and products"
              action={<Button onClick={options.reload}>Try again</Button>}
            >
              {options.error}
            </EmptyMessage>
          </div>
        </Panel>
      ) : (
        <p role="status">Loading materials and products…</p>
      )}
    </>
  );
}

function BatchForm({
  context,
  options,
  onStale,
}: {
  context: LiveContext;
  options: ProductionOptionsDto;
  onStale: () => void;
}) {
  const { session } = context;
  const navigate = useNavigate();
  const [draft, setDraft, clear] = useDraft(session, 'batch', emptyDraft, isDraft);
  const [checked, setChecked] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();

  // With one store there is nothing to ask.
  const { stores } = options;
  const source = stores.length === 1 ? stores[0]!.id : draft.sourceDepartmentId;
  const known = stores.some((store) => store.id === source);
  const form = checkDraft(draft, options, source);
  const off = form.materials.filter((line) => line.gap !== null && line.gap !== '0.0000');
  // The store can change while the form is open, so the server may find a difference first.
  const refused = errorCode === 'DISCREPANCY_REASON_REQUIRED';
  const explain = off.length > 0 || refused;
  const show = (message: string | null) => (checked ? message : null);

  const change = <K extends Lists>(key: K, index: number, patch: Partial<BatchDraft[K][number]>) =>
    setDraft((d) => ({
      ...d,
      [key]: d[key].map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  const add = <K extends Lists>(key: K, row: BatchDraft[K][number]) =>
    setDraft((d) => ({ ...d, [key]: [...d[key], row] }));
  const remove = (key: Lists, index: number) =>
    setDraft((d) => ({ ...d, [key]: d[key].filter((_, i) => i !== index) }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!form.ok || !known || (explain && !draft.differenceReason.trim())) return;
    const batch = await submit(
      '/api/v1/production/batches',
      {
        departmentId: session.departmentId,
        sourceDepartmentId: source,
        materials: draft.materials.map((row) => ({
          itemId: row.itemId,
          quantity: row.quantity.trim(),
          countedLeft: row.countedLeft.trim(),
        })),
        ...(explain ? { differenceReason: draft.differenceReason.trim() } : {}),
        outputs: draft.outputs.map((row) => ({
          itemId: row.itemId,
          quantity: row.quantity.trim(),
          ...(row.expectedQuantity.trim() ? { expectedQuantity: row.expectedQuantity.trim() } : {}),
        })),
        ...(draft.waste.length
          ? { waste: draft.waste.map((row) => ({ ...row, quantity: row.quantity.trim() })) }
          : {}),
        ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
      },
      parseBatch
    );
    // Shows the figures the server compared with.
    if (!batch) return onStale();
    clear();
    toast.success(`${batch.number} recorded`);
    void navigate(`/workspace/${session.departmentId}/records`);
  };

  const quantity = (
    label: string,
    value: string,
    item: Item | undefined,
    onChange: (value: string) => void,
    message: string | null,
    placeholder = '0'
  ) => (
    <TextField
      label={label}
      hideLabel
      inputMode="decimal"
      autoComplete="off"
      placeholder={placeholder}
      unit={item && unitOf(item.uom)}
      value={value}
      onChange={onChange}
      error={message}
    />
  );
  const name = (item: Item | undefined, fallback: string) => item?.name ?? fallback;
  const facts = [
    ...form.outputs.flatMap(({ item, gap }, i) => {
      const made = draft.outputs[i]!.quantity.trim();
      if (!item || !made || form.outputs[i]!.errors.quantity) return [];
      return [
        { label: `${item.name} made`, value: measure(made, item.uom) },
        ...(gap === null
          ? []
          : [
              {
                label: 'Against expected',
                value: isShort(gap) ? (
                  <Shortfall>{againstText(gap, item.uom)}</Shortfall>
                ) : (
                  againstText(gap, item.uom)
                ),
              },
            ]),
      ];
    }),
    ...form.waste.flatMap(({ item, errors }, i) =>
      item && !errors.quantity
        ? [
            {
              label: `${item.name} wasted`,
              value: measure(draft.waste[i]!.quantity.trim(), item.uom),
            },
          ]
        : []
    ),
    ...off.map(({ item, gap }) => ({
      label: `${item!.name} left`,
      value: isShort(gap) ? (
        <Shortfall>{gapText(gap!, item!.uom)}</Shortfall>
      ) : (
        gapText(gap!, item!.uom)
      ),
    })),
  ];

  return (
    <>
      <PageHeader title="Record batch" description={DESCRIPTION} />
      <form onSubmit={save} noValidate aria-label="Record batch">
        <Columns>
          <div>
            <Panel title="Materials">
              {options.materials.length === 0 ? (
                <EmptyMessage title="No materials set up">
                  Ask your manager to add them to the catalogue.
                </EmptyMessage>
              ) : (
                <>
                  <FormLines
                    layout="use"
                    headings={[
                      { label: 'Material' },
                      { label: 'Used' },
                      { label: 'Should be left' },
                      { label: 'Counted left' },
                    ]}
                  >
                    {form.materials.map((line, i) => {
                      const row = draft.materials[i]!;
                      const label = name(line.item, `Material ${i + 1}`);
                      return (
                        <FormLine
                          key={i}
                          onRemove={
                            draft.materials.length > 1 ? () => remove('materials', i) : undefined
                          }
                          removeLabel={`Remove ${label}`}
                        >
                          <SelectField
                            label={`Material ${i + 1}`}
                            hideLabel
                            placeholder="Choose a material"
                            options={choices(options.materials)}
                            value={row.itemId}
                            onChange={(itemId) => change('materials', i, { itemId })}
                            error={show(line.errors.item)}
                          />
                          <LineCell heading="Used">
                            {quantity(
                              `${label} used`,
                              row.quantity,
                              line.item,
                              (value) => change('materials', i, { quantity: value }),
                              line.shortage ?? show(line.errors.quantity)
                            )}
                          </LineCell>
                          <LineCell heading="Should be left" figure>
                            {line.left === null ? '–' : measure(line.left, line.item!.uom)}
                          </LineCell>
                          <LineCell heading="Counted left">
                            {quantity(
                              `${label} counted left`,
                              row.countedLeft,
                              line.item,
                              (value) => change('materials', i, { countedLeft: value }),
                              show(line.errors.countedLeft),
                              'Count'
                            )}
                            {line.gap !== null && line.gap !== '0.0000' && (
                              <p className="cd-hint">
                                {isShort(line.gap) ? (
                                  <Shortfall>{gapText(line.gap, line.item!.uom)}</Shortfall>
                                ) : (
                                  gapText(line.gap, line.item!.uom)
                                )}
                              </p>
                            )}
                          </LineCell>
                        </FormLine>
                      );
                    })}
                  </FormLines>
                  <div className="cd-pad">
                    <Button
                      tone="plain"
                      icon={<Plus size={18} aria-hidden="true" />}
                      onClick={() => add('materials', newUsed())}
                    >
                      Add material
                    </Button>
                  </div>
                </>
              )}
            </Panel>
            <Panel title="Goods made">
              {options.products.length === 0 ? (
                <EmptyMessage title="No products set up">
                  Ask your manager to add them to the catalogue.
                </EmptyMessage>
              ) : (
                <>
                  <FormLines
                    layout="make"
                    headings={[
                      { label: 'Product' },
                      { label: 'Made' },
                      { label: 'Expected (optional)' },
                    ]}
                  >
                    {form.outputs.map((line, i) => {
                      const row = draft.outputs[i]!;
                      const label = name(line.item, `Product ${i + 1}`);
                      return (
                        <FormLine
                          key={i}
                          onRemove={
                            draft.outputs.length > 1 ? () => remove('outputs', i) : undefined
                          }
                          removeLabel={`Remove ${label}`}
                        >
                          <SelectField
                            label={`Product ${i + 1}`}
                            hideLabel
                            placeholder="Choose a product"
                            options={choices(options.products)}
                            value={row.itemId}
                            onChange={(itemId) => change('outputs', i, { itemId })}
                            error={show(line.errors.item)}
                          />
                          <LineCell heading="Made">
                            {quantity(
                              `${label} made`,
                              row.quantity,
                              line.item,
                              (value) => change('outputs', i, { quantity: value }),
                              show(line.errors.quantity)
                            )}
                          </LineCell>
                          <LineCell heading="Expected (optional)">
                            {quantity(
                              `${label} expected`,
                              row.expectedQuantity,
                              line.item,
                              (value) => change('outputs', i, { expectedQuantity: value }),
                              show(line.errors.expectedQuantity)
                            )}
                          </LineCell>
                        </FormLine>
                      );
                    })}
                  </FormLines>
                  <div className="cd-pad">
                    <Button
                      tone="plain"
                      icon={<Plus size={18} aria-hidden="true" />}
                      onClick={() => add('outputs', newMade())}
                    >
                      Add product
                    </Button>
                  </div>
                </>
              )}
            </Panel>
            <Panel title="Waste">
              {form.waste.length > 0 && (
                <FormLines
                  layout="make"
                  headings={[
                    { label: 'What was wasted' },
                    { label: 'Quantity' },
                    { label: 'Reason' },
                  ]}
                >
                  {form.waste.map((line, i) => {
                    const row = draft.waste[i]!;
                    const label = name(line.item, `Waste ${i + 1}`);
                    return (
                      <FormLine
                        key={i}
                        onRemove={() => remove('waste', i)}
                        removeLabel={`Remove wasted ${label}`}
                      >
                        <SelectField
                          label={`Wasted item ${i + 1}`}
                          hideLabel
                          placeholder="Choose what was wasted"
                          options={choices([...options.products, ...options.materials])}
                          value={row.itemId}
                          onChange={(itemId) => change('waste', i, { itemId })}
                          error={show(line.errors.item)}
                        />
                        <LineCell heading="Quantity">
                          {quantity(
                            `${label} wasted`,
                            row.quantity,
                            line.item,
                            (value) => change('waste', i, { quantity: value }),
                            line.shortage ?? show(line.errors.quantity)
                          )}
                        </LineCell>
                        <LineCell heading="Reason">
                          <SelectField
                            label={`Why ${label} was wasted`}
                            hideLabel
                            placeholder="Choose"
                            options={WASTE_OPTIONS}
                            value={row.reason}
                            onChange={(value) =>
                              change('waste', i, {
                                reason: value as BatchDraft['waste'][number]['reason'],
                              })
                            }
                            error={show(line.errors.reason)}
                          />
                        </LineCell>
                      </FormLine>
                    );
                  })}
                </FormLines>
              )}
              <div className="cd-pad">
                <Button
                  tone="plain"
                  icon={<Plus size={18} aria-hidden="true" />}
                  onClick={() => add('waste', newWaste())}
                >
                  Add waste
                </Button>
              </div>
            </Panel>
          </div>
          <Panel title="Batch" padded>
            <div className="cd-form">
              {facts.length > 0 && <Facts items={facts} />}
              {stores.length > 1 && (
                <SelectField
                  label="Materials taken from"
                  placeholder="Choose a store"
                  options={stores.map((store) => ({ value: store.id, label: store.name }))}
                  value={source}
                  onChange={(value) => setDraft((d) => ({ ...d, sourceDepartmentId: value }))}
                  error={show(known ? null : 'Choose the store')}
                />
              )}
              {stores.length === 0 && (
                <Notice tone="problem" title="This branch has no store">
                  Ask the owner to add one, so the materials have somewhere to come from.
                </Notice>
              )}
              {explain && (
                <TextField
                  label={
                    off.length === 1
                      ? `What happened to the ${off[0]!.item!.name}?`
                      : 'What happened to the materials?'
                  }
                  placeholder="For example: bag split"
                  hint="Your manager sees this with the difference."
                  maxLength={500}
                  value={draft.differenceReason}
                  onChange={(value) => setDraft((d) => ({ ...d, differenceReason: value }))}
                  error={
                    (checked || refused) && !draft.differenceReason.trim()
                      ? 'Say what happened before you record the batch'
                      : null
                  }
                />
              )}
              <TextAreaField
                label="Notes"
                optional
                maxLength={500}
                value={draft.notes}
                onChange={(value) => setDraft((d) => ({ ...d, notes: value }))}
              />
              {checked && !form.ok && (
                <Notice tone="problem" title="Nothing was saved. Fix the lines marked in red." />
              )}
              {error && !refused && <Notice tone="problem" title={error} />}
              <Button
                type="submit"
                tone="primary"
                wide
                busy={busy}
                disabled={!online || stores.length === 0}
              >
                Record batch
              </Button>
              <p className="cd-hint">
                {online
                  ? 'The goods stay in Production until you send them to Dispatch.'
                  : 'You are offline. What you typed is kept on this device.'}
              </p>
            </div>
          </Panel>
        </Columns>
      </form>
    </>
  );
}
