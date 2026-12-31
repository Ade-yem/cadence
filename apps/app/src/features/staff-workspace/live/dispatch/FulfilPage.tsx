/** @file Orders to fulfil, oldest first, with what is in stock for each. No money appears here. */
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { FulfillmentOrderDto } from '@repo/shared';
import {
  Button,
  Columns,
  EmptyMessage,
  Facts,
  FormLine,
  FormLines,
  LineCell,
  Modal,
  ModalFooter,
  Notice,
  PageHeader,
  Pager,
  Panel,
  Shortfall,
} from '@repo/ui/kit';
import { parseFulfillmentOrder } from '../../../api/operations';
import { measure, whenExactly } from '../common';
import { can, useOnline, usePagedList, useSubmit, type LiveContext } from '../kit-hooks';
import { listText, shortBy } from './model';

const PAGE_SIZE = 20;

function OrderCard({
  order,
  mayFulfil,
  onFulfil,
}: {
  order: FulfillmentOrderDto;
  mayFulfil: boolean;
  onFulfil: () => void;
}) {
  const online = useOnline();
  const missing = order.items.flatMap((item) => {
    const quantity = shortBy(item);
    return quantity ? [{ ...item, quantity }] : [];
  });
  return (
    <Panel
      title={order.number}
      aside={
        <span className="cd-hint">
          {order.customerName ?? 'Walk-in customer'}, sent {whenExactly(order.pushedAt)}
        </span>
      }
    >
      <FormLines layout="check">
        {order.items.map((item) => (
          <FormLine key={item.itemId}>
            <strong>
              {item.name}
              <small>
                {shortBy(item) ? (
                  <Shortfall>
                    {/^[0.]+$/.test(item.onHand)
                      ? 'None in stock'
                      : `Only ${measure(item.onHand, item.uom)} in stock`}
                  </Shortfall>
                ) : (
                  `${measure(item.onHand, item.uom)} in stock`
                )}
              </small>
            </strong>
            <LineCell heading="Quantity" figure numeric strong>
              {measure(item.quantity, item.uom)}
            </LineCell>
          </FormLine>
        ))}
      </FormLines>
      {mayFulfil && (
        <div className="cd-pad">
          <div className="cd-form">
            <div>
              <Button
                tone="primary"
                aria-label={`Mark ${order.number} as fulfilled`}
                disabled={!online || missing.length > 0}
                onClick={onFulfil}
              >
                Mark as fulfilled
              </Button>
            </div>
            {missing.length > 0 && (
              <p className="cd-hint">
                {listText(missing)} short. Accept the next batch first, or wait for it.
              </p>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

function FulfilDialog({
  context,
  order,
  onClose,
  onFulfilled,
  onGone,
}: {
  context: LiveContext;
  order: FulfillmentOrderDto;
  onClose: () => void;
  onFulfilled: () => void;
  /** Someone else dealt with it first. */
  onGone: () => void;
}) {
  const { submit, busy, error, errorCode } = useSubmit(context);
  const online = useOnline();
  // An order sent to Dispatch can only be fulfilled, so a refused status means it already was.
  const gone = errorCode === 'INVALID_STATUS_TRANSITION';
  useEffect(() => {
    if (gone) onGone();
    // Told once per refusal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);
  const fulfil = async () => {
    const done = await submit(`/api/v1/orders/${order.id}/fulfill`, {}, parseFulfillmentOrder);
    if (!done) return;
    toast.success(`${order.number} fulfilled`);
    onFulfilled();
  };
  return (
    <Modal
      open
      size="sm"
      title={`Fulfil ${order.number}?`}
      description="This will leave Dispatch stock."
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          <Button onClick={onClose} disabled={busy}>
            Not yet
          </Button>
          <Button tone="primary" busy={busy} disabled={!online} onClick={() => void fulfil()}>
            Mark as fulfilled
          </Button>
        </ModalFooter>
      }
    >
      <div className="cd-form">
        <Facts
          items={order.items.map((item) => ({
            label: item.name,
            value: measure(item.quantity, item.uom),
          }))}
        />
        {error && !gone && <Notice tone="problem" title={error} />}
      </div>
    </Modal>
  );
}

export function FulfilPage({ context }: { context: LiveContext }): React.ReactElement {
  const [page, setPage] = useState(1);
  const [confirming, setConfirming] = useState<FulfillmentOrderDto | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const list = usePagedList(context, '/api/v1/fulfillment/queue', parseFulfillmentOrder, {
    page,
    pageSize: PAGE_SIZE,
  });
  const { reload } = list;
  // Orders arrive while this page is open; pick them up when the person comes back to it.
  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);
  if (list.rows?.length === 0 && page > 1) setPage(page - 1);
  const mayFulfil = can(context.session, 'fulfillment:complete');

  return (
    <>
      <PageHeader title="Orders to fulfil" description="Oldest first." />
      {gone && (
        <Notice tone="waiting" title={`${gone} is no longer waiting`}>
          It was already fulfilled, perhaps on another device. Stock went down once.
        </Notice>
      )}
      {list.rows?.length ? (
        <Columns even>
          {list.rows.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              mayFulfil={mayFulfil}
              onFulfil={() => {
                setGone(null);
                setConfirming(order);
              }}
            />
          ))}
        </Columns>
      ) : (
        <Panel>
          {list.error ? (
            <div role="alert">
              <EmptyMessage
                title="Couldn’t load orders"
                action={<Button onClick={reload}>Try again</Button>}
              >
                {list.error}
              </EmptyMessage>
            </div>
          ) : list.rows ? (
            <EmptyMessage title="No orders waiting">
              Orders appear here when Reception sends them.
            </EmptyMessage>
          ) : (
            <p role="status" className="cd-pad">
              Loading orders…
            </p>
          )}
        </Panel>
      )}
      {list.pageInfo && list.pageInfo.totalRecords > PAGE_SIZE && (
        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          total={list.pageInfo.totalRecords}
          onPage={setPage}
        />
      )}
      {confirming && (
        <FulfilDialog
          context={context}
          order={confirming}
          onClose={() => setConfirming(null)}
          onFulfilled={() => {
            setConfirming(null);
            reload();
          }}
          onGone={() => {
            setGone(confirming.number);
            setConfirming(null);
            reload();
          }}
        />
      )}
    </>
  );
}
