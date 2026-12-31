/**
 * @file One order at Reception: what was ordered, how it is paid, sending it to Dispatch and its
 * history.
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { ApiCustomer } from '@repo/ui/api/contracts';
import {
  Button,
  Columns,
  DataTable,
  EmptyMessage,
  Facts,
  HistoryList,
  Modal,
  ModalFooter,
  Notice,
  PageHeader,
  Panel,
  SelectField,
  Status,
  TextAreaField,
} from '@repo/ui/kit';
import { deriveOrderProgress } from '@repo/shared';
import { formatMoney, formatQuantity, scaled, unscaled } from '../../../api/decimal';
import { parseCustomerLedger, parseDepartmentChoices, parseOrder } from '../../../api/operations';
import { can, useOnline, useResource, useSubmit, type LiveContext } from '../kit-hooks';
import { whenExactly } from '../common';
import {
  creditLeft,
  customerLabel,
  isOpenAtReception,
  isReadyToPush,
  orderLog,
  orderStage,
  stageTone,
  toRecord,
} from './model';
import { PaymentForm } from './PaymentForm';

function CancelDialog({
  number,
  busy,
  error,
  onKeep,
  onConfirm,
}: {
  number: string;
  busy: boolean;
  error: string | null;
  onKeep: () => void;
  onConfirm: (reason: string) => void;
}) {
  const formId = useId();
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  return (
    <Modal
      open
      size="sm"
      title={`Cancel ${number}?`}
      description="The order stays in the records as cancelled. Any payment on it is returned."
      busy={busy}
      onClose={onKeep}
      footer={
        <ModalFooter>
          <Button onClick={onKeep} disabled={busy}>
            Keep order
          </Button>
          <Button type="submit" form={formId} tone="danger" busy={busy}>
            Cancel order
          </Button>
        </ModalFooter>
      }
    >
      <form
        id={formId}
        className="cd-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setChecked(true);
          if (reason.trim()) onConfirm(reason.trim());
        }}
      >
        <TextAreaField
          label="Reason"
          value={reason}
          maxLength={500}
          onChange={setReason}
          error={checked && !reason.trim() ? 'Say why it is being cancelled' : null}
        />
        {error && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}

export function OrderDetailPage({
  context,
  id,
  customers,
}: {
  context: LiveContext;
  id: string;
  customers: ApiCustomer[];
}): React.ReactElement {
  const { session } = context;
  const base = `/workspace/${session.departmentId}`;
  const back = { to: `${base}/records`, label: 'Orders' };
  const {
    data: order,
    error: loadError,
    reload,
  } = useResource(context, `/api/v1/orders/${id}`, parseOrder);
  const [cancelling, setCancelling] = useState(false);
  const [target, setTarget] = useState('');
  const push = useSubmit(context);
  const cancel = useSubmit(context);
  const online = useOnline();

  const openHere = order ? isOpenAtReception(order) : false;
  const canPush = can(session, 'orders:push') && openHere;
  const dispatch = useResource(
    context,
    '/api/v1/orders/dispatch-departments',
    parseDepartmentChoices,
    canPush
  );
  const owing = order ? scaled(toRecord(order)) > 0n : false;
  const account = useResource(
    context,
    `/api/v1/customers/${order?.customerId}/ledger`,
    parseCustomerLedger,
    Boolean(order?.customerId) && owing && can(session, 'customers:ledger:read')
  );
  const { reload: reloadAccount } = account;
  // What a customer owes moves with every payment, so read it again with the order.
  const paid = useRef(order?.paidAmount);
  useEffect(() => {
    if (order && paid.current !== undefined && paid.current !== order.paidAmount) reloadAccount();
    paid.current = order?.paidAmount;
  }, [order, reloadAccount]);

  if (loadError)
    return (
      <>
        <PageHeader title="Order" back={back} />
        <Panel>
          <div role="alert">
            <EmptyMessage
              title="Couldn’t load this order"
              action={<Button onClick={reload}>Try again</Button>}
            >
              {loadError}
            </EmptyMessage>
          </div>
        </Panel>
      </>
    );
  if (!order)
    return (
      <>
        <PageHeader title="Order" back={back} />
        <p role="status">Loading this order…</p>
      </>
    );

  const money = (amount: string) => formatMoney(amount, order.currency);
  const { payment } = deriveOrderProgress(order);
  const due = toRecord(order);
  const sent = order.status === 'PUSHED' || order.status === 'FULFILLED';
  const limit = customers.find((c) => c.id === order.customerId)?.creditCeiling ?? null;
  // The server counts a sent unpaid order as used credit; for this order that is not extra.
  const otherSent = account.data
    ? unscaled(scaled(account.data.unpaidSentOrders) - (sent ? scaled(due) : 0n))
    : '0';
  const left = account.data
    ? creditLeft(limit, { balance: account.data.balance, unpaidSentOrders: otherSent })
    : null;
  const fits = left !== null && scaled(due) <= scaled(left);
  const mayPay = can(session, 'payments:create') && owing && order.status !== 'CANCELLED';

  const creditHint = !order.customerId
    ? undefined
    : sent
      ? 'This order already counts against their limit'
      : left === null
        ? 'Adds it to what this customer owes'
        : `${money(left)} left of their limit`;

  const send = async () => {
    const choices = dispatch.data ?? [];
    if (dispatch.data && !choices.length)
      return push.setError('There is no active Dispatch department to send this to.');
    if (choices.length > 1 && !target)
      return push.setError('Choose which Dispatch department gets this order.');
    const done = await push.submit(
      `/api/v1/orders/${order.id}/push`,
      choices.length ? { dispatchDepartmentId: target || choices[0]!.id } : {},
      parseOrder
    );
    reload();
    if (done) toast.success(`${done.number} sent to Dispatch`);
  };

  const dispatchChoice = (dispatch.data?.length ?? 0) > 1 && (
    <SelectField
      label="Send to"
      placeholder="Choose a Dispatch department"
      value={target}
      onChange={setTarget}
      options={dispatch.data!.map((d) => ({ value: d.id, label: d.name }))}
    />
  );
  const sendProblem = push.error && <Notice tone="problem" title={push.error} />;

  const later = canPush && order.status === 'PENDING_SETTLEMENT' && (
    <div className="cd-form">
      {(!order.customerId || fits) && dispatchChoice}
      <div>
        <Button
          wide
          busy={push.busy}
          busyLabel="Sending…"
          disabled={!order.customerId || (left !== null && !fits) || !online}
          onClick={() => void send()}
        >
          Send now, take payment later
        </Button>
        <p className="cd-hint">
          {!order.customerId
            ? 'Walk-in customers pay before the order is sent.'
            : left === null
              ? 'Uses the credit this customer has left.'
              : fits
                ? `Uses ${money(due)} of the ${money(left)} credit they have left.`
                : `They have ${money(left)} of credit left and ${money(due)} is still to pay.`}
        </p>
      </div>
      {sendProblem}
    </div>
  );

  return (
    <>
      <PageHeader
        title={`Order ${order.number}`}
        back={back}
        description={`${customerLabel(order)}${order.createdByName ? `, taken by ${order.createdByName}` : ''}, ${whenExactly(order.createdAt)}`}
        actions={
          can(session, 'orders:cancel') &&
          openHere && <Button onClick={() => setCancelling(true)}>Cancel order</Button>
        }
      />
      {sent && owing && (
        <Notice tone="waiting" title="This order was sent before it was paid">
          {money(due)} counts against {customerLabel(order)}’s credit limit until you record the
          payment.
        </Notice>
      )}
      {order.status === 'CANCELLED' && (
        <Notice title="This order was cancelled">{order.cancelReason}</Notice>
      )}
      <Columns>
        <div>
          <Panel
            title="Items"
            aside={
              <span>
                <Status tone={stageTone(order)}>{orderStage(order)}</Status>{' '}
                {sent && owing && <Status tone="waiting">Not paid</Status>}
              </span>
            }
          >
            <DataTable
              label="Items"
              rows={order.items}
              rowKey={(item) => item.itemId}
              empty={{ title: 'No items' }}
              total={{ label: 'Total', value: money(order.totalAmount) }}
              columns={[
                { key: 'name', header: 'Product', phone: 'title', cell: (item) => item.name },
                {
                  key: 'quantity',
                  header: 'Quantity',
                  numeric: true,
                  phone: 'detail',
                  phoneLabel: 'Quantity',
                  cell: (item) => formatQuantity(item.quantity),
                },
                {
                  key: 'price',
                  header: 'Price',
                  numeric: true,
                  cell: (item) => money(item.unitPrice),
                },
                {
                  key: 'amount',
                  header: 'Amount',
                  numeric: true,
                  phone: 'value',
                  cell: (item) => money(item.lineTotal),
                },
              ]}
            />
          </Panel>
          <Panel title="History" padded>
            <HistoryList
              items={orderLog(order, money).map((entry, index) => ({
                id: String(index),
                at: entry.at,
                time: whenExactly(entry.at),
                text: (
                  <>
                    {entry.text}
                    {entry.detail && <p className="cd-hint">{entry.detail}</p>}
                  </>
                ),
              }))}
            />
          </Panel>
        </div>
        <Panel title={mayPay ? 'Take payment' : 'Payment'} padded>
          {scaled(payment.received) + scaled(payment.onCredit) !== 0n || !mayPay ? (
            <Facts
              items={[
                { label: 'Received', value: money(payment.received) },
                ...(scaled(payment.onCredit) > 0n
                  ? [{ label: 'On credit', value: money(payment.onCredit) }]
                  : []),
                { label: 'Balance due', value: money(due), total: true },
              ]}
            />
          ) : null}
          {mayPay && (
            <PaymentForm
              key={order.payments.length}
              context={context}
              order={order}
              creditHint={creditHint}
              onSaved={() => {
                reload();
                toast.success('Payment saved');
              }}
            />
          )}
          {later}
          {canPush && isReadyToPush(order) && (
            <div className="cd-form">
              <p className="cd-hint">Once sent, the order can’t be changed or cancelled.</p>
              {dispatchChoice}
              {sendProblem}
              <Button
                tone="primary"
                wide
                busy={push.busy}
                busyLabel="Sending…"
                disabled={!online}
                onClick={() => void send()}
              >
                Send to Dispatch
              </Button>
            </div>
          )}
          {sent && (
            <p className="cd-hint">
              {order.status === 'FULFILLED'
                ? 'Dispatch has fulfilled this order.'
                : 'Sent to Dispatch.'}{' '}
              It can no longer be changed or cancelled here.
            </p>
          )}
        </Panel>
      </Columns>
      {cancelling && (
        <CancelDialog
          number={order.number}
          busy={cancel.busy}
          error={cancel.error}
          onKeep={() => {
            cancel.setError(null);
            setCancelling(false);
          }}
          onConfirm={async (reason) => {
            const done = await cancel.submit(
              `/api/v1/orders/${order.id}/cancel`,
              { reason },
              parseOrder
            );
            if (!done) return;
            setCancelling(false);
            reload();
            toast.success(`${done.number} cancelled`);
          }}
        />
      )}
    </>
  );
}
