/**
 * @file Your profile page for the signed-in user: read-only identity, username change,
 * and password change (10+ characters, revokes other devices). Covers ADM-11.1 to ADM-11.4.
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { Button, Facts, PageHeader, Panel, TextField } from '@repo/ui/kit';
import { useTenant } from '../context/tenant-context';
import { formatRoleLabel } from '../business-identity';

const USERNAME_RE = /^[a-z0-9_.]{3,30}$/;

async function postAuth(path: string, body: Record<string, unknown>): Promise<void> {
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let message = 'Could not save this change.';
    try {
      const data = (await res.json()) as { message?: string };
      if (data?.message) message = data.message;
    } catch {
      // Keep default message.
    }
    throw new Error(message);
  }
}

export function YourProfilePage(): React.ReactElement {
  const { actor, business } = useTenant();
  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameBusy, setUsernameBusy] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [currentPwError, setCurrentPwError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);

  const saveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = username.trim().toLowerCase();
    if (!USERNAME_RE.test(cleaned)) {
      setUsernameError('Use 3 to 30 letters, digits, dots or underscores.');
      return;
    }
    setUsernameError(null);
    setUsernameBusy(true);
    try {
      await postAuth('/api/auth/update-user', { username: cleaned });
      toast.success('Username updated.');
    } catch (err) {
      setUsernameError(err instanceof Error ? err.message : 'Could not update username.');
    } finally {
      setUsernameBusy(false);
    }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPwError(null);
    setPasswordError(null);
    if (!currentPassword) {
      setCurrentPwError('Enter your current password.');
      return;
    }
    if (newPassword.length < 10) {
      setPasswordError('Password must be at least 10 characters.');
      return;
    }
    setPasswordBusy(true);
    try {
      await postAuth('/api/auth/change-password', {
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      setCurrentPassword('');
      setNewPassword('');
      toast.success('Password changed. Other devices have been signed out.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Could not change password.');
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Your profile" />

      <Panel title="Account" padded>
        <Facts
          items={[
            { label: 'Name', value: actor?.fullName || '—' },
            { label: 'Email', value: actor?.email || '—' },
            { label: 'Role', value: formatRoleLabel(actor?.designation ?? '') || '—' },
            { label: 'Business', value: business.name || '—' },
          ]}
        />
        <p className="cd-hint">Your name and email cannot be changed here.</p>
      </Panel>

      <Panel title="Username" padded>
        <form onSubmit={saveUsername} noValidate className="space-y-4 max-w-md">
          <TextField
            label="Username"
            value={username}
            onChange={(value) => {
              setUsername(value);
              if (usernameError) setUsernameError(null);
            }}
            placeholder="e.g. ada.okonkwo"
            error={usernameError ?? undefined}
          />
          <Button type="submit" tone="primary" busy={usernameBusy}>
            Save username
          </Button>
        </form>
      </Panel>

      <Panel title="Password" padded>
        <form onSubmit={savePassword} noValidate className="space-y-4 max-w-md">
          <TextField
            label="Current password"
            type="password"
            value={currentPassword}
            onChange={(value) => {
              setCurrentPassword(value);
              if (currentPwError) setCurrentPwError(null);
            }}
            error={currentPwError ?? undefined}
          />
          <TextField
            label="New password"
            type="password"
            value={newPassword}
            onChange={(value) => {
              setNewPassword(value);
              if (passwordError) setPasswordError(null);
            }}
            hint="At least 10 characters. Changing your password signs out your other devices."
            error={passwordError ?? undefined}
          />
          <Button type="submit" tone="primary" busy={passwordBusy}>
            Change password
          </Button>
        </form>
      </Panel>
    </div>
  );
}
