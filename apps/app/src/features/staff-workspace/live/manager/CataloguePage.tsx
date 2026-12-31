/** @file What the business sells and what it makes it from: names, codes, prices and warnings. */
import React, { useId, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { DEFAULT_CURRENCY, UOM_KEYS, getCurrencySymbol } from '@repo/shared';
import { parseItem, type CatalogItem } from '@repo/ui/api/contracts';
import {
  Button,
  DataTable,
  Facts,
  FilterBar,
  FilterTabs,
  Modal,
  ModalFooter,
  MoneyField,
  Notice,
  PageHeader,
  Pager,
  Panel,
  SearchField,
  SelectField,
  Status,
  TextField,
  type Column,
} from '@repo/ui/kit';
import { formatMoney, formatQuantity, isAmount, isQuantity, scaled } from '../../../api/decimal';
import { measure, unitOf } from '../common';
import {
  can,
  useDebounced,
  useOnline,
  usePagedList,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';

const PAGE_SIZE = 25;
const UNIT_NAMES: Record<string, string> = {
  EACH: 'each',
  KILOGRAM: 'kg',
  GRAM: 'g',
  LITRE: 'litre',
  MILLILITRE: 'ml',
  BAG: 'bag',
};
const unitName = (uom: string) => UNIT_NAMES[uom] ?? uom.toLowerCase();
const SHOW = [
  { value: '', label: 'Active' },
  { value: 'INACTIVE', label: 'Archived' },
  { value: 'ALL', label: 'All' },
];
const archived = (item: CatalogItem) => item.status !== 'ACTIVE';

function ItemStatus({ item }: { item: CatalogItem }) {
  if (archived(item)) return <Status>Archived</Status>;
  if (item.itemType === 'RAW_MATERIAL') return null;
  return item.sellingPrice ? (
    <Status tone="done">On sale</Status>
  ) : (
    <Status tone="waiting">Can’t be sold yet</Status>
  );
}

const name: Column<CatalogItem> = {
  key: 'name',
  header: 'Name',
  phone: 'title',
  cell: (item) => item.name,
};
const code: Column<CatalogItem> = {
  key: 'code',
  header: 'Code',
  phone: 'detail',
  cell: (item) => item.sku ?? '–',
};
const status: Column<CatalogItem> = {
  key: 'status',
  header: 'Status',
  phone: 'status',
  cell: (item) => <ItemStatus item={item} />,
};
const warnAt = (item: CatalogItem) =>
  item.reorderLevel ? measure(item.reorderLevel, item.uom) : 'Not set';
const COLUMNS: Record<'products' | 'materials', readonly Column<CatalogItem>[]> = {
  products: [
    name,
    code,
    { key: 'unit', header: 'Sold by', cell: (item) => unitName(item.uom) },
    status,
    {
      key: 'price',
      header: 'Price',
      numeric: true,
      phone: 'value',
      cell: (item) =>
        item.sellingPrice ? formatMoney(item.sellingPrice, item.currency ?? undefined) : 'No price',
    },
  ],
  materials: [
    name,
    code,
    { key: 'unit', header: 'Measured in', cell: (item) => unitName(item.uom) },
    status,
    {
      key: 'warn',
      header: 'Warn at',
      numeric: true,
      phone: 'value',
      phoneLabel: 'Warn at',
      cell: warnAt,
    },
  ],
};

function ItemDrawer({
  context,
  item,
  material,
  currency,
  onClose,
  onSaved,
}: {
  context: LiveContext;
  /** Left out to add one. */
  item?: CatalogItem;
  material: boolean;
  currency: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const noun = material ? 'material' : 'product';
  const [form, setForm] = useState({
    name: item?.name ?? '',
    sku: item?.sku ?? '',
    uom: item?.uom ?? '',
    price: item?.sellingPrice ? formatQuantity(item.sellingPrice) : '',
    warn: item?.reorderLevel ? formatQuantity(item.reorderLevel) : '',
  });
  const [checked, setChecked] = useState(false);
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((now) => ({ ...now, [key]: value }));
  const price = form.price.trim();
  const warn = form.warn.trim();
  const problems = {
    name: form.name.trim().length > 1 ? null : `Enter the ${noun}’s name`,
    sku: form.sku.trim() ? null : 'Enter a short code',
    uom: form.uom ? null : `Choose how it is ${material ? 'measured' : 'sold'}`,
    price:
      !price || isAmount(price)
        ? null
        : `Enter a price of ${formatMoney('0.01', currency)} or more, without commas`,
    warn:
      !warn || isQuantity(warn, form.uom)
        ? null
        : form.uom === 'EACH'
          ? 'Enter a whole number'
          : 'Must be above 0',
  };
  const taken = errorCode === 'CONFLICT' ? 'Another item already uses this code' : null;
  const show = (key: keyof typeof problems) => (checked ? problems[key] : null);
  const repriced =
    item?.sellingPrice && isAmount(price) && scaled(price) !== scaled(item.sellingPrice);

  const send = async (body: object) =>
    item
      ? submit(
          `/api/v1/items/${item.id}`,
          { ...body, ...(item.updatedAt ? { expectedUpdatedAt: item.updatedAt } : {}) },
          parseItem,
          'PATCH'
        )
      : submit('/api/v1/items', body, parseItem);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(problems).some(Boolean)) return;
    const shared = { name: form.name.trim(), sku: form.sku.trim() };
    const saved = await send(
      item
        ? {
            ...shared,
            ...(material ? {} : { sellingPrice: price || null }),
            reorderLevel: warn || null,
          }
        : {
            ...shared,
            itemType: material ? 'RAW_MATERIAL' : 'FINISHED_GOOD',
            uom: form.uom,
            ...(price && !material ? { sellingPrice: price } : {}),
            ...(warn ? { reorderLevel: warn } : {}),
          }
    );
    if (!saved) return;
    toast.success(item ? `${saved.name} saved` : `${saved.name} added`);
    onSaved();
  };
  const archive = async () => {
    const saved = await send({ status: archived(item!) ? 'ACTIVE' : 'INACTIVE' });
    if (!saved) return;
    toast.success(archived(item!) ? `${saved.name} is back` : `${saved.name} archived`);
    onSaved();
  };

  return (
    <Modal
      open
      placement="side"
      title={item?.name ?? `Add ${noun}`}
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          {item ? (
            <Button onClick={() => void archive()} disabled={busy || !online}>
              {archived(item) ? 'Bring back' : 'Archive'}
            </Button>
          ) : (
            <Button onClick={onClose} disabled={busy}>
              Cancel
            </Button>
          )}
          <Button type="submit" form={formId} tone="primary" busy={busy} disabled={!online}>
            {item ? 'Save changes' : `Add ${noun}`}
          </Button>
        </ModalFooter>
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <TextField
          label="Name"
          maxLength={255}
          value={form.name}
          onChange={set('name')}
          error={show('name')}
        />
        <TextField
          label="Code"
          maxLength={100}
          autoComplete="off"
          value={form.sku}
          onChange={set('sku')}
          error={show('sku') ?? taken}
        />
        {item ? (
          // Changing the unit would change what every past figure means.
          <Facts
            items={[{ label: material ? 'Measured in' : 'Sold by', value: unitName(item.uom) }]}
          />
        ) : (
          <SelectField
            label={material ? 'Measured in' : 'Sold by'}
            placeholder="Choose a unit"
            hint="This can’t be changed later."
            options={Object.values(UOM_KEYS).map((uom) => ({ value: uom, label: unitName(uom) }))}
            value={form.uom}
            onChange={set('uom')}
            error={show('uom')}
          />
        )}
        {!material && (
          <MoneyField
            label="Price"
            optional
            symbol={getCurrencySymbol(currency)}
            value={form.price}
            onChange={set('price')}
            hint={
              repriced
                ? `Was ${formatMoney(item.sellingPrice!, currency)}. Orders already taken keep the old price.`
                : 'It can’t be sold without a price. You can add one later.'
            }
            error={show('price')}
          />
        )}
        <TextField
          label="Warn me when stock falls to"
          optional
          inputMode="decimal"
          autoComplete="off"
          unit={unitOf(form.uom)}
          value={form.warn}
          onChange={set('warn')}
          error={show('warn')}
        />
        {error && !taken && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}

export function ManagerCatalogue({ context }: { context: LiveContext }): React.ReactElement {
  const [params, setParams] = useAddress();
  const view = params.get('view') === 'materials' ? 'materials' : 'products';
  const material = view === 'materials';
  const [show, setShow] = useState('');
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  const [page, setPage] = usePageOf(`${view}|${show}|${search}`);
  const [open, setOpen] = useState<CatalogItem | 'new' | null>(null);
  const manages = can(context.session, 'items:manage');
  const list = usePagedList(context, '/api/v1/items', parseItem, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({
        itemType: material ? 'RAW_MATERIAL' : 'FINISHED_GOOD',
        status: show === 'ALL' ? undefined : show || 'ACTIVE',
        search: search || undefined,
        sort: 'name',
        order: 'asc',
      }),
      [material, show, search]
    ),
  });
  const add = manages && (
    <Button
      tone="primary"
      icon={<Plus size={18} aria-hidden="true" />}
      onClick={() => setOpen('new')}
    >
      {material ? 'Add material' : 'Add product'}
    </Button>
  );
  const filtered = Boolean(search || show);
  return (
    <>
      <PageHeader
        title="Catalogue"
        description="What you sell and what you make it from."
        actions={add}
      />
      <FilterTabs
        label="What to show"
        value={view}
        onChange={(value) => setParams({ view: value === 'materials' ? value : null })}
        items={[
          { value: 'products', label: 'Products' },
          { value: 'materials', label: 'Materials' },
        ]}
      />
      <Panel>
        <FilterBar>
          <SearchField label="Name or code" value={query} onChange={setQuery} />
          <SelectField label="Show" hideLabel value={show} onChange={setShow} options={SHOW} />
        </FilterBar>
        <DataTable
          label={material ? 'Materials' : 'Products'}
          columns={COLUMNS[view]}
          rows={list.rows}
          rowKey={(item) => item.id}
          onOpen={manages ? setOpen : undefined}
          error={list.error}
          onRetry={list.reload}
          empty={
            filtered
              ? {
                  title: search ? `Nothing matches “${search}”` : 'Nothing here',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setShow('');
                      }}
                    >
                      Show active {view}
                    </Button>
                  ),
                }
              : material
                ? {
                    title: 'No materials yet',
                    text: 'Production can’t record a batch until you add what it uses.',
                  }
                : {
                    title: 'No products yet',
                    text: 'Reception can’t take an order until you add a product with a price.',
                  }
          }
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
        <ItemDrawer
          key={open === 'new' ? 'new' : open.id}
          context={context}
          item={open === 'new' ? undefined : open}
          material={material}
          currency={
            (open !== 'new' && open.currency) ||
            (list.rows?.find((item) => item.currency)?.currency ?? DEFAULT_CURRENCY)
          }
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            list.reload();
            context.refreshData?.();
          }}
        />
      )}
    </>
  );
}
