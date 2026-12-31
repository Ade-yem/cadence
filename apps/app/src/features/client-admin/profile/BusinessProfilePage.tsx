/**
 * @file Business Profile page displaying authenticated tenant identity and subscription summary.
 */

import { PERMISSION_KEYS } from '@repo/shared';
import { Link } from 'react-router';
import React, { useCallback, useState } from 'react';
import { Building2, CreditCard } from 'lucide-react';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
import { SkeletonCard } from '../../../components/loading/Skeleton';
import { ErrorState } from '../../../components/shared/ErrorState';
import { Button } from '../../../components/shared/Button';
import { ApiError } from '@repo/ui/api/http';
import { FormMessage, TextField } from '../components/FormControls';
import { useRecord } from '../components/useRecord';
import {
  fetchTenantProfile,
  updateTenantProfile,
  getSafeClientAdminErrorMessage,
  type TenantProfileDto,
  type UpdateTenantProfileDto,
} from '../services/client-admin-api';

const FIELDS = [
  'contactEmail',
  'contactPhone',
  'address',
  'businessType',
  'registrationNumber',
] as const;
type Field = (typeof FIELDS)[number];
type Draft = Record<Field, string>;

const MAX_LOGO_BYTES = 1_048_576;
const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

const toDraft = (profile: TenantProfileDto): Draft =>
  Object.fromEntries(FIELDS.map((f) => [f, profile[f] ?? ''])) as Draft;

function validate(draft: Draft): string | null {
  if (draft.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.contactEmail.trim()))
    return 'Enter a valid email address.';
  if (draft.contactPhone.trim() && !/^\+?[0-9 ()-]{7,20}$/.test(draft.contactPhone.trim()))
    return 'Enter a valid phone number.';
  return null;
}

function changes(draft: Draft, profile: TenantProfileDto): UpdateTenantProfileDto {
  const patch: Record<string, string | null> = {};
  for (const field of FIELDS) {
    const next = draft[field].trim();
    if (next !== (profile[field] ?? '')) patch[field] = next || null;
  }
  return patch;
}

function ProfileForm({
  profile,
  canEdit,
  onSaved,
}: {
  profile: TenantProfileDto;
  canEdit: boolean;
  onSaved: (profile: TenantProfileDto) => void;
}): React.ReactElement {
  const { api, businessId } = useTenant();
  const [draft, setDraft] = useState(() => toDraft(profile));
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(profile.logoUrl);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Reset during render, not in an effect, so early typing is never overwritten.
  const [base, setBase] = useState(profile);
  if (base !== profile) {
    setBase(profile);
    setDraft(toDraft(profile));
    setLogoUrl(profile.logoUrl);
  }

  const handleLogoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      setLogoError('Only PNG, JPEG or WebP images are accepted.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError('Logo file must be 1 MB or smaller.');
      return;
    }
    setLogoBusy(true);
    setLogoError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/v1/tenants/current/logo', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'x-tenant-id': businessId },
        body: formData,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(data.message || 'Could not upload logo.');
      }
      const result = (await res.json()) as { logoUrl: string };
      setLogoUrl(result.logoUrl);
      onSaved({ ...profile, logoUrl: result.logoUrl });
      setMessage({ type: 'success', text: 'Logo updated.' });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Could not upload logo.');
    } finally {
      setLogoBusy(false);
    }
  };

  const handleLogoRemove = async () => {
    setLogoBusy(true);
    setLogoError(null);
    try {
      const res = await fetch('/api/v1/tenants/current/logo', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'x-tenant-id': businessId },
      });
      if (!res.ok) throw new Error('Could not remove logo.');
      setLogoUrl(null);
      onSaved({ ...profile, logoUrl: null });
      setMessage({ type: 'success', text: 'Logo removed.' });
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Could not remove logo.');
    } finally {
      setLogoBusy(false);
    }
  };

  const field = (name: Field) => ({
    value: draft[name],
    readOnly: !canEdit,
    onChange: (value: string) => setDraft((d) => ({ ...d, [name]: value })),
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validate(draft);
    if (problem) return setMessage({ type: 'error', text: problem });
    const patch = changes(draft, profile);
    if (Object.keys(patch).length === 0)
      return setMessage({ type: 'success', text: 'There are no changes to save.' });
    setBusy(true);
    setMessage(null);
    try {
      onSaved(await updateTenantProfile(api, businessId, patch));
      setMessage({ type: 'success', text: 'Business profile saved.' });
    } catch (err) {
      setMessage({
        type: 'error',
        text:
          err instanceof ApiError && err.code === 'CONFLICT'
            ? 'A business with this name already exists. Choose another name.'
            : getSafeClientAdminErrorMessage(err, 'Could not save the profile.'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label="Business name" value={profile.name} readOnly onChange={() => undefined} />
      <TextField label="Contact email" type="email" {...field('contactEmail')} />
      <TextField label="Contact phone" type="tel" {...field('contactPhone')} />
      <TextField label="Address" {...field('address')} />
      <TextField label="Business type" {...field('businessType')} />
      <TextField label="Registration number" {...field('registrationNumber')} />
      <div className="space-y-2">
        <label htmlFor="business-logo-upload" className="block text-xs font-semibold">
          Upload logo
        </label>
        <div className="flex flex-wrap items-center gap-3">
          {logoUrl && (
            <img src={logoUrl} alt="Business logo" className="h-10 w-10 rounded object-contain border" />
          )}
          <input
            id="business-logo-upload"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={!canEdit || logoBusy}
            onChange={(e) => void handleLogoUpload(e)}
            className="text-xs"
          />
          {canEdit && logoUrl && (
            <Button variant="secondary" size="sm" type="button" onClick={() => void handleLogoRemove()} loading={logoBusy}>
              Remove logo
            </Button>
          )}
        </div>
        <p className="text-xs text-oven-black/60">PNG, JPEG or WebP, at most 1 MB.</p>
        {logoError && (
          <p role="alert" className="text-xs text-danger">
            {logoError}
          </p>
        )}
      </div>
      <div className="text-xs">
        <span className="font-semibold text-oven-black/60">Currency: </span>
        <span className="font-bold">{profile.defaultCurrency}</span>
      </div>
      <FormMessage message={message} />
      {canEdit && (
        <Button variant="primary" size="sm" type="submit" loading={busy}>
          Save profile
        </Button>
      )}
    </form>
  );
}

const STATUS_LABELS = {
  active: 'Active',
  trialing: 'Trial',
  past_due: 'Payment overdue',
  suspended: 'Suspended',
  canceled: 'Cancelled',
  unknown: 'Status unknown',
} as const;

/**
 * @description Renders authenticated tenant context and subscription summary without fabricated profile fields.
 * @returns {React.ReactElement} Business Profile page.
 */
export function BusinessProfilePage(): React.ReactElement {
  const {
    business,
    subscription,
    actor,
    resourceStates,
    refreshSubscription,
    api,
    businessId,
    setBusinessIdentity,
  } = useTenant();

  const canViewProfile = hasClientPermission(actor, CLIENT_PERMISSIONS.PROFILE_VIEW);
  const canEdit = hasClientPermission(actor, CLIENT_PERMISSIONS.PROFILE_EDIT);
  const load = useCallback(() => fetchTenantProfile(api, businessId), [api, businessId]);
  const profile = useRecord(load, canViewProfile, 'Could not load the business profile.');
  const onSaved = (next: TenantProfileDto) => {
    profile.set(next);
    setBusinessIdentity(next.name, next.logoUrl);
  };

  if (!hasClientPermission(actor, CLIENT_PERMISSIONS.PROFILE_VIEW)) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.PROFILE_VIEW} />;
  }

  const subState = resourceStates.subscription;

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Business Profile"
        description="Authenticated tenant identity and subscription limits."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[#E5E0D0]">
            <div className="p-2.5 rounded-xl bg-verdigris/10 text-verdigris">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-oven-black">Tenant Session Context</h2>
              <p className="text-xs text-oven-black/60">Resolved from authenticated session</p>
            </div>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-xs font-semibold text-oven-black/60">Tenant ID</dt>
              <dd className="font-mono text-xs text-oven-black">{business.id}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-xs font-semibold text-oven-black/60">Signed-in User</dt>
              <dd className="text-xs font-semibold text-oven-black">{actor?.fullName || '—'}</dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-xs font-semibold text-oven-black/60">Role</dt>
              <dd className="text-xs font-semibold text-verdigris">{actor?.designation || '—'}</dd>
            </div>
          </dl>

          {profile.error ? (
            <ErrorState
              variant="server"
              title="Failed to Load Profile"
              description={profile.error}
              onRetry={profile.reload}
            />
          ) : profile.data ? (
            <ProfileForm profile={profile.data} canEdit={canEdit} onSaved={onSaved} />
          ) : (
            <SkeletonCard />
          )}
        </div>

        <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-[#E5E0D0]">
            <div className="p-2.5 rounded-xl bg-copper/10 text-copper">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-oven-black">Subscription Plan</h2>
              <p className="text-xs text-oven-black/60">Current tenant plan and capacity limits</p>
            </div>
            {hasClientPermission(actor, PERMISSION_KEYS.SUBSCRIPTION_READ) && (
              <Link
                to="/business/subscriptions"
                className="ml-auto text-label-md text-primary underline underline-offset-4"
              >
                View plans
              </Link>
            )}
          </div>

          {subState.status === 'loading' ? (
            <SkeletonCard />
          ) : subState.status === 'error' ? (
            <ErrorState
              variant="server"
              title="Failed to Load Subscription"
              description={subState.error || 'Could not retrieve subscription details.'}
              onRetry={refreshSubscription}
            />
          ) : !subscription ? (
            <p className="text-xs text-oven-black/70">
              No active subscription record returned for this tenant.
            </p>
          ) : (
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <dt className="text-xs font-semibold text-oven-black/60">Plan</dt>
                <dd className="text-xs font-bold text-oven-black">{subscription.planName}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs font-semibold text-oven-black/60">Tier</dt>
                <dd className="text-xs font-bold text-verdigris">{subscription.tier}</dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-xs font-semibold text-oven-black/60">Status</dt>
                <dd className="text-xs font-semibold text-oven-black">
                  {STATUS_LABELS[subscription.status]}
                </dd>
              </div>
              {subscription.maxBranches === null || subscription.maxStaff === null ? (
                <p className="text-xs text-oven-black/70">Plan details unavailable.</p>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <dt className="text-xs font-semibold text-oven-black/60">Max Branches</dt>
                    <dd className="text-xs font-semibold text-oven-black">
                      {subscription.maxBranches}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-xs font-semibold text-oven-black/60">Max Staff</dt>
                    <dd className="text-xs font-semibold text-oven-black">
                      {subscription.maxStaff}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
