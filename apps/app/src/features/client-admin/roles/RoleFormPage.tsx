/**
 * @file Dedicated Create / Edit role page (`/business/roles/new`, `/business/roles/:roleId/edit`)
 * using `LevelChoice` (`No access`, `See`, `See and do`). Covers ADM-09.2..09.5.
 */
import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  Button,
  LevelChoice,
  PageHeader,
  Panel,
  SelectField,
  TextField,
  type AccessLevel,
} from '@repo/ui/kit';
import { BASE_ROLE_KEYS, type BaseRoleKey } from '@repo/shared';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { createRole, updateRole } from '../services/client-admin-api';

const AREAS: ReadonlyArray<{
  key: string;
  label: string;
  read: string[];
  act: string[];
}> = [
  { key: 'orders', label: 'Orders', read: ['orders:read'], act: ['orders:create', 'orders:cancel'] },
  {
    key: 'inventory',
    label: 'Stock',
    read: ['inventory:read', 'inventory:raw:read'],
    act: ['inventory:count', 'inventory:adjust'],
  },
  {
    key: 'procurement',
    label: 'Purchasing',
    read: ['procurement:read'],
    act: ['procurement:create'],
  },
  {
    key: 'production',
    label: 'Production',
    read: ['production:read'],
    act: ['production:create'],
  },
  {
    key: 'expenses',
    label: 'Expenses',
    read: ['expenses:read'],
    act: ['expenses:create'],
  },
  {
    key: 'shifts',
    label: 'Shifts',
    read: ['shifts:read'],
    act: ['shifts:open', 'shifts:seal'],
  },
  {
    key: 'staff',
    label: 'Staff',
    read: ['staff:read'],
    act: ['staff:manage'],
  },
];

function levelFromPermissions(perms: readonly string[], area: (typeof AREAS)[number]): AccessLevel {
  if (area.act.some((p) => perms.includes(p))) return 'act';
  if (area.read.some((p) => perms.includes(p))) return 'see';
  return 'none';
}

export function RoleFormPage(): React.ReactElement {
  const { roleId } = useParams<{ roleId?: string }>();
  const navigate = useNavigate();
  const { actor, api, businessId, roles } = useTenant();
  const canManage = hasClientPermission(actor, CLIENT_PERMISSIONS.ROLES_MANAGE);

  const existing = useMemo(() => roles.find((r) => r.id === roleId) ?? null, [roleId, roles]);

  const [name, setName] = useState(() => existing?.name ?? '');
  const [description, setDescription] = useState(() => existing?.description ?? '');
  const [baseRoleKey, setBaseRoleKey] = useState<BaseRoleKey>(
    () => (existing?.baseRoleKey as BaseRoleKey) ?? BASE_ROLE_KEYS.MANAGER
  );
  const [levels, setLevels] = useState<Record<string, AccessLevel>>(() => {
    const initial: Record<string, AccessLevel> = {};
    for (const area of AREAS) {
      initial[area.key] = existing
        ? levelFromPermissions(existing.permissions, area)
        : 'none';
    }
    return initial;
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!canManage) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.ROLES_MANAGE} />;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Role name needs at least 2 characters.');
      return;
    }
    setError(null);
    const permissions = new Set<string>(['departments:read']);
    for (const area of AREAS) {
      const level = levels[area.key] ?? 'none';
      if (level === 'see' || level === 'act') {
        for (const p of area.read) permissions.add(p);
      }
      if (level === 'act') {
        for (const p of area.act) permissions.add(p);
      }
    }

    setBusy(true);
    try {
      if (existing) {
        await updateRole(api, businessId, existing.id, {
          name: name.trim(),
          description: description.trim() || undefined,
          permissions: [...permissions],
        });
        toast.success(`Role "${name.trim()}" updated.`);
      } else {
        const code = name
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '_')
          .replace(/^_|_$/g, '');
        await createRole(api, businessId, {
          code,
          name: name.trim(),
          baseRoleKey,
          description: description.trim() || undefined,
          permissions: [...permissions],
        });
        toast.success(`Role "${name.trim()}" created.`);
      }
      navigate('/business/roles');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save role.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={existing ? `Edit ${existing.name}` : 'Create a role'}
        description="Choose what holders of this role can see or do. Limits on each role kind are enforced by the server."
      />
      <Panel title="Role details" padded>
        <form onSubmit={submit} noValidate className="space-y-5 max-w-2xl">
          <TextField
            label="Role name"
            value={name}
            onChange={(v) => {
              setName(v);
              if (error) setError(null);
            }}
            error={error ?? undefined}
          />
          <TextField
            label="Description"
            value={description}
            onChange={setDescription}
            optional
          />
          {!existing && (
            <SelectField
              label="Role kind"
              value={baseRoleKey}
              onChange={(v) => setBaseRoleKey(v as BaseRoleKey)}
              options={[
                { value: 'MANAGER', label: 'Manager' },
                { value: 'RECEPTIONIST', label: 'Reception' },
                { value: 'PRODUCTION_SUPERVISOR', label: 'Production' },
                { value: 'DISPATCH_OFFICER', label: 'Dispatch' },
              ]}
            />
          )}

          <div className="space-y-1 pt-2">
            <h3 className="text-sm font-semibold">Access levels</h3>
            {AREAS.map((area) => (
              <LevelChoice
                key={area.key}
                label={area.label}
                value={levels[area.key] ?? 'none'}
                onChange={(next) =>
                  setLevels((prev) => ({ ...prev, [area.key]: next }))
                }
              />
            ))}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Button type="submit" tone="primary" busy={busy}>
              {existing ? 'Save role' : 'Create role'}
            </Button>
            <Button onClick={() => navigate('/business/roles')}>Cancel</Button>
          </div>
        </form>
      </Panel>
    </div>
  );
}
