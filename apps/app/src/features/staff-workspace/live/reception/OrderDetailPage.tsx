/**
 * @file Reception order detail: lines, payments, push to Dispatch, cancellation and the order log.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router';
import { Send } from 'lucide-react';
import { deriveOrderProgress, type OrderDto } from '@repo/shared';
import { ConfirmModal } from '@repo/ui/component/ConfirmModal';
import { Modal, ModalFooter } from '@repo/ui/component/Modal';
import { formatMoney, formatQuantity, scaled } from '../../../api/decimal';
import { parseDepartmentChoices, parseOrder } from '../../../api/operations';
import { Confirmation, Problem } from '../kit';
import { can, useOnline, useSubmit, type LiveContext } from '../kit-hooks';
import {
  amountDue,
  customerLabel,
  isOpenAtReception,
  isReadyToPush,
  orderLog,
  orderStage,
  paymentLabel,
  tenderName,
} from './model';
import {
  Back,
  ExpandableRow,
  Facts,
  PageTitle,
  Rx,
  SectionTitle,
  formatDate,
  formatTime,
} from './parts';
import { PaymentForm } from './PaymentForm';

export function OrderDetailPage({
  context,
  id,
}: {
  context: LiveContext;
  id: string;
}): React.ReactElement {
  const { api, scope, session } = context;
  const [search] = useSearchParams();
  const base = `/workspace/${session.departmentId}`;
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [pushing, setPushing] = useState<{
    choices: { id: string; name: string }[];
    target: string;
  } | null>(null);
  const action = useSubmit(context);
  const online = useOnline();
  const reasonRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setOrder(parseOrder(await api.request(`/api/v1/orders/${id}`, { scope })));
      setLoadError(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load this order.');
    }
  }, [api, scope, id]);
  useEffect(() => {
    void load();
  }, [load]);

  if (loadError)
    return (
      <Rx>
        <Back to={`${base}/records`}>Orders</Back>
        <p role="alert" className="message error">
          {loadError}
        </p>
        <button className="button outline" onClick={() => void load()}>
          Retry
        </button>
      </Rx>
    );
  if (!order) return <p role="status">Loading order…</p>;

  const progress = deriveOrderProgress(order);
  const stage = orderStage(order);
  const due = amountDue(order);
  const open = isOpenAtReception(order);
  const owing = scaled(due) > 0n && order.status !== 'CANCELLED';
  const canPay = can(session, 'payments:create');
  const canPush = can(session, 'orders:push');
  const canCancel = can(session, 'orders:cancel');
  const onCredit = order.status === 'PENDING_SETTLEMENT' && owing;
  const hasCustomer = Boolean(order.customerId);
  const money = (amount: string) => formatMoney(amount, order.currency);
  const from = search.get('from');
  const customerId = search.get('customer');
  const back =
    from === 'credit' && customerId
      ? {
          to: `${base}/credits/${customerId}`,
          label: `${order.customerName ?? 'Customer'} credit activity`,
        }
      : from === 'shift'
        ? { to: `${base}/shift`, label: 'Shift' }
        : { to: `${base}/records`, label: 'Orders' };

  const refresh = async (message: string) => {
    await load();
    setSaved(message);
  };

  const startPush = async () => {
    action.setError(null);
    try {
      const choices = parseDepartmentChoices(
        await api.request('/api/v1/orders/dispatch-departments', { scope })
      );
      if (!choices.length)
        return action.setError('There is no active dispatch department to send this to.');
      setPushing({ choices, target: choices.length === 1 ? choices[0]!.id : '' });
    } catch (error) {
      action.setError(
        error instanceof Error ? error.message : 'Could not load dispatch departments.'
      );
    }
  };

  const confirmPush = async () => {
    if (!pushing) return;
    if (!pushing.target) return action.setError('Choose a dispatch department.');
    const target = pushing.target;
    // Selling on credit books the unpaid balance to the customer's account first.
    if (onCredit) {
      const credited = await action.submit(
        `/api/v1/orders/${order.id}/payments`,
        { tenders: [{ tenderType: 'DEBT', amount: due }] },
        parseOrder
      );
      if (!credited) return setPushing(null);
    }
    const pushed = await action.submit(
      `/api/v1/orders/${order.id}/push`,
      { dispatchDepartmentId: target },
      parseOrder
    );
    setPushing(null);
    if (pushed) await refresh(`${pushed.number} sent to Dispatch.`);
    else await load();
  };

  const cancel = async () => {
    if (!reason.trim()) return action.setError('Enter the reason for cancelling.');
    const result = await action.submit(
      `/api/v1/orders/${order.id}/cancel`,
      { reason: reason.trim() },
      parseOrder
    );
    setCancelling(false);
    setReason('');
    if (result) await refresh(`${result.number} cancelled.`);
  };

  const log = orderLog(order, money);

  return (
    <Rx>
      <Back to={back.to}>{back.label}</Back>
      <PageTitle title={`Order ${order.number}`}>
        {canCancel && open && (
          <button className="button outline" onClick={() => setCancelling(true)}>
            Cancel order
          </button>
        )}
      </PageTitle>
      <Confirmation message={saved} />
      <Problem message={action.error} />
      <div className="split">
        <section className="panel padded">
          <SectionTitle title="Order details" />
          <Facts
            items={[
              ['Customer', customerLabel(order)],
              ['Taken by', order.createdByName ?? '—'],
              ['Order date', `${formatDate(order.createdAt)} · ${formatTime(order.createdAt)}`],
              ['Order progress', stage],
              ['Payment', paymentLabel(order)],
            ]}
          />
          <table className="line-table">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col" className="number">
                  Qty
                </th>
                <th scope="col" className="number">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((line) => (
                <ExpandableRow
                  key={line.itemId}
                  label={line.name}
                  details={[['Unit price', money(line.unitPrice)]]}
                >
                  <td className="number mono">{formatQuantity(line.quantity)}</td>
                  <td className="number mono">{money(line.lineTotal)}</td>
                </ExpandableRow>
              ))}
            </tbody>
          </table>
          <div className="total-line">
            <span>Order total</span>
            <strong>{money(order.totalAmount)}</strong>
          </div>
          {canPush && (isReadyToPush(order) || (onCredit && hasCustomer)) && (
            <div className="dispatch-action">
              {onCredit && (
                <p id="dispatch-credit-note" className="field-hint muted">
                  {money(due)} will be added to {order.customerName}’s credit balance.
                </p>
              )}
              <button
                className="button primary wide"
                type="button"
                aria-describedby={onCredit ? 'dispatch-credit-note' : undefined}
                disabled={action.busy || !online}
                onClick={() => void startPush()}
              >
                <Send size={17} />
                {onCredit ? 'Push to Dispatch on credit' : 'Push to Dispatch'}
              </button>
            </div>
          )}
          {onCredit && !hasCustomer && (
            <p className="field-hint muted">
              Walk-in orders must be paid in full before they go to Dispatch. To sell on credit,
              start the order with a customer account.
            </p>
          )}
          {order.status === 'PUSHED' && (
            <p className="message success" role="status">
              Sent to Dispatch for fulfillment.
            </p>
          )}
          {order.status === 'CANCELLED' && (
            <p className="message error" role="status">
              {progress.headline}
            </p>
          )}
        </section>
        <section className="panel padded">
          <SectionTitle title="Payment" />
          <div className="settlement-summary" aria-live="polite">
            <Facts
              items={[
                ['Amount received', money(progress.payment.received)],
                ...(scaled(progress.payment.onCredit) > 0n
                  ? ([['On customer credit', money(progress.payment.onCredit)]] as [
                      string,
                      React.ReactNode,
                    ][])
                  : []),
                [
                  'Balance due',
                  <strong key="due" className={owing ? 'attention-text' : ''}>
                    {money(due)}
                  </strong>,
                ],
              ]}
            />
          </div>
          {order.payments.map((payment) => (
            <div className="ledger-line" key={payment.id}>
              <div>
                <strong>
                  {payment.reversesPaymentId ? 'Reversal · ' : ''}
                  {tenderName(payment.tenderType)}
                </strong>
                {payment.bankReference && <small>{payment.bankReference}</small>}
                <small>
                  {formatDate(payment.createdAt)} · {formatTime(payment.createdAt)}
                </small>
              </div>
              <span className="mono">{money(payment.amount)}</span>
            </div>
          ))}
          {canPay && open && owing && (
            <PaymentForm
              key={order.payments.length}
              context={context}
              order={order}
              onDone={(updated) =>
                void refresh(`${updated.number} is now ${paymentLabel(updated).toLowerCase()}.`)
              }
            />
          )}
        </section>
      </div>
      <section className="panel padded activity-panel">
        <SectionTitle title="Logs" />
        <div className="table-scroll">
          <table className="line-table audit-table">
            <thead>
              <tr>
                <th scope="col">Action</th>
                <th scope="col">By</th>
                <th scope="col">When</th>
              </tr>
            </thead>
            <tbody>
              {log.map((entry, index) => (
                <ExpandableRow
                  key={index}
                  label={entry.action}
                  subtitle={entry.detail}
                  details={[
                    ['Action', entry.action],
                    ['By', entry.actor ?? '—'],
                    ['When', `${formatDate(entry.at)} · ${formatTime(entry.at)}`],
                    ...(entry.detail
                      ? ([['Details', entry.detail]] as [string, React.ReactNode][])
                      : []),
                  ]}
                >
                  <td>{entry.actor ?? '—'}</td>
                  <td className="mono muted">
                    {formatDate(entry.at)} · {formatTime(entry.at)}
                  </td>
                </ExpandableRow>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <ConfirmModal
        open={Boolean(pushing)}
        title={`Send ${order.number} to Dispatch`}
        tone="primary"
        confirmLabel={onCredit ? 'Push to Dispatch on credit' : 'Push to Dispatch'}
        busy={action.busy}
        message={
          pushing && pushing.choices.length > 1 ? (
            <label>
              Dispatch department{' '}
              <select
                value={pushing.target}
                onChange={(event) => setPushing({ ...pushing, target: event.target.value })}
              >
                <option value="">Choose</option>
                {pushing.choices.map((choice) => (
                  <option key={choice.id} value={choice.id}>
                    {choice.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            `${pushing?.choices[0]?.name ?? 'Dispatch'} will see this order. It can no longer be changed or cancelled here.`
          )
        }
        onConfirm={() => void confirmPush()}
        onCancel={() => setPushing(null)}
      />
      <Modal
        open={cancelling}
        onClose={() => setCancelling(false)}
        title={`Cancel ${order.number}`}
        size="sm"
        busy={action.busy}
        initialFocusRef={reasonRef}
        footer={
          <ModalFooter>
            <button type="button" onClick={() => setCancelling(false)}>
              Keep order
            </button>
            <button type="button" disabled={action.busy} onClick={() => void cancel()}>
              Confirm cancellation
            </button>
          </ModalFooter>
        }
      >
        <label>
          Reason
          <input
            ref={reasonRef}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
      </Modal>
      {from === 'shift' && (
        <p className="field-hint muted">
          <Link to={`${base}/shift`}>Back to the shift</Link>
        </p>
      )}
    </Rx>
  );
}
