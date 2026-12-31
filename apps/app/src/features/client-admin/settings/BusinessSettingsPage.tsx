/**
 * @file Business Settings: operational thresholds, customer credit and alert channels.
 */

import React, { useCallback, useState } from 'react';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { CheckField, FormMessage, TextField } from '../components/FormControls';
import { useRecord } from '../components/useRecord';
import { ErrorState } from '../../../components/shared/ErrorState';
import { Button } from '../../../components/shared/Button';
import { SkeletonCard } from '../../../components/loading/Skeleton';
import { ApiError } from '@repo/ui/api/http';
import {
  fetchTenantSettings,
  updateTenantSettings,
  getSafeClientAdminErrorMessage,
  type TenantSettingsDto,
} from '../services/client-admin-api';

const AMOUNTS = [
  ['stockVarianceAbsoluteQty', 'Stock variance quantity'],
  ['cashVarianceAmount', 'Cash variance amount'],
  ['transferDisputeQty', 'Transfer dispute quantity'],
  ['expenseApprovalAmount', 'Expense approval threshold'],
] as const;
const CREDIT = [
  ['defaultCustomerCreditCeiling', 'Default customer credit limit (ceiling)'],
  ['maxCustomerCreditCeiling', 'Maximum customer credit limit (ceiling)'],
] as const;
const CHANNELS = [
  ['IN_APP', 'In app'],
  ['WEB_PUSH', 'Web push'],
  ['SMS', 'SMS'],
  ['WHATSAPP', 'WhatsApp'],
] as const;
const DECIMAL = /^\d{1,15}(\.\d{1,4})?$/;

function validate(draft: TenantSettingsDto): string | null {
  const percent = draft.thresholds.stockVariancePercent;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(percent) || Number(percent) > 100)
    return 'Stock variance (%) must be between 0 and 100 with at most 2 decimal places.';
  const amounts: [string, string][] = [
    ...AMOUNTS.map(([key, label]): [string, string] => [label, draft.thresholds[key]]),
    ...CREDIT.map(([key, label]): [string, string] => [label, draft.credit[key]]),
  ];
  const bad = amounts.find(([, value]) => !DECIMAL.test(value));
  if (bad) return `${bad[0]} must be a number of 0 or more with at most 4 decimal places.`;
  if (
    scaled(draft.credit.defaultCustomerCreditCeiling) >
    scaled(draft.credit.maxCustomerCreditCeiling)
  )
    return 'The default customer credit limit cannot exceed the maximum.';
  return null;
}

/** Compares decimal strings exactly, without floating point. */
function scaled(value: string): bigint {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole) * 10_000n + BigInt(fraction.padEnd(4, '0'));
}

function SettingsForm({
  settings,
  canEdit,
  onSaved,
  onStale,
}: {
  settings: TenantSettingsDto;
  canEdit: boolean;
  onSaved: (settings: TenantSettingsDto) => void;
  onStale: () => Promise<unknown>;
}): React.ReactElement {
  const { api, businessId } = useTenant();
  const [draft, setDraft] = useState(settings);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reset during render, not in an effect, so early typing is never overwritten.
  const [base, setBase] = useState(settings);
  if (base !== settings) {
    setBase(settings);
    setDraft(settings);
  }

  const threshold = (key: keyof TenantSettingsDto['thresholds'], value: string | boolean) =>
    setDraft((d) => ({ ...d, thresholds: { ...d.thresholds, [key]: value } }));
  const credit = (key: keyof TenantSettingsDto['credit'], value: string | boolean) =>
    setDraft((d) => ({ ...d, credit: { ...d.credit, [key]: value } }));
  const shiftTime = (slot: 'morning' | 'evening', edge: 'from' | 'to', value: string) =>
    setDraft((d) => ({
      ...d,
      shiftTimes: {
        morning: d.shiftTimes?.morning ?? { from: '06:00', to: '14:00' },
        evening: d.shiftTimes?.evening ?? { from: '14:00', to: '22:00' },
        [slot]: {
          ...(d.shiftTimes?.[slot] ??
            (slot === 'morning' ? { from: '06:00', to: '14:00' } : { from: '14:00', to: '22:00' })),
          [edge]: value,
        },
      },
    }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validate(draft);
    if (problem) return setMessage({ type: 'error', text: problem });
    setBusy(true);
    setMessage(null);
    try {
      onSaved(
        await updateTenantSettings(api, businessId, {
          expectedVersion: settings.settingsVersion,
          thresholds: draft.thresholds,
          credit: { ...draft.credit, blockSalesOverCeiling: true },
          notifications: draft.notifications,
          shiftTimes: draft.shiftTimes,
        })
      );
      setMessage({ type: 'success', text: 'Settings saved.' });
    } catch (err) {
      const stale = err instanceof ApiError && err.code === 'STALE_SETTINGS';
      if (stale) await onStale();
      setMessage({
        type: 'error',
        text: stale
          ? 'These settings were changed by someone else. The latest values are shown; apply your change again.'
          : getSafeClientAdminErrorMessage(err, 'Could not save the settings.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const above = settings.meta?.customersAboveCeiling ?? 0;

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {above > 0 && (
        <p className="px-4 py-3 rounded-2xl text-xs font-semibold border border-copper/30 bg-copper/10">
          {above} customers are above their credit limit.
        </p>
      )}

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="text-sm font-bold mb-2">Variance and approvals</legend>
        <TextField
          label="Stock variance (%)"
          inputMode="decimal"
          readOnly={!canEdit}
          value={draft.thresholds.stockVariancePercent}
          onChange={(v) => threshold('stockVariancePercent', v)}
        />
        {AMOUNTS.map(([key, label]) => (
          <TextField
            key={key}
            label={label}
            inputMode="decimal"
            readOnly={!canEdit}
            value={draft.thresholds[key]}
            onChange={(v) => threshold(key, v)}
          />
        ))}
        <CheckField
          label="Low stock alerts"
          disabled={!canEdit}
          checked={draft.thresholds.lowStockAlertsEnabled}
          onChange={(v) => threshold('lowStockAlertsEnabled', v)}
        />
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="text-sm font-bold mb-2">Customer credit</legend>
        {CREDIT.map(([key, label]) => (
          <TextField
            key={key}
            label={label}
            inputMode="decimal"
            readOnly={!canEdit}
            value={draft.credit[key]}
            onChange={(v) => credit(key, v)}
          />
        ))}
        <p className="text-xs text-oven-black/60 sm:col-span-2">
          Sales over a customer&apos;s credit limit are always stopped.
        </p>
      </fieldset>

      <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <legend className="text-sm font-bold mb-2">Shift times</legend>
        <TextField
          label="Morning shift starts"
          type="time"
          readOnly={!canEdit}
          value={draft.shiftTimes?.morning.from ?? '06:00'}
          onChange={(v) => shiftTime('morning', 'from', v)}
        />
        <TextField
          label="Morning shift ends"
          type="time"
          readOnly={!canEdit}
          value={draft.shiftTimes?.morning.to ?? '14:00'}
          onChange={(v) => shiftTime('morning', 'to', v)}
        />
        <TextField
          label="Evening shift starts"
          type="time"
          readOnly={!canEdit}
          value={draft.shiftTimes?.evening.from ?? '14:00'}
          onChange={(v) => shiftTime('evening', 'from', v)}
        />
        <TextField
          label="Evening shift ends"
          type="time"
          readOnly={!canEdit}
          value={draft.shiftTimes?.evening.to ?? '22:00'}
          onChange={(v) => shiftTime('evening', 'to', v)}
        />
      </fieldset>

      <fieldset className="flex flex-wrap gap-4">
        <legend className="text-sm font-bold mb-2">Alert channels</legend>
        {CHANNELS.map(([key, label]) => (
          <CheckField
            key={key}
            label={label}
            disabled={!canEdit}
            checked={draft.notifications.alertChannels.includes(key)}
            onChange={(on) =>
              setDraft((d) => ({
                ...d,
                notifications: {
                  alertChannels: on
                    ? [...d.notifications.alertChannels, key]
                    : d.notifications.alertChannels.filter((c) => c !== key),
                },
              }))
            }
          />
        ))}
      </fieldset>

      <FormMessage message={message} />
      {canEdit && (
        <Button variant="primary" size="sm" type="submit" loading={busy}>
          Save settings
        </Button>
      )}
    </form>
  );
}

/** @description Operational and credit settings, editable with `settings:manage`. */
export function BusinessSettingsPage(): React.ReactElement {
  const { actor, api, businessId } = useTenant();
  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.SETTINGS_VIEW);
  const canEdit = hasClientPermission(actor, CLIENT_PERMISSIONS.SETTINGS_MANAGE);
  const load = useCallback(() => fetchTenantSettings(api, businessId), [api, businessId]);
  const settings = useRecord(load, canView, 'Could not load the settings.');

  if (!canView) return <PermissionGate permission={CLIENT_PERMISSIONS.SETTINGS_VIEW} />;

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Business Settings"
        description="Variance tolerances, expense approval, customer credit and alerts."
      />
      <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6">
        {settings.error ? (
          <ErrorState
            variant="server"
            title="Failed to Load Settings"
            description={settings.error}
            onRetry={settings.reload}
          />
        ) : settings.data ? (
          <SettingsForm
            settings={settings.data}
            canEdit={canEdit}
            onSaved={settings.set}
            onStale={settings.reload}
          />
        ) : (
          <SkeletonCard />
        )}
      </div>
    </div>
  );
}
