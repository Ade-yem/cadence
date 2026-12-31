/**
 * @file Modal dialog for creating and editing custom roles with canonical backend permissions.
 */

import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, AlertCircle } from 'lucide-react';
import type { ClientRole } from '../../types';
import type { MutationResult } from '../../context/TenantContext';
import { Button } from '../../../../components/shared/Button';

export interface RoleModalSubmitPayload {
  name: string;
  code: string;
  baseRoleKey: string;
  description: string;
  permissions: string[];
}

export interface RoleModalProps {
  isOpen: boolean;
  role: ClientRole | null;
  onClose: () => void;
  onSave: (data: RoleModalSubmitPayload) => Promise<MutationResult>;
}

const PERMISSION_GROUPS = [
  {
    category: 'Workspace & Structure',
    perms: [
      { key: 'tenant:read', label: 'View Tenant Workspace' },
      { key: 'tenant:update', label: 'Update Tenant Workspace' },
      { key: 'branches:read', label: 'View Branches' },
      { key: 'branches:manage', label: 'Manage Branches' },
      { key: 'departments:read', label: 'View Departments' },
      { key: 'departments:manage', label: 'Manage Departments' },
      { key: 'staff:read', label: 'View Staff Directory' },
      { key: 'staff:manage', label: 'Manage Staff Memberships' },
      { key: 'roles:read', label: 'View Roles' },
      { key: 'roles:manage', label: 'Manage Custom Roles' },
    ],
  },
  {
    category: 'Catalog & Partners',
    perms: [
      { key: 'items:read', label: 'View Items Catalog' },
      { key: 'items:manage', label: 'Manage Items Catalog' },
      { key: 'items:price:read', label: 'View Item Prices' },
      { key: 'suppliers:read', label: 'View Suppliers' },
      { key: 'suppliers:manage', label: 'Manage Suppliers' },
      { key: 'customers:read', label: 'View Customers' },
      { key: 'customers:manage', label: 'Manage Customers' },
      { key: 'customers:contact:read', label: 'View Customer Contacts' },
    ],
  },
  {
    category: 'Audit & Subscription',
    perms: [
      { key: 'audit:read', label: 'View Audit Events' },
      { key: 'subscription:read', label: 'View Subscription' },
      { key: 'subscription:manage', label: 'Manage Subscription' },
    ],
  },
];

/**
 * @description Renders modal dialog for creating or updating a tenant role.
 * @param {RoleModalProps} props - Modal props.
 * @returns {React.ReactElement | null} Modal element or null when closed.
 */
export function RoleModal({ isOpen, role, onClose, onSave }: RoleModalProps): React.ReactElement | null {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [baseRoleKey, setBaseRoleKey] = useState('RECEPTIONIST');
  const [description, setDescription] = useState('');
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (role) {
      setName(role.name);
      setCode(role.code);
      setBaseRoleKey('RECEPTIONIST');
      setDescription(role.description);
      setSelectedPermissions(role.permissions);
    } else {
      setName('');
      setCode('');
      setBaseRoleKey('RECEPTIONIST');
      setDescription('');
      setSelectedPermissions(['tenant:read']);
    }
    setError(null);
    setIsSubmitting(false);
  }, [role, isOpen]);

  if (!isOpen) return null;

  const handleTogglePermission = (key: string) => {
    setSelectedPermissions((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  };

  const handleSelectAllGroup = (groupPerms: string[]) => {
    const allSelected = groupPerms.every((p) => selectedPermissions.includes(p));
    if (allSelected) {
      setSelectedPermissions((prev) => prev.filter((p) => !groupPerms.includes(p)));
    } else {
      setSelectedPermissions(Array.from(new Set([...selectedPermissions, ...groupPerms])));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || (!role && !code.trim())) {
      setError('Role name and code are required.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    const res = await onSave({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      baseRoleKey,
      description: description.trim(),
      permissions: selectedPermissions,
    });
    setIsSubmitting(false);

    if (!res.success) {
      setError(res.error || 'Failed to save role.');
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="animate-ping ease-in fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4 font-sans backdrop-blur-xs duration-150"
    >
      <div className="animate-ping zoom-95 my-8 w-full max-w-2xl space-y-6 rounded-3xl border border-rule bg-white p-6 shadow-xl duration-150 sm:p-8">
        <div className="flex items-center justify-between border-b border-rule/60 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-verdigris/10 text-verdigris">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-oven-black">
                {role ? `Edit Role: ${role.name}` : 'Create Custom Role'}
              </h3>
              <p className="text-2xl text-oven-black/60">
                Assign fine-grained backend permission keys
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close role modal"
            className="rounded-xl p-1 text-oven-black/50 hover:bg-flour hover:text-oven-black"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#8C1D18]/20 bg-[#8C1D18]/10 p-3.5 text-xs text-[#8C1D18]">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Role Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Shift Supervisor"
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Role Code *
              </label>
              <input
                type="text"
                value={code}
                disabled={Boolean(role)}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. SHIFT_SUPERVISOR"
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 font-mono text-xs focus:border-verdigris focus:bg-white focus:outline-none disabled:opacity-60 sm:text-sm"
                required={!role}
              />
            </div>

            {!role && (
              <div className="sm:col-span-2">
                <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                  Base Role Ceiling *
                </label>
                <select
                  value={baseRoleKey}
                  onChange={(e) => setBaseRoleKey(e.target.value)}
                  className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
                >
                  <option value="MANAGER">Manager</option>
                  <option value="RECEPTIONIST">Receptionist</option>
                  <option value="PRODUCTION_SUPERVISOR">Production Supervisor</option>
                  <option value="DISPATCH_OFFICER">Dispatch Officer</option>
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="mb-1 block text-2xl font-bold tracking-wider text-oven-black/70">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of responsibilities"
                className="w-full rounded-xl border border-rule bg-flour/30 px-3.5 py-2 text-xs focus:border-verdigris focus:bg-white focus:outline-none sm:text-sm"
              />
            </div>
          </div>

          <div className="max-h-64 space-y-3 overflow-y-auto pr-1">
            {PERMISSION_GROUPS.map((group) => {
              const keys = group.perms.map((p) => p.key);
              const allChecked = keys.every((k) => selectedPermissions.includes(k));
              return (
                <div key={group.category} className="space-y-2 rounded-2xl border border-rule/60 bg-flour/50 p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-oven-black">{group.category}</span>
                    <button
                      type="button"
                      onClick={() => handleSelectAllGroup(keys)}
                      className="cursor-pointer text-2xl font-semibold text-verdigris hover:underline"
                    >
                      {allChecked ? 'Deselect all' : 'Select all'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {group.perms.map((perm) => (
                      <label key={perm.key} className="flex cursor-pointer items-center gap-2 text-xs text-oven-black/80">
                        <input
                          type="checkbox"
                          checked={selectedPermissions.includes(perm.key)}
                          onChange={() => handleTogglePermission(perm.key)}
                          className="rounded border-rule text-verdigris focus:ring-verdigris"
                        />
                        <span>{perm.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-rule/60 pt-4">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" loading={isSubmitting}>
              {role ? 'Save Role' : 'Create Role'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
