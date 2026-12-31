/** @file Materials in the store: what is low, every movement, and corrections after a shelf count. */
import React, { useId, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { InventoryBalanceDto } from '@repo/shared';
import type { CatalogItem } from '@repo/ui/api/contracts';
import {
  Button,
  ButtonLink,
  DataTable,
  Facts,
  FilterBar,
  Modal,
  ModalFooter,
  Notice,
  PageHeader,
  Pager,
  Panel,
  SearchField,
  SelectField,
  Shortfall,
  Status,
  TextField,
} from '@repo/ui/kit';
import { parseKeysetPage } from '@repo/ui/api/contracts';
import { isQuantity, scaled, unscaled } from '../../../api/decimal';
import { parseInventoryBalance, parseAdjustment, parseStockHistory } from '../../../api/operations';
import { measure, unitOf, when } from '../common';
import { changeText, deltaText } from '../dispatch/model';
import {
  can,
  useDebounced,
  useOnline,
  usePagedList,
  useResource,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';
import { StockMovements } from '../StockMovements';
import { base } from './purchasing';

const PAGE_SIZE = 25;
const parseLatest = (value: unknown) =>
  parseKeysetPage(value, parseStockHistory).data[0]?.balance ?? '0.0000';

/** Out, low, or nothing to say. */
export function StockLevel({ row }: { row: InventoryBalanceDto }): React.ReactElement | null {
  if (scaled(row.quantity) <= 0n) return <Status tone="problem">Out</Status>;
  return row.low ? <Status tone="waiting">Low</Status> : null;
}

function AdjustDrawer({
  context,
  items,
  start,
  onClose,
  onSaved,
}: {
  context: LiveContext;
  items: readonly CatalogItem[];
  start: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const { departmentId } = context.session;
  const [itemId, setItemId] = useState(start);
  const [counted, setCounted] = useState('');
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const item = items.find((i) => i.id === itemId);
  const uom = item?.uom ?? '';
  const record = useResource(
    context,
    `/api/v1/inventory/history?departmentId=${departmentId}&itemId=${itemId}&limit=1`,
    parseLatest,
    Boolean(itemId)
  );
  const onRecord = record.data;
  const value = counted.trim();
  const valid = isQuantity(value, uom, { allowZero: true });
  const change = valid && onRecord !== null ? unscaled(scaled(value) - scaled(onRecord)) : null;
  const same = change !== null && scaled(change) === 0n;
  const problems = {
    item: item ? null : 'Choose a material',
    counted: !valid
      ? uom === 'EACH'
        ? 'Enter a whole number, or 0'
        : 'Enter 0 or more'
      : same
        ? 'The records already say this'
        : null,
    reason: reason.trim() ? null : 'Say why the figures differ',
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(problems).some(Boolean) || change === null) return;
    const saved = await submit(
      '/api/v1/inventory/adjustments',
      { departmentId, itemId, quantity: change, reason: reason.trim() },
      parseAdjustment
    );
    if (!saved) return record.reload();
    toast.success(`${item!.name} is now ${measure(value, uom)}`);
    onSaved();
  };

  return (
    <Modal
      open
      placement="side"
      title="Adjust stock"
      description="Use this when the shelf and the records disagree. It adds a correction; nothing is overwritten."
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} tone="primary" busy={busy} disabled={!online}>
            Save correction
          </Button>
        </ModalFooter>
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <SelectField
          label="Material"
          placeholder="Choose a material"
          options={items.map((i) => ({ value: i.id, label: i.name }))}
          value={itemId}
          onChange={setItemId}
          error={checked ? problems.item : null}
        />
        <TextField
          label="Counted on the shelf"
          inputMode="decimal"
          autoComplete="off"
          unit={unitOf(uom)}
          value={counted}
          onChange={setCounted}
          error={checked ? problems.counted : null}
        />
        <Facts
          items={[
            {
              label: 'In the records',
              value: onRecord === null ? '–' : measure(onRecord, uom),
            },
            {
              label: 'Correction',
              value:
                change === null ? (
                  '–'
                ) : same ? (
                  'None'
                ) : change.startsWith('-') ? (
                  <Shortfall>{deltaText(change, uom)}</Shortfall>
                ) : (
                  deltaText(change, uom)
                ),
              total: true,
            },
          ]}
        />
        {record.error && (
          <Notice
            tone="problem"
            title="Couldn’t load what is in the records"
            action={<Button onClick={record.reload}>Try again</Button>}
          />
        )}
        <TextField
          label="Reason"
          maxLength={500}
          placeholder="For example: bag split in the store"
          value={reason}
          onChange={setReason}
          error={checked ? problems.reason : null}
        />
        {error && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}

export function StockPage({
  context,
  items,
}: {
  context: LiveContext;
  items: readonly CatalogItem[];
}): React.ReactElement {
  const { departmentId } = context.session;
  const [params, setParams] = useAddress();
  const low = params.get('show') === 'low';
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  const [page, setPage] = usePageOf(`${low}|${search}`);
  const [open, setOpen] = useState<InventoryBalanceDto | null>(null);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const list = usePagedList(context, '/api/v1/inventory/balances', parseInventoryBalance, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({
        departmentId,
        itemType: 'RAW_MATERIAL',
        low: low ? 'true' : undefined,
        search: search || undefined,
      }),
      [departmentId, low, search]
    ),
  });
  const adjusts = can(context.session, 'inventory:adjust');
  return (
    <>
      <PageHeader
        title="Stock"
        description="Materials in the store."
        actions={
          <>
            {adjusts && <Button onClick={() => setAdjusting('')}>Adjust stock</Button>}
            {can(context.session, 'procurement:create') && (
              <ButtonLink to={`${base(context)}/deliveries/new`} tone="primary">
                Record delivery
              </ButtonLink>
            )}
          </>
        }
      />
      <Panel>
        <FilterBar>
          <SearchField label="Material name" value={query} onChange={setQuery} />
          <SelectField
            label="Show"
            hideLabel
            value={low ? 'low' : ''}
            onChange={(value) => setParams({ show: value })}
            options={[
              { value: '', label: 'Everything' },
              { value: 'low', label: 'Low only' },
            ]}
          />
        </FilterBar>
        <DataTable
          label="Stock"
          rows={list.rows}
          rowKey={(row) => row.itemId}
          onOpen={setOpen}
          error={list.error}
          onRetry={list.reload}
          empty={
            search || low
              ? {
                  title: search ? `Nothing matches “${search}”` : 'Nothing is low',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setParams({ show: null });
                      }}
                    >
                      Show all stock
                    </Button>
                  ),
                }
              : { title: 'No stock yet', text: 'Record a delivery to bring materials in.' }
          }
          columns={[
            { key: 'item', header: 'Material', phone: 'title', cell: (row) => row.itemName },
            {
              key: 'change',
              header: 'Last change',
              phone: 'detail',
              cell: ({ lastChange }) =>
                lastChange
                  ? `${changeText(lastChange.movementType, lastChange.sourceNumber)}, ${when(lastChange.at)}`
                  : '–',
            },
            {
              key: 'warn',
              header: 'Warn at',
              numeric: true,
              cell: (row) => (row.reorderLevel ? measure(row.reorderLevel, row.uom) : 'Not set'),
            },
            {
              key: 'status',
              header: 'Status',
              phone: 'status',
              cell: (row) => <StockLevel row={row} />,
            },
            {
              key: 'left',
              header: 'On hand',
              numeric: true,
              phone: 'value',
              cell: (row) => measure(row.quantity, row.uom),
            },
          ]}
        />
        {list.pageInfo && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={list.pageInfo.totalRecords}
            onPage={setPage}
          />
        )}
      </Panel>
      {open && (
        <StockMovements
          context={context}
          item={open}
          place="the store"
          onClose={() => setOpen(null)}
          footer={
            adjusts && (
              <ModalFooter>
                <Button
                  onClick={() => {
                    setAdjusting(open.itemId);
                    setOpen(null);
                  }}
                >
                  Adjust
                </Button>
              </ModalFooter>
            )
          }
        />
      )}
      {adjusting !== null && (
        <AdjustDrawer
          context={context}
          items={items}
          start={adjusting}
          onClose={() => setAdjusting(null)}
          onSaved={() => {
            setAdjusting(null);
            list.reload();
          }}
        />
      )}
    </>
  );
}
