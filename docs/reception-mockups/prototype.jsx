import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Banknote, ChevronRight, ClipboardList, Clock3,
  CreditCard, MapPin, Minus, Plus, Search, Send, Users, Wallet,
} from 'lucide-react';
import { Logo } from '../../packages/ui/src/component/Logo.tsx';
import { products, customers as sampleCustomers, orders as sampleOrders } from './sample-data.js';
import '../../packages/ui/src/styles/variables.css';
import './prototype.css';

const money = (amount) => '₦' + amount.toLocaleString('en-NG', { maximumFractionDigits: 2 });
const orderRef = (id) => 'REC-' + id;
const sum = (items) => items.reduce((value, item) => value + item.amount, 0);
const balance = (customer) => sum(customer.ledger);
const orderTotal = (order) => order.lines.reduce((value, line) => value + line.quantity * line.price, 0);
const tenderMethods = ['Cash', 'Bank transfer', 'Customer credit'];
const timeNow = () => new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date());

function PageTitle({ title, children }) {
  return <div className="page-heading"><h1>{title}</h1>{children}</div>;
}

function SectionTitle({ title, children }) {
  return <div className="section-heading"><h2>{title}</h2>{children}</div>;
}

function SearchField({ label, placeholder, value, onChange }) {
  return <label className="search"><Search size={17} /><input aria-label={label} placeholder={placeholder} value={value} onChange={event => onChange(event.target.value)} /></label>;
}

function Back({ to, children }) {
  return <a className="back" href={to}><ArrowLeft size={16} />{children}</a>;
}

function Facts({ items }) {
  return <dl className="facts">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

function paymentStatus(order) {
  const recorded = sum(order.payments);
  if (recorded === 0) return 'Unpaid';
  if (recorded < orderTotal(order)) return 'Part paid';
  return order.payments.some(payment => payment.method === 'Customer credit') ? 'Credit outstanding' : 'Paid';
}

function Orders({ orders, customers }) {
  const [filter, setFilter] = useState('All orders');
  const [query, setQuery] = useState('');
  const names = Object.fromEntries(customers.map(customer => [customer.id, customer.name]));
  const waiting = orders.filter(order => order.status === 'At Reception');
  const filters = ['All orders', 'Awaiting payment', 'Awaiting dispatch', 'In dispatch', 'Fulfilled'];
  const visible = orders.filter(order => {
    const status = filter === 'Awaiting dispatch' ? 'At Reception' : filter;
    const searchText = [orderRef(order.id), names[order.customer] || 'Walk-in customer'].join(' ').toLowerCase();
    return (filter === 'All orders' || order.status === status) && searchText.includes(query.trim().toLowerCase());
  });

  return <>
    <PageTitle title="Orders"><a className="button primary" href="#new"><Plus size={18} />New order</a></PageTitle>
    {waiting.length > 0 && <div className="queue">
      <span className="queue-icon"><Send size={20} /></span>
      <strong>{waiting.length} {waiting.length === 1 ? 'order ready' : 'orders ready'} to send to Dispatch</strong>
      <button className="link-button" onClick={() => setFilter('Awaiting dispatch')}>View orders<ArrowRight size={16} /></button>
    </div>}
    <section className="panel order-panel" aria-label="Orders for the current shift">
      <div className="table-toolbar">
        <div className="filters" aria-label="Filter orders">{filters.map(label =>
          <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}</button>
        )}</div>
        <SearchField label="Search orders" placeholder="Order ID or customer" value={query} onChange={setQuery} />
      </div>
      <div className="table-scroll"><table className="orders-table">
        <thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Time</th><th scope="col">Payment</th><th scope="col">Order progress</th><th scope="col" className="number">Total</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead>
        <tbody>{visible.map(order => <tr key={order.id}>
          <th scope="row"><a className="record-link mono" href={'#order/' + order.id}>{orderRef(order.id)}</a></th>
          <td>{names[order.customer] || 'Walk-in customer'}</td>
          <td className="muted mono">{order.time}</td>
          <td className={paymentStatus(order) === 'Paid' ? 'success-text' : 'muted'}>{paymentStatus(order)}</td>
          <td className={order.status === 'At Reception' ? 'attention-text' : 'muted'}>{order.status}</td>
          <td className="mono number">{money(orderTotal(order))}</td>
          <td><a className="icon-link" href={'#order/' + order.id} aria-label={'Open ' + orderRef(order.id)}><ChevronRight size={17} /></a></td>
        </tr>)}</tbody>
      </table></div>
      {visible.length === 0 && <p className="empty">No orders match this view.</p>}
      <div className="table-footer">{visible.length} {visible.length === 1 ? 'order' : 'orders'} · Morning shift</div>
    </section>
  </>;
}

function NewOrder({ cart, setCart, onSave }) {
  const [query, setQuery] = useState('');
  const lines = products.filter(product => cart[product.id]).map(product => ({ ...product, quantity: cart[product.id] }));
  const total = orderTotal({ lines });
  const matches = products.filter(product => (product.name + ' ' + product.id).toLowerCase().includes(query.trim().toLowerCase()));

  function change(id, delta) {
    setCart(current => ({ ...current, [id]: Math.max(0, (current[id] || 0) + delta) }));
  }

  return <>
    <Back to="#orders">Orders</Back>
    <PageTitle title="New order" />
    <div className="split">
      <section className="panel padded">
        <SectionTitle title="Products" />
        <SearchField label="Search products" placeholder="Search by name or SKU" value={query} onChange={setQuery} />
        <div className="product-list">{matches.map(product => <div className="product-row" key={product.id}>
          <div><strong>{product.name}</strong><small>{product.size} <span aria-hidden="true">·</span> {product.id}</small></div>
          <span className="mono">{money(product.price)}</span>
          <button className="icon-button outline" onClick={() => change(product.id, 1)} aria-label={'Add ' + product.name}><Plus size={18} /></button>
        </div>)}</div>
        {matches.length === 0 && <p className="empty">No products found.</p>}
      </section>
      <section className="panel padded sticky">
        <SectionTitle title="Order summary" />
        {lines.length === 0 && <p className="empty left">Select a product to start the order.</p>}
        {lines.map(line => <div className="cart-row" key={line.id}>
          <div><strong>{line.name}</strong><small className="mono">{money(line.price)} each</small></div>
          <div className="stepper">
            <button aria-label={'Remove one ' + line.name} onClick={() => change(line.id, -1)}><Minus size={14} /></button>
            <span className="mono">{line.quantity}</span>
            <button aria-label={'Add one ' + line.name} onClick={() => change(line.id, 1)}><Plus size={14} /></button>
          </div>
          <strong className="mono number">{money(line.price * line.quantity)}</strong>
        </div>)}
        <div className="total-line"><span>Order total</span><strong>{money(total)}</strong></div>
        <button className="button primary wide" disabled={!lines.length} onClick={() => onSave(lines)}>Continue to payment<ArrowRight size={17} /></button>
      </section>
    </div>
  </>;
}

function PaymentForm({ order, customers, customer, setCustomer, onSave }) {
  const remaining = orderTotal(order) - sum(order.payments);
  const [rows, setRows] = useState([{ id: 1, method: 'Cash', amount: remaining, reference: '' }]);
  const [nextId, setNextId] = useState(2);
  const [error, setError] = useState('');
  const entered = rows.reduce((value, row) => value + Number(row.amount), 0);
  const hasCredit = rows.some(row => row.method === 'Customer credit');
  const selected = customers.find(item => item.id === customer);

  function update(id, key, value) {
    setRows(current => current.map(row => row.id === id ? { ...row, [key]: value } : row));
  }

  function submit(event) {
    event.preventDefault();
    if (entered > remaining) {
      setError('The recorded amount exceeds the order balance.');
      return;
    }
    setError('');
    onSave(rows.map(({ method, amount, reference }) => ({ method, amount: Number(amount), reference })));
  }

  return <form onSubmit={submit} className="stack">
    {rows.map((row, index) => <fieldset key={row.id} className="payment-fields">
      <legend>Payment {index + 1}</legend>
      <div className="fields-inline">
        <label>Method<select value={row.method} onChange={event => update(row.id, 'method', event.target.value)}>
          {tenderMethods.map(method => <option key={method}>{method}</option>)}
        </select></label>
        <label>Amount (₦)<input type="number" required min="0.01" step="0.01" value={row.amount} onChange={event => update(row.id, 'amount', event.target.value)} /></label>
      </div>
      {row.method === 'Bank transfer' && <label>Transaction reference or note<input required value={row.reference} onChange={event => update(row.id, 'reference', event.target.value)} /></label>}
      {rows.length > 1 && <button type="button" className="link-button" onClick={() => setRows(current => current.filter(item => item.id !== row.id))}>Remove payment {index + 1}</button>}
    </fieldset>)}
    <button type="button" className="link-button" onClick={() => {
      setRows(current => [...current, { id: nextId, method: 'Bank transfer', amount: Math.max(0, remaining - entered), reference: '' }]);
      setNextId(nextId + 1);
    }}><Plus size={16} />Add payment method</button>
    {hasCredit && <div>
      <label>Customer account<select required value={customer} onChange={event => setCustomer(event.target.value)}>
        <option value="">Select a customer</option>
        {customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {selected && <p className="muted field-hint">{selected.phone} · {money(balance(selected))} currently outstanding</p>}
    </div>}
    <div className="total-line compact"><span>Balance after payment</span><strong className="mono">{money(remaining - entered)}</strong></div>
    {error && <p role="alert" className="message error">{error}</p>}
    <button className="button primary wide" type="submit">Save payment</button>
  </form>;
}

function OrderDetail({ order, customers, onUpdate, onCredit, onDispatch }) {
  const [customer, setCustomer] = useState(order.customer);
  const total = orderTotal(order);
  const recorded = sum(order.payments);
  const name = customers.find(item => item.id === (order.customer || customer))?.name || 'Walk-in customer';

  function savePayment(payments) {
    const combined = [...order.payments, ...payments];
    const status = sum(combined) >= total ? 'At Reception' : 'Awaiting payment';
    const credit = sum(payments.filter(payment => payment.method === 'Customer credit'));
    onUpdate({ ...order, customer, payments: combined, status });
    if (credit) onCredit(customer, 'Order ' + orderRef(order.id), credit);
  }

  return <>
    <Back to="#orders">Orders</Back>
    <PageTitle title={'Order ' + orderRef(order.id)} />
    <div className="split">
      <section className="panel padded">
        <SectionTitle title="Order details" />
        <Facts items={[[ 'Customer', name ], [ 'Order progress', order.status ], [ 'Payment', paymentStatus(order) ]]} />
        <table className="line-table"><thead><tr><th scope="col">Product</th><th scope="col" className="number">Qty</th><th scope="col" className="number">Amount</th></tr></thead>
          <tbody>{order.lines.map(line => <tr key={line.id}>
            <th scope="row">{line.name}<small>{line.size}</small></th><td className="number mono">{line.quantity}</td><td className="number mono">{money(line.quantity * line.price)}</td>
          </tr>)}</tbody>
        </table>
        <div className="total-line"><span>Order total</span><strong>{money(total)}</strong></div>
      </section>
      <section className="panel padded">
        <SectionTitle title="Payment" />
        {order.payments.map((payment, index) => <div className="ledger-line" key={index}><div><strong>{payment.method}</strong>{payment.reference && <small>{payment.reference}</small>}</div><span className="mono">{money(payment.amount)}</span></div>)}
        {recorded < total && <PaymentForm key={recorded} order={order} customers={customers} customer={customer} setCustomer={setCustomer} onSave={savePayment} />}
        {order.status === 'At Reception' && <div className="dispatch-action">
          <p className="muted">This order is ready to send to Dispatch.</p>
          <button className="button primary wide" onClick={() => onDispatch(order)}><Send size={17} />Push to Dispatch</button>
        </div>}
        {order.status === 'In dispatch' && <p className="message success" role="status">Sent to Dispatch for fulfillment.</p>}
      </section>
    </div>
  </>;
}

function Customers({ customers }) {
  const [query, setQuery] = useState('');
  const visible = customers.filter(customer => [customer.name, customer.phone].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageTitle title="Customer credit" />
    <section className="panel order-panel" aria-label="Customer accounts">
      <div className="table-toolbar"><SearchField label="Search customers" placeholder="Customer name or phone" value={query} onChange={setQuery} /></div>
      <div className="table-scroll"><table className="customers-table">
        <thead><tr><th scope="col">Customer</th><th scope="col">Phone</th><th scope="col" className="number">Outstanding</th><th scope="col" className="number">Credit limit</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead>
        <tbody>{visible.map(customer => <tr key={customer.id}>
          <th scope="row"><a className="record-link" href={'#customer/' + customer.id}>{customer.name}</a></th><td className="mono muted">{customer.phone}</td>
          <td className="mono number">{money(balance(customer))}</td><td className="mono number muted">{money(customer.limit)}</td>
          <td><a className="icon-link" href={'#customer/' + customer.id} aria-label={'Open ' + customer.name}><ChevronRight size={17} /></a></td>
        </tr>)}</tbody>
      </table></div>
      {visible.length === 0 && <p className="empty">No customers found.</p>}
    </section>
  </>;
}

function oldestDebt(customer) {
  let available = -sum(customer.ledger.filter(entry => entry.amount < 0));
  const charges = customer.ledger.filter(entry => entry.amount > 0)
    .sort((first, second) => new Date(first.date) - new Date(second.date));
  for (const charge of charges) {
    if (available < charge.amount) {
      const days = Math.round((new Date('22 Dec 2026') - new Date(charge.date)) / 86400000);
      return days === 0 ? 'Today' : days + ' days';
    }
    available -= charge.amount;
  }
  return '—';
}

function CustomerDetail({ customer, onCredit, onRepayment }) {
  const [repaying, setRepaying] = useState(false);
  const [method, setMethod] = useState('Cash');
  const [saved, setSaved] = useState(false);

  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const amount = Number(data.get('amount'));
    onCredit(customer.id, method + ' repayment', -amount, String(data.get('reference') || ''));
    onRepayment(method, amount);
    setRepaying(false);
    setSaved(true);
  }

  return <>
    <Back to="#credit">Customer credit</Back>
    <PageTitle title={customer.name}>{!repaying && <button className="button primary" disabled={balance(customer) <= 0} onClick={() => { setRepaying(true); setSaved(false); }}><Plus size={18} />Record repayment</button>}</PageTitle>
    {saved && <p className="message success" role="status">Repayment recorded.</p>}
    <div className="split">
      <section className="panel padded">
        <SectionTitle title="Credit activity" />
        <table className="line-table">
          <thead><tr><th scope="col">Transaction</th><th scope="col">Date</th><th scope="col" className="number">Amount</th></tr></thead>
          <tbody>{customer.ledger.map((entry, index) => <tr key={index}><th scope="row">{entry.label}{entry.reference && <small>{entry.reference}</small>}</th>
            <td className="mono muted">{entry.date}</td><td className="mono number">{entry.amount < 0 ? '−' : '+'}{money(Math.abs(entry.amount))}</td></tr>)}</tbody>
        </table>
      </section>
      <section className="panel padded">
        <SectionTitle title={repaying ? 'Record repayment' : 'Account balance'} />
        {repaying ? <form onSubmit={submit} className="stack">
          <label>Amount (₦)<input autoFocus type="number" name="amount" min="0.01" max={balance(customer)} step="0.01" required /></label>
          <label>Method<select value={method} onChange={event => setMethod(event.target.value)}><option>Cash</option><option>Bank transfer</option></select></label>
          {method === 'Bank transfer' && <label>Transaction reference or note<input name="reference" required /></label>}
          <button type="submit" className="button primary wide">Save repayment</button>
          <button type="button" className="button outline wide" onClick={() => setRepaying(false)}>Cancel</button>
        </form> : <>
          <div className="account-balance">{money(balance(customer))}<small>Outstanding balance</small></div>
          <Facts items={[[ 'Credit limit', money(customer.limit) ], [ 'Oldest unpaid charge', oldestDebt(customer) ], [ 'Contact phone', customer.phone ]]} />
        </>}
      </section>
    </div>
  </>;
}
