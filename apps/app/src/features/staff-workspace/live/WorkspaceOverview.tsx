/**
 * @file Workspace overview: an exception-first command centre for the signed-in department.
 * Every figure is derived from records the caller's permissions already allow; nothing is estimated.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CircleAlert,
  CircleCheck,
  Clock3,
  FileText,
  History,
  PackagePlus,
  ReceiptText,
  ShoppingBasket,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { ProcurementReceiptDto, ShiftDto } from '@repo/shared';
import { formatMoney, totalsByCurrency } from '../../api/decimal';
import {
  parseActivityItem,
  parseExpense,
  parsePurchaseOrder,
  parseReceipt,
  parseShift,
} from '../../api/operations';
import type { ApiClient } from '@repo/ui/api/http';
import { scopeFor, type ReferenceData } from '../../api/reference-data';
import type { StaffSession } from '@repo/ui/auth/auth';
import { can, useKeysetList, useList, type LiveContext } from './kit-hooks';

export interface OverviewLink {
  path: string;
  label: string;
}

interface Props {
  api: ApiClient;
  session: StaffSession;
  data: ReferenceData;
  base: string;
  departmentLabel: string;
  /** Pages the caller may open, already filtered by permission. */
  links: OverviewLink[];
  /** Injectable for deterministic tests. */
  now?: Date;
}

const ACTIONS: Record<string, { Icon: LucideIcon; hint: string }> = {
  '/receipts/new': { Icon: PackagePlus, hint: 'Log a supplier delivery' },
  '/records': { Icon: BookOpen, hint: 'Posted entries and reversals' },
  '/expenses': { Icon: Wallet, hint: 'Record and review spending' },
  '/catalogue': { Icon: ShoppingBasket, hint: 'Items your team works with' },
  '/suppliers': { Icon: Truck, hint: 'Who you buy from' },
  '/customers': { Icon: Users, hint: 'Accounts and contacts' },
  '/batches/new': { Icon: PackagePlus, hint: 'Record a production batch' },
  '/orders/new': { Icon: ReceiptText, hint: 'Take a customer order' },
  '/transfers': { Icon: Truck, hint: 'Stock waiting for acceptance' },
  '/fulfilment': { Icon: ReceiptText, hint: 'Orders ready to fulfil' },
  '/counts': { Icon: BookOpen, hint: 'Count physical stock' },
  '/credits': { Icon: Wallet, hint: 'Balances owed by customers' },
};

const isoDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const moneyLine = (rows: { amount: string; currency: string }[]) => {
  const totals = totalsByCurrency(rows);
  if (!totals.length) return '—';
  return totals.length === 1 ? totals[0]! : `${totals[0]} +${totals.length - 1} more`;
};

const greeting = (now: Date) =>
  now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';

const label = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

interface Attention {
  id: string;
  tone: 'urgent' | 'info';
  title: string;
  detail: string;
  to?: string;
  action?: string;
  onRetry?: () => void;
}

interface Activity {
  id: string;
  at: string;
  title: string;
  detail: string;
  amount: string;
  status: string;
  tone: 'ok' | 'pending' | 'void';
  to: string;
}

export function WorkspaceOverview({
  api,
  session,
  data,
  base,
  departmentLabel,
  links,
  now: fixedNow,
}: Props): React.ReactElement {
  const [now] = useState(() => fixedNow ?? new Date());
  const context: LiveContext = useMemo(
    () => ({ api, session, scope: scopeFor(session) }),
    [api, session]
  );
  const isStore = session.departmentType === 'STORE' || session.department === 'procurement';
  const readsReceipts = isStore && can(session, 'procurement:read');
  const readsExpenses = can(session, 'expenses:read');
  const readsActivity =
    readsReceipts ||
    readsExpenses ||
    can(session, 'inventory:count') ||
    can(session, 'inventory:adjust') ||
    can(session, 'shifts:read');
  const readsShifts = can(session, 'shifts:read');
  const [currentShift, setCurrentShift] = useState<ShiftDto | null>(null);
  useEffect(() => {
    if (!readsShifts) return;
    const controller = new AbortController();
    api
      .request(`/api/v1/shifts/current?departmentId=${session.departmentId}`, {
        scope: context.scope,
        signal: controller.signal,
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        setCurrentShift(res && typeof res === 'object' && 'id' in res ? parseShift(res) : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setCurrentShift(null);
      });
    return () => controller.abort();
  }, [api, context.scope, readsShifts, session.departmentId]);
  const receipts = useList(context, '/api/v1/procurement/receipts', parseReceipt, readsReceipts);
  const purchaseOrders = useList(
    context,
    '/api/v1/procurement/purchase-orders',
    parsePurchaseOrder,
    readsReceipts
  );
  const expenses = useList(context, '/api/v1/expenses', parseExpense, readsExpenses);
  const activityFeed = useKeysetList(context, '/api/v1/activity', parseActivityItem, {
    limit: 6,
    enabled: readsActivity,
  });

  const today = isoDay(now);
  const weekStart = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));

  const posted = (receipts.rows ?? []).filter((r) => r.status === 'POSTED' && !r.reversesReceiptId);
  const deliveriesToday = posted.filter((r) => r.receivedOn === today);
  const receivedThisWeek = posted.filter((r) => r.receivedOn >= weekStart && r.receivedOn <= today);
  const reversedThisWeek = (receipts.rows ?? []).filter(
    (r) => r.status === 'REVERSED' && r.receivedOn >= weekStart
  );
  const awaiting = (expenses.rows ?? []).filter((e) => e.status === 'PENDING_APPROVAL');
  const approvedToday = (expenses.rows ?? []).filter(
    (e) => e.status === 'APPROVED' && isoDay(new Date(e.createdAt)) === today
  );
  const money = (r: ProcurementReceiptDto) => ({ amount: r.totalAmount, currency: r.currency });

  const kpis: { label: string; value: string; note: string; Icon: LucideIcon }[] = [];
  const pending = (list: { rows: unknown[] | null; error: string | null }) =>
    list.error ? 'Unavailable' : list.rows === null ? '…' : null;
  if (readsReceipts) {
    kpis.push({
      label: 'Deliveries today',
      value: pending(receipts) ?? String(deliveriesToday.length),
      note: receipts.rows ? moneyLine(deliveriesToday.map(money)) : 'Posted receipts',
      Icon: Truck,
    });
    kpis.push({
      label: 'Received, last 7 days',
      value: pending(receipts) ?? moneyLine(receivedThisWeek.map(money)),
      note: receipts.rows
        ? `${receivedThisWeek.length} posted ${receivedThisWeek.length === 1 ? 'receipt' : 'receipts'}`
        : 'Posted receipts',
      Icon: BookOpen,
    });
  }
  if (readsExpenses)
    kpis.push({
      label: 'Cash awaiting approval',
      value: pending(expenses) ?? String(awaiting.length),
      note: expenses.rows ? moneyLine(awaiting) : 'Pending requests',
      Icon: Wallet,
    });
  if (data.items)
    kpis.push({
      label: isStore ? 'Active materials' : 'Active products',
      value: String(data.items.length),
      note: data.suppliers
        ? `${data.suppliers.length} active ${data.suppliers.length === 1 ? 'supplier' : 'suppliers'}`
        : 'In your catalogue',
      Icon: ShoppingBasket,
    });

  const attention: Attention[] = [];
  if (receipts.error)
    attention.push({
      id: 'receipts-error',
      tone: 'urgent',
      title: 'Receiving ledger could not load',
      detail: receipts.error,
      onRetry: receipts.reload,
    });
  if (expenses.error)
    attention.push({
      id: 'expenses-error',
      tone: 'urgent',
      title: 'Cash could not load',
      detail: expenses.error,
      onRetry: expenses.reload,
    });
  if (awaiting.length)
    attention.push(
      can(session, 'expenses:approve')
        ? {
            id: 'approve',
            tone: 'urgent',
            title: `${awaiting.length} cash ${awaiting.length === 1 ? 'request needs' : 'requests need'} your decision`,
            detail: `${moneyLine(awaiting)} waiting for approval.`,
            to: `${base}/expenses`,
            action: 'Review',
          }
        : {
            id: 'awaiting',
            tone: 'info',
            title: `${awaiting.length} cash ${awaiting.length === 1 ? 'request is' : 'requests are'} awaiting approval`,
            detail: 'A manager will approve or reject them.',
            to: `${base}/expenses`,
            action: 'View',
          }
    );
  const overduePos = (purchaseOrders.rows ?? []).filter(
    (po) =>
      (po.status === 'OPEN' || po.status === 'PARTIALLY_RECEIVED') &&
      po.expectedOn !== null &&
      po.expectedOn < today
  );
  if (overduePos.length)
    attention.push({
      id: 'overdue-pos',
      tone: 'urgent',
      title: `${overduePos.length} purchase ${overduePos.length === 1 ? 'order is' : 'orders are'} overdue`,
      detail: `${overduePos
        .map((p) => p.number)
        .slice(0, 3)
        .join(', ')} past expected delivery date.`,
      to: `${base}/purchase-orders`,
      action: 'Review POs',
    });
  if (reversedThisWeek.length)
    attention.push({
      id: 'reversed',
      tone: 'info',
      title: `${reversedThisWeek.length} ${reversedThisWeek.length === 1 ? 'receipt was' : 'receipts were'} reversed this week`,
      detail: 'Check the reasons recorded against each reversal.',
      to: `${base}/records`,
      action: 'Open ledger',
    });
  if (data.items && data.items.length === 0)
    attention.push({
      id: 'catalogue',
      tone: 'info',
      title: isStore ? 'Your material catalogue is empty' : 'Your product catalogue is empty',
      detail: 'Entries need catalogue items. Ask your administrator to add them.',
      to: `${base}/catalogue`,
      action: 'Open catalogue',
    });
  if (data.suppliers && data.suppliers.length === 0)
    attention.push({
      id: 'suppliers',
      tone: 'info',
      title: 'No active suppliers yet',
      detail: 'Add a supplier before recording deliveries.',
      to: `${base}/suppliers`,
      action: 'Add supplier',
    });

  const activity: Activity[] = (activityFeed.rows ?? []).slice(0, 6).map((item) => ({
    id: `${item.type}-${item.id}`,
    at: item.occurredAt,
    title: item.title,
    detail: item.actorName,
    amount: item.amount && item.currency ? formatMoney(item.amount, item.currency) : '—',
    status: label(item.status),
    tone:
      item.status === 'POSTED' || item.status === 'APPROVED' || item.status === 'SEALED'
        ? 'ok'
        : item.status === 'PENDING_APPROVAL' || item.status === 'OPEN'
          ? 'pending'
          : 'void',
    to:
      item.target.kind === 'receipt'
        ? `${base}/records`
        : item.target.kind === 'purchase_order'
          ? `${base}/purchase-orders`
          : item.target.kind === 'expense'
            ? `${base}/expenses`
            : item.target.kind === 'shift'
              ? `${base}/shift`
              : `${base}/history`,
  }));
  const activityLoading = readsActivity && activityFeed.rows === null && !activityFeed.error;

  const primary = links.find((l) => /\/(receipts|batches|orders)\/new$/.test(l.path));
  const quick = links.filter((l) => ACTIONS[l.path.slice(base.length)] && l !== primary);
  const dateLine = now.toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="ov">
      <header className="ov-hero anim-fade-up-1">
        <div>
          <p className="ov-kicker">
            <time dateTime={today}>{dateLine}</time>
            <span aria-hidden="true">·</span>
            {departmentLabel}
            <span aria-hidden="true">·</span>
            {session.branchName}
          </p>
          <h1>
            {greeting(now)}, {session.displayName}.
          </h1>
          <p className="ov-lede">
            {attention.some((a) => a.tone === 'urgent')
              ? 'A few things need you before the shift moves on.'
              : `Here’s where ${departmentLabel.toLowerCase()} stands today.`}
          </p>
        </div>
        <div className="ov-hero-actions">
          {readsExpenses && can(session, 'expenses:create') && (
            <Link className="ov-button ov-button-quiet" to={`${base}/expenses`}>
              <Wallet size={16} aria-hidden="true" /> Log cash
            </Link>
          )}
          {primary && (
            <Link className="ov-button" to={primary.path}>
              {primary.label} <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
      </header>

      {kpis.length > 0 && (
        <section className="ov-kpis anim-fade-up-2" aria-label="Today at a glance">
          {kpis.map(({ label: name, value, note, Icon }) => (
            <div className="ov-kpi" key={name}>
              <p className="ov-kpi-label">
                <Icon size={15} aria-hidden="true" />
                {name}
              </p>
              <strong className="ov-kpi-value">{value}</strong>
              <p className="ov-kpi-note">{note}</p>
            </div>
          ))}
        </section>
      )}

      <div className="ov-grid anim-fade-up-3">
        <section className="ov-card ov-attention" aria-labelledby="ov-attention-title">
          <div className="ov-card-head">
            <h2 id="ov-attention-title">Needs your attention</h2>
            <span className="ov-count">{attention.length}</span>
          </div>
          {attention.length === 0 ? (
            <div className="ov-clear">
              <CircleCheck size={22} aria-hidden="true" />
              <div>
                <strong>Nothing needs you right now</strong>
                <p>Approvals, reversals and setup gaps will show up here.</p>
              </div>
            </div>
          ) : (
            <ul className="ov-list">
              {attention.map((item) => (
                <li key={item.id} className={`ov-alert ov-alert-${item.tone}`}>
                  <span className="ov-alert-icon">
                    {item.tone === 'urgent' ? (
                      <CircleAlert size={18} aria-hidden="true" />
                    ) : (
                      <Clock3 size={18} aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.detail}</p>
                  </div>
                  {item.to ? (
                    <Link to={item.to} className="ov-link">
                      {item.action} <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  ) : item.onRetry ? (
                    <button type="button" className="ov-link" onClick={item.onRetry}>
                      Retry
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="ov-card" aria-labelledby="ov-actions-title">
          <div className="ov-card-head">
            <h2 id="ov-actions-title">Quick actions</h2>
          </div>
          <nav className="ov-actions" aria-label="Quick actions">
            {quick.map((link) => {
              const { Icon, hint } = ACTIONS[link.path.slice(base.length)]!;
              return (
                <Link key={link.path} to={link.path} className="ov-action">
                  <span className="ov-action-icon">
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span>
                    <strong>{link.label}</strong>
                    <small>{hint}</small>
                  </span>
                  <ArrowRight size={14} className="ov-action-arrow" aria-hidden="true" />
                </Link>
              );
            })}
          </nav>
          <div className="ov-shift">
            <Clock3 size={16} aria-hidden="true" />
            {readsShifts ? (
              currentShift ? (
                <p>
                  <strong>Shift {label(currentShift.status)}</strong> · opened by{' '}
                  {currentShift.openedByName} at{' '}
                  <span className="ov-feed-time">
                    {new Date(currentShift.openedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  .{' '}
                  <Link className="ov-link" to={`${base}/shift`}>
                    Open handover
                  </Link>
                </p>
              ) : (
                <p>
                  <strong>No open shift</strong> for this department.{' '}
                  <Link className="ov-link" to={`${base}/shift`}>
                    Open shift
                  </Link>
                </p>
              )
            ) : (
              <p>
                <strong>Shift tracking</strong> is available to shift staff.
              </p>
            )}
          </div>
        </section>
      </div>

      {readsActivity && (
        <section
          className="ov-card ov-activity anim-fade-up-card"
          aria-labelledby="ov-activity-title"
        >
          <div className="ov-card-head">
            <div>
              <h2 id="ov-activity-title">Recent activity</h2>
              <p>The latest entries posted from this department.</p>
            </div>
            {readsReceipts && (
              <Link className="ov-link" to={`${base}/records`}>
                <History size={14} aria-hidden="true" /> Full ledger
              </Link>
            )}
          </div>
          {activityLoading ? (
            <p className="ov-empty" role="status">
              Loading recent entries…
            </p>
          ) : activity.length === 0 ? (
            <div className="ov-empty">
              <FileText size={20} aria-hidden="true" />
              <p>No entries yet. Deliveries and cash you record will appear here.</p>
            </div>
          ) : (
            <ol className="ov-feed">
              {activity.map((row) => (
                <li key={row.id}>
                  <Link to={row.to} className="ov-feed-row">
                    <time dateTime={row.at} className="ov-feed-time">
                      {new Date(row.at).toLocaleString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                    <span className="ov-feed-main">
                      <strong>{row.title}</strong>
                      <small>{row.detail}</small>
                    </span>
                    <span className={`ov-status ov-status-${row.tone}`}>{row.status}</span>
                    <span className="ov-feed-amount">{row.amount}</span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
      {approvedToday.length > 0 && (
        <p className="ov-footnote">
          {approvedToday.length} cash {approvedToday.length === 1 ? 'entry' : 'entries'} approved
          today · {moneyLine(approvedToday)}
        </p>
      )}
    </div>
  );
}
