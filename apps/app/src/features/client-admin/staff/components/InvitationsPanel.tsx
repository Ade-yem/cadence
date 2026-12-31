/**
 * @file Pending and expired staff invitations, with resend and revoke.
 */

import React, { useCallback, useRef, useState } from 'react';
import { useTenant } from '../../context/tenant-context';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useRecord } from '../../components/useRecord';
import { createKeyCache } from '../../../api/idempotency';
import {
  fetchInvitations,
  resendInvitation,
  revokeInvitation,
  getSafeClientAdminErrorMessage,
  type PendingInvitation,
} from '../../services/client-admin-api';

export function InvitationsPanel({ canManage }: { canManage: boolean }): React.ReactElement {
  const { api, businessId, revisions, refreshSubscription } = useTenant();
  const load = useCallback(() => fetchInvitations(api, businessId), [api, businessId]);
  // A new invitation bumps the staff revision, which reloads this list.
  const invitations = useRecord(load, true, 'Could not load invitations.', revisions.staff);
  const [message, setMessage] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<PendingInvitation | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const keys = useRef(new Map<string, ReturnType<typeof createKeyCache>>());

  const resend = async (invitation: PendingInvitation) => {
    let cache = keys.current.get(invitation.id);
    if (!cache) keys.current.set(invitation.id, (cache = createKeyCache()));
    setBusyId(invitation.id);
    setMessage(null);
    try {
      // The same key until the server reports a new resend, so a retry is not a second email.
      const { delivered } = await resendInvitation(
        api,
        businessId,
        invitation.id,
        cache.keyFor([invitation.id, invitation.resendCount])
      );
      cache.reset();
      setMessage(
        delivered
          ? `Invitation sent again to ${invitation.email}.`
          : `The invitation was renewed, but the email could not be sent to ${invitation.email}.`
      );
      await invitations.reload();
    } catch (err) {
      setMessage(getSafeClientAdminErrorMessage(err, 'Could not resend the invitation.'));
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (invitation: PendingInvitation) => {
    setRevoking(null);
    setMessage(null);
    try {
      await revokeInvitation(api, businessId, invitation.id);
      setMessage(`Invitation to ${invitation.email} revoked.`);
      await Promise.all([invitations.reload(), refreshSubscription()]);
    } catch (err) {
      setMessage(getSafeClientAdminErrorMessage(err, 'Could not revoke the invitation.'));
    }
  };

  return (
    <section
      aria-labelledby="invitations-title"
      className="bg-white rounded-2xl border border-rule shadow-2xs p-5 space-y-3"
    >
      <h2 id="invitations-title" className="text-sm font-bold">
        Pending invitations
      </h2>
      {message && (
        <p role="status" className="text-xs font-semibold">
          {message}
        </p>
      )}
      {invitations.error ? (
        <p className="text-xs">
          {invitations.error}{' '}
          <button type="button" onClick={() => void invitations.reload()} className="underline">
            Retry
          </button>
        </p>
      ) : invitations.data === null ? (
        <p className="text-xs text-oven-black/60">Loading…</p>
      ) : invitations.data.length === 0 ? (
        <p className="text-xs text-oven-black/60">No invitations are waiting to be accepted.</p>
      ) : (
        <ul className="divide-y divide-[#E5E0D0]">
          {invitations.data.map((invitation) => (
            <li
              key={invitation.id}
              className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <span>
                <strong>{invitation.displayName}</strong> <span>{invitation.email}</span>
                {invitation.username && (
                  <span className="ml-1 text-oven-black/60">@{invitation.username}</span>
                )}
              </span>
              <span className="flex items-center gap-3">
                <span
                  className={
                    invitation.status === 'EXPIRED' ? 'text-[#8C1D18]' : 'text-oven-black/60'
                  }
                >
                  {invitation.status === 'EXPIRED' ? 'Expired' : 'Waiting'}
                </span>
                {canManage && (
                  <>
                    <button
                      type="button"
                      aria-label={`Resend invitation to ${invitation.displayName}`}
                      disabled={busyId === invitation.id}
                      onClick={() => void resend(invitation)}
                      className="font-semibold text-verdigris hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Resend
                    </button>
                    <button
                      type="button"
                      aria-label={`Revoke invitation to ${invitation.displayName}`}
                      onClick={() => setRevoking(invitation)}
                      className="font-semibold text-[#8C1D18] hover:underline cursor-pointer"
                    >
                      Revoke
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        isOpen={Boolean(revoking)}
        title="Revoke Invitation"
        message={`${revoking?.email ?? ''} will no longer be able to use this invitation link.`}
        confirmLabel="Revoke"
        variant="danger"
        onConfirm={() => revoking && void revoke(revoking)}
        onCancel={() => setRevoking(null)}
      />
    </section>
  );
}
