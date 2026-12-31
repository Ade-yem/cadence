/**
 * @file Reception new order: type quantities, name the customer if there is one, then go on to
 * payment. An unfinished order is kept on this device.
 */
import React, { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { ApiCustomer, CatalogItem } from '@repo/ui/api/contracts';
import {
  Button,
  ButtonLink,
  Columns,
  ComboField,
  EmptyMessage,
  Facts,
  FilterBar,
  Notice,
  PageHeader,
  Panel,
  ProductLine,
  ProductLines,
  QuantityField,
  SearchField,
  TotalBar,
} from '@repo/ui/kit';
import { formatMoney, isQuantity, scaled, unscaled } from '../../../api/decimal';
import { parseCustomerLedger, parseOrder } from '../../../api/operations';
import { can, useDraft, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { AddCustomerDrawer } from './AddCustomerDrawer';
import { formatLeft, formatPrice, soldBy, useAvailability } from './availability';
import { plural } from '../common';
import { creditLeft, normalizeName } from './model';

interface Draft {
  quantities: Record<string, string>;
  customerName: string;
  customerId: string;
}
const emptyDraft = (): Draft => ({ quantities: {}, customerName: '', customerId: '' });
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    !!d &&
    !!d.quantities &&
    typeof d.quantities === 'object' &&
    Object.values(d.quantities).every((q) => typeof q === 'string') &&
    typeof d.customerName === 'string' &&
    typeof d.customerId === 'string'
  );
};

const NEW = 'new';
const NO_ACCOUNT = { balance: '0', unpaidSentOrders: '0' };

export function NewOrderPage({
  context,
  items,
  customers: directory,
}: {
  context: LiveContext;
  items: CatalogItem[];
  customers: ApiCustomer[];
}): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const products = useMemo(
    () => items.filter((item) => item.sellingPrice && item.currency),
    [items]
  );
  const currency = products[0]?.currency ?? undefined;
  const [draft, setDraft, clear] = useDraft(session, 'reception-order', emptyDraft, isDraft);
  const [added, setAdded] = useState<ApiCustomer[]>([]);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState('');
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const stock = useAvailability(context);

  const customers = useMemo(
    () => [...directory, ...added.filter((a) => !directory.some((c) => c.id === a.id))],
    [directory, added]
  );
  // Coming from a customer's page fills in their name until someone changes it.
  const asked = params.get('customer');
  const [usesAsked, setUsesAsked] = useState(Boolean(asked));
  const askedCustomer = usesAsked ? customers.find((c) => c.id === asked) : undefined;
  const typed = askedCustomer?.displayName ?? draft.customerName;
  const customer =
    askedCustomer ??
    customers.find((c) => c.id === draft.customerId) ??
    (typed.trim()
      ? customers.find((c) => normalizeName(c.displayName) === normalizeName(typed))
      : undefined);
  const setCustomer = (name: string, id = '') => {
    setUsesAsked(false);
    setDraft((d) => ({ ...d, customerName: name, customerId: id }));
  };

  const account = useResource(
    context,
    `/api/v1/customers/${customer?.id}/ledger`,
    parseCustomerLedger,
    Boolean(customer) && can(session, 'customers:ledger:read')
  );
  const money = (amount: string) => formatMoney(amount, currency);

  const problemWith = (product: CatalogItem): string | null => {
    const quantity = draft.quantities[product.id]?.trim();
    if (!quantity || /^0+$/.test(quantity)) return null;
    if (!isQuantity(quantity, product.uom))
      return product.uom === 'EACH' ? 'Whole numbers only' : 'Enter a number, such as 2.5';
    if (stock.known && scaled(quantity) > stock.left(product.id))
      return stock.left(product.id) > 0n
        ? `Only ${formatLeft(stock.left(product.id))} left`
        : 'None left';
    return null;
  };
  const lines = products
    .map((product) => {
      const quantity = draft.quantities[product.id]?.trim() ?? '';
      const valid = isQuantity(quantity, product.uom);
      return {
        product,
        quantity,
        problem: problemWith(product),
        amount: valid ? (scaled(product.sellingPrice!) * scaled(quantity)) / 10_000n : 0n,
        chosen: Boolean(quantity) && !/^0+$/.test(quantity),
      };
    })
    .filter((line) => line.chosen);
  const amountOf = new Map(lines.map((line) => [line.product.id, line.amount]));
  const total = money(unscaled(lines.reduce((sum, line) => sum + line.amount, 0n)));
  const wrong = lines.find((line) => line.problem);
  const unmatched = Boolean(typed.trim()) && !customer;
  const visible = products.filter((product) =>
    normalizeName(`${product.name} ${product.sku ?? ''}`).includes(normalizeName(query))
  );

  const needle = normalizeName(typed);
  const matches = customer
    ? []
    : customers
        .filter((c) => normalizeName(`${c.displayName} ${c.phone ?? ''}`).includes(needle))
        .slice(0, 6)
        .map((c) => ({ value: c.id, label: c.displayName, detail: c.phone ?? undefined }));
  const options =
    unmatched && can(session, 'customers:manage')
      ? [...matches, { value: NEW, label: `Add “${typed.trim()}” as a new customer` }]
      : matches;

  const creditHint = () => {
    if (!customer) return 'Leave blank for a walk-in. Only named customers can buy on credit.';
    if (!account.data) return undefined;
    if (!customer.creditCeiling || scaled(customer.creditCeiling) === 0n)
      return 'This customer has no credit limit, so they pay before the order is sent.';
    const left = creditLeft(customer.creditCeiling, account.data ?? NO_ACCOUNT);
    return `Owes ${money(account.data.balance)} of a ${money(customer.creditCeiling)} limit. ${money(left)} left to use.`;
  };

  const onContinue = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!lines.length || wrong || unmatched) return;
    const order = await submit(
      '/api/v1/orders',
      {
        departmentId: session.departmentId,
        lines: lines.map((line) => ({ itemId: line.product.id, quantity: line.quantity })),
        ...(customer ? { customerId: customer.id } : {}),
      },
      parseOrder
    );
    if (!order) return;
    clear();
    navigate(`${base}/records/${order.id}`);
  };

  return (
    <>
      <PageHeader title="New order" back={{ to: `${base}/records`, label: 'Orders' }} />
      {/* Enter in a quantity box must not send the order, so the form wraps only the summary. */}
      <Columns>
        <Panel title="Products">
          {products.length === 0 ? (
            <EmptyMessage
              title="Nothing to sell yet"
              action={<ButtonLink to={`${base}/catalogue`}>Open catalogue</ButtonLink>}
            >
              Products appear here once a manager adds them and sets a price.
            </EmptyMessage>
          ) : (
            <>
              <FilterBar>
                <SearchField label="Product name or code" value={query} onChange={setQuery} />
              </FilterBar>
              {visible.length === 0 ? (
                <EmptyMessage
                  title={`No products match “${query}”`}
                  action={<Button onClick={() => setQuery('')}>Show all products</Button>}
                />
              ) : (
                <ProductLines headings={['Product', 'Price', 'Quantity', 'Amount']}>
                  {visible.map((product) => {
                    const left = stock.left(product.id);
                    const gone = stock.known && left <= 0n;
                    const amount = amountOf.get(product.id);
                    const quantity = draft.quantities[product.id] ?? '';
                    return (
                      <ProductLine
                        key={product.id}
                        name={product.name}
                        detail={
                          gone
                            ? 'Not available today'
                            : stock.known
                              ? `${soldBy(product.uom)}, ${formatLeft(left)} left`
                              : soldBy(product.uom)
                        }
                        price={formatPrice(product)}
                        amount={amount ? money(unscaled(amount)) : null}
                        unavailable={gone}
                      >
                        <QuantityField
                          label={product.name}
                          value={quantity}
                          disabled={gone && !quantity}
                          error={problemWith(product)}
                          onChange={(value) =>
                            setDraft((d) => ({
                              ...d,
                              quantities: { ...d.quantities, [product.id]: value },
                            }))
                          }
                        />
                      </ProductLine>
                    );
                  })}
                </ProductLines>
              )}
            </>
          )}
        </Panel>
        <Panel title="Order" padded>
          <form className="cd-form" onSubmit={onContinue} aria-label="Order" noValidate>
            <ComboField
              label="Customer"
              optional
              placeholder="Search by name or phone"
              hint={creditHint()}
              error={
                checked && unmatched
                  ? 'Choose a customer from the list, or clear this for a walk-in'
                  : null
              }
              value={typed}
              onChange={(name) => setCustomer(name)}
              options={options}
              onSelect={(option) =>
                option.value === NEW ? setAdding(true) : setCustomer(option.label, option.value)
              }
            />
            <Facts
              items={[
                { label: 'Products', value: lines.length },
                { label: 'Total', value: total, total: true },
              ]}
            />
            {checked && wrong && (
              <p role="alert" className="cd-error">
                Fix the quantity for {wrong.product.name} to continue.
              </p>
            )}
            {error && <Notice tone="problem" title={error} />}
            {!online && (
              <Notice tone="waiting" title="You are offline">
                This order is kept on this device until you reconnect.
              </Notice>
            )}
            <div>
              <Button
                type="submit"
                tone="primary"
                wide
                busy={busy}
                disabled={!lines.length || !online}
              >
                Continue to payment
              </Button>
              {!lines.length && <p className="cd-hint">Add at least one product.</p>}
            </div>
          </form>
        </Panel>
      </Columns>
      <TotalBar label={plural(lines.length, 'product')} value={total} />
      {adding && (
        <AddCustomerDrawer
          context={context}
          name={typed.trim()}
          onClose={() => setAdding(false)}
          onAdded={(created) => {
            setAdded((now) => [...now, created]);
            setCustomer(created.displayName, created.id);
            setAdding(false);
          }}
        />
      )}
    </>
  );
}
