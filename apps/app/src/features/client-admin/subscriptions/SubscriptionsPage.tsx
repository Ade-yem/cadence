import { useRef, useState } from 'react';
import { ArrowUpRight, Check, CreditCard, Layers3 } from 'lucide-react';
import { useNavigate } from 'react-router';
import {
  PERMISSION_KEYS,
  type BillingInterval,
  type ModuleKey,
  type SubscriptionPlanDto,
  type SubscriptionStatus,
  type TenantSubscriptionDto,
} from '@repo/shared';
import type { ApiClient } from '@repo/ui/api/http';
import { AuthNotice } from '@repo/ui/component/AuthNotice';
import { AuthSubmitButton } from '@repo/ui/component/AuthSubmitButton';
import { Modal } from '@repo/ui/component/Modal';
import { ErrorState } from '../../../components/shared/ErrorState';
import { SkeletonCard } from '../../../components/loading/Skeleton';
import { createKeyCache } from '../../api/idempotency';
import { useRecord } from '../components/useRecord';
import { PermissionGate } from '../components/PermissionGate';
import { useTenant } from '../context/tenant-context';
import { hasClientPermission } from '../permissions';
import { getSafeClientAdminErrorMessage } from '../services/client-admin-api';
import {
  fetchSubscriptionOptions,
  startSubscriptionCheckout,
  subscriptionCallbackPath,
} from './subscriptions-api';

const STATUS_LABELS: Record<SubscriptionStatus, string> = {
  ACTIVE: 'Active',
  TRIALING: 'Trialing',
  PAST_DUE: 'Past due',
  SUSPENDED: 'Suspended',
  CANCELED: 'Canceled',
};

const MODULE_LABELS: Record<ModuleKey, string> = {
  inventory: 'Inventory',
  sales: 'Sales',
  orders: 'Orders',
  procurement: 'Procurement',
  production: 'Production',
  payments: 'Payments',
  credits: 'Credits',
};

const INTERVAL_LABELS: Record<BillingInterval, string> = {
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
};

const cardClass =
  'rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-lg sm:p-gutter-xl';
const actionClass =
  'inline-flex items-center justify-center gap-gutter-sm rounded-md border border-outline-variant px-gutter-md py-gutter-sm text-label-lg text-primary transition-colors hover:bg-secondary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';

function PlanPrice({ plan }: { plan: SubscriptionPlanDto }) {
  const price = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: plan.currency,
    minimumFractionDigits: 0,
  }).format(Number(plan.priceAmount));

  return (
    <p className="tabular-nums">
      <span className="font-display text-headline-lg">{price}</span>
      <span className="ml-gutter-xs text-body-md text-on-surface-variant">
        / {plan.interval === 'YEARLY' ? 'year' : 'month'}
      </span>
    </p>
  );
}

function IncludedModules({ modules }: { modules: ModuleKey[] }) {
  return (
    <ul className="flex flex-wrap gap-gutter-sm" aria-label="Included modules">
      {modules.map((module) => (
        <li
          key={module}
          className="flex items-center gap-gutter-xs rounded-md bg-surface-container-low px-gutter-sm py-gutter-xs text-label-md"
        >
          <Check aria-hidden="true" size={14} className="text-primary" />
          {MODULE_LABELS[module]}
        </li>
      ))}
    </ul>
  );
}

function CurrentPlan({ current }: { current: TenantSubscriptionDto | null }) {
  const plan = current?.plan;
  const limits = current?.entitlements ?? plan;
  const modules = limits?.enabledModules ?? [];
  const end = current ? new Date(current.currentPeriodEnd) : null;
  const periodEnd =
    end && Number.isFinite(end.valueOf())
      ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(end)
      : null;

  return (
    <section aria-labelledby="current-plan" className={`${cardClass} border-primary/30`}>
      <div className="flex items-center gap-gutter-md">
        <span className="rounded-md bg-secondary-container p-gutter-sm text-on-secondary-container">
          <CreditCard aria-hidden="true" size={22} />
        </span>
        <h2 id="current-plan" className="font-display text-headline-md">
          Current plan
        </h2>
        {current && (
          <span
            className={`ml-auto rounded-full px-gutter-sm py-gutter-xs text-label-md ${
              current.status === 'ACTIVE' || current.status === 'TRIALING'
                ? 'bg-sage-tint text-sage-ink'
                : 'bg-tertiary-container text-on-tertiary-container'
            }`}
          >
            {STATUS_LABELS[current.status] ?? 'Unknown status'}
          </span>
        )}
      </div>
      {current ? (
        <div className="mt-gutter-lg grid gap-gutter-lg lg:grid-cols-2 lg:gap-gutter-xl">
          <div className="space-y-gutter-sm">
            <h3 className="font-display text-headline-lg">{plan?.name ?? 'Subscription'}</h3>
            {plan?.description && (
              <p className="text-body-md text-on-surface-variant">{plan.description}</p>
            )}
            {plan && Number(plan.priceAmount) > 0 && <PlanPrice plan={plan} />}
            {periodEnd && (
              <p className="text-body-md text-on-surface-variant">
                {current.cancelAtPeriodEnd ? 'Access ends' : 'Current period ends'}{' '}
                <time dateTime={end?.toISOString()}>{periodEnd}</time>
              </p>
            )}
          </div>
          {limits && (
            <div className="space-y-gutter-md">
              <dl className="grid grid-cols-3 divide-x divide-outline-variant rounded-md border border-outline-variant bg-surface-container-low">
                {(
                  [
                    ['Branches', limits.maxBranches],
                    ['Departments', limits.maxDepartments],
                    ['Staff seats', limits.maxStaff],
                  ] as const
                ).map(([label, value]) => (
                  <div
                    key={label}
                    className="flex flex-col-reverse gap-gutter-xs p-gutter-sm sm:p-gutter-md"
                  >
                    <dt className="text-label-md text-on-surface-variant">{label}</dt>
                    <dd className="font-display text-headline-md tabular-nums">{value ?? '—'}</dd>
                  </div>
                ))}
              </dl>
              {modules.length > 0 && <IncludedModules modules={modules} />}
            </div>
          )}
        </div>
      ) : (
        <p className="mt-gutter-md text-body-md text-on-surface-variant">
          Your business has no subscription assigned.
        </p>
      )}
    </section>
  );
}

export function SubscriptionsPage() {
  const { actor, api, businessId } = useTenant();
  if (!hasClientPermission(actor, PERMISSION_KEYS.SUBSCRIPTION_READ)) {
    return <PermissionGate permission={PERMISSION_KEYS.SUBSCRIPTION_READ} />;
  }
  return (
    <SubscriptionsContent
      key={businessId}
      api={api}
      tenantId={businessId}
      canManage={hasClientPermission(actor, PERMISSION_KEYS.SUBSCRIPTION_MANAGE)}
    />
  );
}

function SubscriptionsContent({
  api,
  tenantId,
  canManage,
}: {
  api: ApiClient;
  tenantId: string;
  canManage: boolean;
}) {
  const resource = useRecord(
    () => fetchSubscriptionOptions(api, tenantId),
    true,
    'Could not load the subscription plans.'
  );
  const [interval, setInterval] = useState<BillingInterval>('MONTHLY');
  const [selected, setSelected] = useState<SubscriptionPlanDto | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const keys = useRef(createKeyCache());
  const navigate = useNavigate();

  const plans =
    resource.data?.plans.filter(
      (plan) =>
        plan.active && Number(plan.priceAmount) > 0 && plan.id !== resource.data?.current?.planId
    ) ?? [];
  const intervals = (Object.keys(INTERVAL_LABELS) as BillingInterval[]).filter((option) =>
    plans.some((plan) => plan.interval === option)
  );
  const visibleInterval = intervals.includes(interval) ? interval : intervals[0];

  async function checkout() {
    if (!selected || !canManage || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      const body = { planId: selected.id, interval: selected.interval };
      const session = await startSubscriptionCheckout(
        api,
        tenantId,
        body,
        keys.current.keyFor(body)
      );
      if (!session.paymentLink) {
        navigate(`${subscriptionCallbackPath}?${new URLSearchParams({ tx_ref: session.txRef })}`);
        return;
      }
      const destination = new URL(session.paymentLink);
      if (
        destination.protocol !== 'https:' ||
        destination.hostname !== 'checkout.flutterwave.com' ||
        destination.username ||
        destination.password ||
        destination.port
      ) {
        throw new Error('Flutterwave returned an invalid checkout link.');
      }
      window.location.assign(destination.href);
    } catch (err) {
      setError(getSafeClientAdminErrorMessage(err, 'Could not open checkout. Try again.'));
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-gutter-xl text-on-surface">
      <header>
        <h1 className="font-display text-display-lg-mobile lg:text-display-lg">Subscriptions</h1>
        <div
          aria-hidden="true"
          className="my-gutter-sm h-gutter-xs w-section rounded-full bg-copper-accent"
        />
        <p className="text-body-md text-on-surface-variant">
          View what’s included in your plan and compare options for your business.
        </p>
      </header>

      {resource.error ? (
        <ErrorState
          variant={resource.forbidden ? 'unauthorized' : 'server'}
          title="Could not load subscriptions"
          description={resource.error}
          onRetry={resource.reload}
        />
      ) : resource.data ? (
        <>
          <CurrentPlan current={resource.data.current} />

          <section aria-labelledby="available-plans" className="space-y-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <h2 id="available-plans" className="font-display text-headline-lg">
                Other plans
              </h2>
              {intervals.length > 1 && (
                <div
                  role="group"
                  aria-label="Billing period"
                  className="flex gap-gutter-xs rounded-md border border-outline-variant bg-surface-container-low p-gutter-xs"
                >
                  {intervals.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={option === visibleInterval}
                      onClick={() => setInterval(option)}
                      className={`rounded-sm px-gutter-md py-gutter-sm text-label-md focus-visible:outline-2 focus-visible:outline-primary ${
                        option === visibleInterval
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      {INTERVAL_LABELS[option]}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {plans.length === 0 ? (
              <p className={`${cardClass} text-body-md text-on-surface-variant`}>
                There are no other plans available for checkout.
              </p>
            ) : (
              <div className="grid gap-gutter-md md:grid-cols-2 xl:grid-cols-3">
                {plans
                  .filter((plan) => plan.interval === visibleInterval)
                  .map((plan) => (
                    <article key={plan.id} className={`${cardClass} flex flex-col gap-gutter-md`}>
                      <div className="space-y-gutter-sm">
                        <Layers3 aria-hidden="true" size={22} className="text-primary" />
                        <h3 className="font-display text-headline-md">{plan.name}</h3>
                        <PlanPrice plan={plan} />
                        {plan.description && (
                          <p className="text-body-md text-on-surface-variant">{plan.description}</p>
                        )}
                      </div>
                      <ul className="space-y-gutter-sm border-t border-outline-variant pt-gutter-md text-body-md">
                        <li>
                          {plan.maxBranches} {plan.maxBranches === 1 ? 'branch' : 'branches'}
                        </li>
                        {plan.maxDepartments != null && (
                          <li>
                            {plan.maxDepartments}{' '}
                            {plan.maxDepartments === 1 ? 'department' : 'departments'}
                          </li>
                        )}
                        <li>
                          {plan.maxStaff} {plan.maxStaff === 1 ? 'staff seat' : 'staff seats'}
                        </li>
                      </ul>
                      {!!plan.enabledModules?.length && (
                        <IncludedModules modules={plan.enabledModules} />
                      )}
                      {canManage && (
                        <button
                          type="button"
                          aria-label={`Choose ${plan.name}`}
                          className={`${actionClass} mt-auto w-full`}
                          onClick={() => {
                            setSelected(plan);
                            setError('');
                          }}
                        >
                          Choose plan <ArrowUpRight aria-hidden="true" size={16} />
                        </button>
                      )}
                    </article>
                  ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <div role="status" aria-label="Loading subscriptions">
          <SkeletonCard />
        </div>
      )}

      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        size="sm"
        busy={busy}
        title="Review your plan change"
      >
        {selected && (
          <form
            className="space-y-gutter-md"
            onSubmit={(event) => {
              event.preventDefault();
              void checkout();
            }}
          >
            <div className="rounded-md bg-surface-container-low p-gutter-md">
              <h3 className="text-title-lg">{selected.name}</h3>
              <PlanPrice plan={selected} />
            </div>
            <p className="text-body-md text-on-surface-variant">
              You’ll pay for one billing period on Flutterwave. Your plan changes once the payment
              is confirmed.
            </p>
            {error && <AuthNotice tone="error">{error}</AuthNotice>}
            <AuthSubmitButton loading={busy} loadingText="Opening checkout…">
              Continue to checkout
            </AuthSubmitButton>
          </form>
        )}
      </Modal>
    </div>
  );
}
