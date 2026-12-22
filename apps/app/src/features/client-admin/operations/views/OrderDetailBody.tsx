import { deriveOrderProgress, type OrderDto } from '@repo/shared';
import { ModalFacts, ModalSection } from '@repo/ui/component/Modal';
import { formatMoney, formatQuantity } from '../../../api/decimal';
import { OperationTable } from '../OperationPanel';
import { StatusChip } from '../StatusChip';
import { ledgerDate, statusLabel } from '../operation-data';

/** @description Tone for the payment pill in the list and the modal. */
export function paymentTone(label: string) {
  return label === 'Paid in full' ? 'good' : label === 'On credit' ? 'warn' : 'neutral';
}

/** @description Everything about one order: where it is, how it was paid, items and history. */
export function OrderDetailBody({ order }: { order: OrderDto }) {
  const progress = deriveOrderProgress(order);
  const money = (value: string) => formatMoney(value, order.currency);
  const { payment } = progress;
  const history = [
    {
      key: 'created',
      what: 'Created',
      who: order.createdByName,
      where: order.departmentName,
      at: order.createdAt,
    },
    ...(progress.steps[1]!.done && progress.steps[1]!.at
      ? [
          {
            key: 'paid',
            what:
              progress.steps[1]!.label === 'Credit approved'
                ? 'Credit approved'
                : 'Payment recorded',
            who: null,
            where: order.departmentName,
            at: progress.steps[1]!.at,
          },
        ]
      : []),
    ...(order.pushedAt
      ? [
          {
            key: 'pushed',
            what: 'Pushed to Dispatch',
            who: order.pushedByName,
            where: order.dispatchDepartmentName,
            at: order.pushedAt,
          },
        ]
      : []),
    ...(order.fulfilledAt
      ? [
          {
            key: 'fulfilled',
            what: 'Fulfilled',
            who: order.fulfilledByName,
            where: order.dispatchDepartmentName,
            at: order.fulfilledAt,
          },
        ]
      : []),
    ...(order.cancelledAt
      ? [
          {
            key: 'cancelled',
            what: order.cancelReason ? `Cancelled: ${order.cancelReason}` : 'Cancelled',
            who: order.cancelledByName,
            where: order.departmentName,
            at: order.cancelledAt,
          },
        ]
      : []),
  ];

  return (
    <div className="divide-y divide-outline-variant">
      <div className="flex flex-wrap items-center gap-gutter-sm pb-gutter-sm">
        <StatusChip
          tone={
            order.status === 'CANCELLED' ? 'bad' : order.status === 'FULFILLED' ? 'good' : 'neutral'
          }
        >
          {statusLabel(order.status)}
        </StatusChip>
        <span className="text-body-md">{order.customerName ?? 'Walk-in'}</span>
        <span className="text-body-md text-on-surface-variant">{ledgerDate(order.createdAt)}</span>
      </div>

      <ModalSection title="Where it is now">
        <p className="text-body-md font-semibold">{progress.headline}</p>
        <ol className="grid grid-cols-2 gap-gutter-sm sm:grid-cols-4" aria-label="Order progress">
          {progress.steps.map((step) => (
            <li
              key={step.key}
              aria-current={step.done ? 'step' : undefined}
              className={`rounded-lg border p-gutter-sm text-body-md ${
                step.done
                  ? 'border-primary bg-sage-tint text-sage-ink'
                  : 'border-outline-variant text-on-surface-variant'
              }`}
            >
              <span className="block font-semibold">{step.label}</span>
              <span className="block text-label-md">
                {step.done ? (step.at ? ledgerDate(step.at) : 'Done') : 'Not yet'}
              </span>
            </li>
          ))}
        </ol>
      </ModalSection>

      <ModalSection title="Payment">
        <StatusChip tone={paymentTone(payment.label)}>{payment.label}</StatusChip>
        <ModalFacts
          items={[
            { label: 'Total', value: money(payment.total) },
            { label: 'Received (cash and transfer)', value: money(payment.received) },
            { label: 'On credit', value: money(payment.onCredit) },
            { label: 'Outstanding', value: money(payment.outstanding) },
          ]}
        />
        {order.status === 'CANCELLED' && (
          <p className="text-body-md text-on-surface-variant">
            Cancelled: every payment was reversed.
          </p>
        )}
      </ModalSection>

      <ModalSection title="Tenders">
        {order.payments.length ? (
          <OperationTable
            title="Order tenders"
            rows={order.payments}
            rowKey={(row) => row.id}
            columns={[
              {
                heading: 'Tender',
                cell: (row) => (
                  <>
                    {statusLabel(row.tenderType)}
                    {row.reversesPaymentId && ' (reversal)'}
                  </>
                ),
              },
              { heading: 'Bank reference', cell: (row) => row.bankReference ?? '—' },
              { heading: 'When', cell: (row) => ledgerDate(row.createdAt) },
              { heading: 'Amount', cell: (row) => money(row.amount), numeric: true },
            ]}
          />
        ) : (
          <p className="text-body-md text-on-surface-variant">No tenders recorded.</p>
        )}
      </ModalSection>

      <ModalSection title="Items">
        <OperationTable
          title="Order items"
          rows={order.items}
          rowKey={(row) => row.itemId}
          columns={[
            { heading: 'Item', cell: (row) => row.name },
            { heading: 'Quantity', cell: (row) => formatQuantity(row.quantity), numeric: true },
            { heading: 'Unit price', cell: (row) => money(row.unitPrice), numeric: true },
            { heading: 'Line total', cell: (row) => money(row.lineTotal), numeric: true },
          ]}
        />
        <p className="text-right font-mono tabular-nums">Order total {money(order.totalAmount)}</p>
      </ModalSection>

      <ModalSection title="History">
        <ul className="space-y-gutter-xs text-body-md">
          {history.map((event) => (
            <li key={event.key}>
              <span className="font-semibold">{event.what}</span>
              {event.who && <span> · {event.who}</span>}
              {event.where && <span> · {event.where}</span>}
              <span className="block text-label-md text-on-surface-variant">
                {ledgerDate(event.at)}
              </span>
            </li>
          ))}
        </ul>
      </ModalSection>
    </div>
  );
}
