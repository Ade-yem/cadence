import type {
  CheckoutSessionDto,
  CheckoutStatusDto,
  CreateCheckoutDto,
  SubscriptionPlanDto,
  TenantSubscriptionDto,
} from '@repo/shared';
import type { ApiClient } from '@repo/ui/api/http';

export const subscriptionsPath = '/business/subscriptions';
export const subscriptionCallbackPath = `${subscriptionsPath}/callback`;

export async function fetchSubscriptionOptions(api: ApiClient, tenantId: string) {
  const scope = { tenantId };
  const [current, plans] = await Promise.all([
    api.request('/api/v1/subscriptions/current', {
      scope,
    }) as Promise<TenantSubscriptionDto | null>,
    api.request('/api/v1/subscriptions/plans', { scope }) as Promise<SubscriptionPlanDto[]>,
  ]);
  return { current, plans };
}

export async function startSubscriptionCheckout(
  api: ApiClient,
  tenantId: string,
  body: CreateCheckoutDto,
  idempotencyKey: string
) {
  return (await api.request('/api/v1/subscriptions/checkout', {
    method: 'POST',
    body,
    scope: { tenantId },
    idempotencyKey,
  })) as CheckoutSessionDto;
}

export async function fetchCheckoutStatus(
  api: ApiClient,
  tenantId: string,
  txRef: string,
  signal: AbortSignal
) {
  const query = new URLSearchParams({ tx_ref: txRef });
  return (await api.request(`/api/v1/subscriptions/checkout/status?${query}`, {
    scope: { tenantId },
    signal,
  })) as CheckoutStatusDto;
}
