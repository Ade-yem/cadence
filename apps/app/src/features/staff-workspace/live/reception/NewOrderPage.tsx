/**
 * @file Reception new order: pick products, name the customer, then continue to payment.
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowRight, Minus, Plus } from 'lucide-react';
import type { ApiCustomer, CatalogItem } from '@repo/ui/api/contracts';
import { parseCustomer } from '@repo/ui/api/contracts';
import { formatMoney, isQuantity, scaled, unscaled } from '../../../api/decimal';
import { parseOrder } from '../../../api/operations';
import { Problem } from '../kit';
import { can, useDraft, useOnline, useSubmit, type LiveContext } from '../kit-hooks';
import { normalizeName } from './model';
import { useAvailability } from './availability';
import {
  Back,
  CustomerNameField,
  PageTitle,
  Rx,
  SearchField,
  SectionTitle,
  emptyCustomerDraft,
  type CustomerDraft,
} from './parts';

interface Draft {
  cart: Record<string, number>;
  customer: CustomerDraft;
  phone: string;
}
const emptyDraft = (): Draft => ({ cart: {}, customer: emptyCustomerDraft, phone: '' });
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return (
    !!d &&
    !!d.cart &&
    typeof d.cart === 'object' &&
    Object.values(d.cart).every((n) => Number.isInteger(n) && n >= 0) &&
    typeof d.customer?.name === 'string' &&
    typeof d.customer?.id === 'string' &&
    typeof d.phone === 'string'
  );
};

export function NewOrderPage({
  context,
  items,
  customers,
}: {
  context: LiveContext;
  items: CatalogItem[];
  customers: ApiCustomer[];
}): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const navigate = useNavigate();
  const products = items.filter((item) => item.sellingPrice && item.currency);
  const currency = products[0]?.currency ?? 'NGN';
  const [draft, setDraft, clear] = useDraft(session, 'reception-order', emptyDraft, isDraft);
  const [query, setQuery] = useState('');
  const [created, setCreated] = useState<ApiCustomer | null>(null);
  const orderSubmit = useSubmit(context);
  const customerSubmit = useSubmit(context);
  const online = useOnline();
  const available = useAvailability(context);

  const lines = products
    .filter((product) => draft.cart[product.id])
    .map((product) => ({ product, quantity: draft.cart[product.id]! }));
  const total = lines.reduce(
    (sum, line) => sum + scaled(line.product.sellingPrice!) * BigInt(line.quantity),
    0n
  );
  const needle = query.trim().toLowerCase();
  const matches = products.filter((product) =>
    `${product.name} ${product.sku}`.toLowerCase().includes(needle)
  );
  const typed = draft.customer.name.trim();
  const exact = customers.find(
    (customer) => normalizeName(customer.displayName) === normalizeName(typed)
  );
  const customerId = draft.customer.id || exact?.id || created?.id || '';
  const newAccount = Boolean(typed) && !customerId;
  const error = orderSubmit.error ?? customerSubmit.error;

  const change = (id: string, delta: number) =>
    setDraft((d) => ({ ...d, cart: { ...d.cart, [id]: Math.max(0, (d.cart[id] ?? 0) + delta) } }));

  const onContinue = async () => {
    orderSubmit.setError(null);
    if (!lines.length) return;
    for (const line of lines)
      if (!isQuantity(String(line.quantity), line.product.uom))
        return orderSubmit.setError(`Enter a valid quantity for ${line.product.name}.`);
    let id = customerId;
    if (newAccount) {
      if (!can(session, 'customers:manage'))
        return orderSubmit.setError(
          'No customer account has that name. Choose an existing customer or leave the name blank.'
        );
      if (!draft.phone.trim())
        return orderSubmit.setError('Enter a phone number to open a credit account.');
      const account = await customerSubmit.submit(
        '/api/v1/customers',
        { displayName: typed, phone: draft.phone.trim(), currency },
        parseCustomer
      );
      if (!account) return;
      setCreated(account);
      context.refreshData?.();
      id = account.id;
    }
    const order = await orderSubmit.submit(
      '/api/v1/orders',
      {
        departmentId: session.departmentId,
        lines: lines.map((line) => ({ itemId: line.product.id, quantity: String(line.quantity) })),
        ...(id ? { customerId: id } : {}),
      },
      parseOrder
    );
    if (!order) return;
    clear();
    navigate(`${base}/records/${order.id}`);
  };

  return (
    <Rx>
      <Back to={`${base}/records`}>Orders</Back>
      <PageTitle title="New order" />
      <div className="split">
        <section className="panel padded">
          <SectionTitle title="Products" />
          <SearchField
            label="Search products"
            placeholder="Search by name or SKU"
            value={query}
            onChange={setQuery}
          />
          <div className="product-list">
            {matches.map((product) => (
              <div className="product-row" key={product.id}>
                <div>
                  <strong>{product.name}</strong>
                  <small>
                    {product.uom.toLowerCase()} <span aria-hidden="true">·</span> {product.sku}
                  </small>
                </div>
                <span className="mono">
                  {formatMoney(product.sellingPrice!, product.currency!)}
                </span>
                <button
                  type="button"
                  className="icon-button outline"
                  onClick={() => change(product.id, 1)}
                  aria-label={`Add ${product.name}`}
                >
                  <Plus size={18} />
                </button>
              </div>
            ))}
          </div>
          {matches.length === 0 && <p className="empty">No products found.</p>}
        </section>
        <section className="panel padded sticky">
          <SectionTitle title="Order summary" />
          <CustomerNameField
            customers={customers}
            draft={draft.customer}
            onChange={(customer) => setDraft((d) => ({ ...d, customer }))}
          />
          {newAccount && (
            <label className="stack new-account">
              Phone number for the new credit account
              <input
                type="tel"
                autoComplete="tel"
                value={draft.phone}
                onChange={(event) => setDraft((d) => ({ ...d, phone: event.target.value }))}
              />
            </label>
          )}
          {lines.length === 0 && <p className="empty left">Select a product to start the order.</p>}
          {lines.map(({ product, quantity }) => {
            const short = available && scaled(String(quantity)) > (available.get(product.id) ?? 0n);
            return (
              <div className="cart-row" key={product.id}>
                <div>
                  <strong>{product.name}</strong>
                  <small className="mono">
                    {formatMoney(product.sellingPrice!, product.currency!)} each
                  </small>
                  {short && (
                    <small className="error-text">
                      More than the{' '}
                      {unscaled(available!.get(product.id) ?? 0n).replace(/\.?0+$/, '')} available
                      in Dispatch.
                    </small>
                  )}
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    aria-label={`Remove one ${product.name}`}
                    onClick={() => change(product.id, -1)}
                  >
                    <Minus size={14} />
                  </button>
                  <span className="mono" aria-label={`${product.name} quantity`}>
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add one ${product.name}`}
                    onClick={() => change(product.id, 1)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                <strong className="mono number">
                  {formatMoney(
                    unscaled(scaled(product.sellingPrice!) * BigInt(quantity)),
                    product.currency!
                  )}
                </strong>
              </div>
            );
          })}
          <div className="total-line">
            <span>Order total</span>
            <strong>{formatMoney(unscaled(total), currency)}</strong>
          </div>
          <Problem message={error} />
          {!online && (
            <p className="field-hint muted">You are offline. Your order is kept on this device.</p>
          )}
          <button
            type="button"
            className="button primary wide"
            disabled={!lines.length || orderSubmit.busy || customerSubmit.busy || !online}
            onClick={() => void onContinue()}
          >
            {orderSubmit.busy || customerSubmit.busy ? 'Saving…' : 'Continue to payment'}
            <ArrowRight size={17} />
          </button>
        </section>
      </div>
    </Rx>
  );
}
