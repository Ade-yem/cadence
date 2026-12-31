import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PERMISSION_KEYS, type InvoiceStatus } from '@repo/shared';
import { ApiError } from '@repo/ui/api/http';
import { AuthNotice } from '@repo/ui/component/AuthNotice';
import { PermissionGate } from '../components/PermissionGate';
import { useTenant } from '../context/tenant-context';
import { hasClientPermission } from '../permissions';
import { fetchCheckoutStatus, subscriptionsPath } from './subscriptions-api';

export function SubscriptionCallbackPage() {
  const { actor, businessId } = useTenant();
  const [query] = useSearchParams();
  const txRef = query.get('tx_ref') ?? '';
  const checkoutStatus = query.get('status');
  if (!hasClientPermission(actor, PERMISSION_KEYS.SUBSCRIPTION_READ)) {
    return <PermissionGate permission={PERMISSION_KEYS.SUBSCRIPTION_READ} />;
  }
  return (
    <CheckoutResult
      key={`${businessId}:${txRef}`}
      txRef={/^[A-Za-z0-9_-]{1,100}$/.test(txRef) ? txRef : ''}
      checkoutClosed={checkoutStatus === 'failed' || checkoutStatus === 'cancelled'}
    />
  );
}

type Result = InvoiceStatus | 'unavailable' | 'missing' | 'closed';

function CheckoutResult({ txRef, checkoutClosed }: { txRef: string; checkoutClosed: boolean }) {
  const { api, businessId } = useTenant();
  const [result, setResult] = useState<Result>(txRef ? 'PENDING' : 'missing');
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(!!txRef);

  useEffect(() => {
    if (!txRef) return;
    const controller = new AbortController();
    let checksLeft = checkoutClosed ? 1 : 16;
    let timer: ReturnType<typeof setTimeout>;

    async function check() {
      try {
        const { status } = await fetchCheckoutStatus(api, businessId, txRef, controller.signal);
        if (controller.signal.aborted) return;
        if (status === 'PENDING' && --checksLeft > 0) {
          timer = setTimeout(() => void check(), 3000);
          return;
        }
        setResult(status === 'PENDING' && checkoutClosed ? 'closed' : status);
      } catch (error) {
        if (controller.signal.aborted) return;
        setResult(error instanceof ApiError && error.status === 404 ? 'missing' : 'unavailable');
      }
      setChecking(false);
    }

    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [api, businessId, txRef, checkoutClosed, attempt]);

  const notices = {
    PAID: 'Payment confirmed. Your subscription has been updated.',
    PENDING: checking
      ? 'Checking your payment with Crosspoint. Please wait and do not pay twice.'
      : 'Payment confirmation is still waiting. Do not pay twice — check again in a moment.',
    FAILED: 'Payment could not be confirmed. Return to subscriptions to try again.',
    REFUNDED: 'This payment has been refunded.',
    closed: 'Checkout closed before payment was confirmed.',
    missing: 'No matching checkout was found for this business.',
    unavailable: 'Could not check your payment status. Please try again.',
  };

  return (
    <section className="mx-auto max-w-xl space-y-gutter-lg rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-lg text-on-surface sm:p-gutter-xl">
      <h1 className="font-display text-headline-lg">Payment status</h1>
      <div role={result === 'unavailable' ? 'alert' : 'status'} aria-live="polite">
        <AuthNotice
          tone={result === 'PAID' ? 'success' : result === 'unavailable' ? 'error' : 'info'}
        >
          {notices[result]}
        </AuthNotice>
      </div>
      <div className="flex flex-wrap items-center gap-gutter-md">
        {result === 'PAID' ? (
          // Reload the workspace session to pick up the newly active entitlements.
          <a
            href={subscriptionsPath}
            className="text-label-lg text-primary underline underline-offset-4"
          >
            View subscription
          </a>
        ) : (
          <Link
            to={subscriptionsPath}
            className="text-label-lg text-primary underline underline-offset-4"
          >
            Back to subscriptions
          </Link>
        )}
        {txRef &&
          !checking &&
          (result === 'PENDING' || result === 'unavailable' || result === 'closed') && (
            <button
              type="button"
              className="rounded-md border border-outline-variant px-gutter-md py-gutter-sm text-label-lg text-primary hover:bg-secondary-container"
              onClick={() => {
                setChecking(true);
                setResult('PENDING');
                setAttempt(attempt + 1);
              }}
            >
              Check payment status
            </button>
          )}
      </div>
    </section>
  );
}
