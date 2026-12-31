/**
 * @file Dedicated Invite staff page (`/business/staff/new`) built on `@repo/ui/kit`.
 * Covers ADM-08.2 and ADM-08.3.
 */
import React, { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
  Button,
  PageHeader,
  Panel,
  SelectField,
  TextField,
} from '@repo/ui/kit';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { createStaff } from '../services/client-admin-api';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function InviteStaffPage(): React.ReactElement {
  const navigate = useNavigate();
  const { actor, api, businessId, branches, departments, roles } = useTenant();
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.STAFF_MANAGE);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState(() => roles[0]?.code ?? 'RECEPTIONIST');
  const [branchId, setBranchId] = useState(() => branches[0]?.id ?? '');
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!canManage) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.STAFF_MANAGE} />;
  }

  const branchDepts = departments.filter((d) => !branchId || d.branchId === branchId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (displayName.trim().length < 2) nextErrors.displayName = 'Enter their full name.';
    if (!EMAIL_RE.test(email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!roleKey) nextErrors.roleKey = 'Choose a role.';
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await createStaff(
        api,
        businessId,
        {
          displayName: displayName.trim(),
          email: email.trim().toLowerCase(),
          roleKey,
          branchIds: branchId ? [branchId] : [],
          departmentIds,
        },
        crypto.randomUUID()
      );
      toast.success(`Invitation sent to ${email.trim().toLowerCase()}.`);
      navigate('/business/staff');
    } catch (err) {
      setErrors({
        email: err instanceof Error ? err.message : 'Could not send invitation.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invite staff"
        description="Send a sign-in link so a new team member can set their password and join."
      />
      <Panel title="Person and access" padded>
        <form onSubmit={submit} noValidate className="space-y-4 max-w-lg">
          <TextField
            label="Full name"
            value={displayName}
            onChange={(v) => {
              setDisplayName(v);
              setErrors((e) => ({ ...e, displayName: '' }));
            }}
            error={errors.displayName || undefined}
          />
          <TextField
            label="Email address"
            type="email"
            value={email}
            onChange={(v) => {
              setEmail(v);
              setErrors((e) => ({ ...e, email: '' }));
            }}
            error={errors.email || undefined}
          />
          <SelectField
            label="Role"
            value={roleKey}
            onChange={(v) => {
              setRoleKey(v);
              setErrors((e) => ({ ...e, roleKey: '' }));
            }}
            options={roles.map((r) => ({ value: r.code, label: r.name }))}
            error={errors.roleKey || undefined}
          />
          <SelectField
            label="Branch"
            value={branchId}
            onChange={(v) => {
              setBranchId(v);
              setDepartmentIds([]);
            }}
            options={branches.map((b) => ({ value: b.id, label: b.name }))}
          />
          {branchDepts.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Departments</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {branchDepts.map((dept) => {
                  const checked = departmentIds.includes(dept.id);
                  return (
                    <label key={dept.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setDepartmentIds((prev) =>
                            e.target.checked
                              ? [...prev, dept.id]
                              : prev.filter((id) => id !== dept.id)
                          )
                        }
                      />
                      <span>{dept.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          <div className="flex flex-wrap gap-3 pt-2">
            <Button type="submit" tone="primary" busy={busy}>
              Send invitation
            </Button>
            <Button onClick={() => navigate('/business/staff')}>Cancel</Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
