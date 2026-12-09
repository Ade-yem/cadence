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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs font-sans animate-in fade-in duration-150 overflow-y-auto"
    >
      <div className="bg-white rounded-3xl border border-[#D9D3C0] max-w-2xl w-full p-6 sm:p-8 shadow-xl space-y-6 my-8 animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-[#D9D3C0]/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-verdigris/10 text-verdigris flex items-center justify-center">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="text-lg font-black text-oven-black">
                {role ? `Edit Role: ${role.name}` : 'Create Custom Role'}
              </h3>
              <p className="text-2xs text-oven-black/60">
                Assign fine-grained backend permission keys
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close role modal"
            className="p-1 rounded-xl text-oven-black/50 hover:text-oven-black hover:bg-flour"
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-[#8C1D18]/10 text-[#8C1D18] border border-[#8C1D18]/20 text-xs flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
                Role Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Shift Supervisor"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
                Role Code *
              </label>
              <input
                type="text"
                value={code}
                disabled={Boolean(role)}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. SHIFT_SUPERVISOR"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white font-mono disabled:opacity-60"
                required={!role}
              />
            </div>

            {!role && (
              <div className="sm:col-span-2">
                <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
                  Base Role Ceiling *
                </label>
                <select
                  value={baseRoleKey}
                  onChange={(e) => setBaseRoleKey(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white"
                >
                  <option value="MANAGER">Manager</option>
                  <option value="RECEPTIONIST">Receptionist</option>
                  <option value="PRODUCTION_SUPERVISOR">Production Supervisor</option>
                  <option value="DISPATCH_OFFICER">Dispatch Officer</option>
                </select>
              </div>
            )}

            <div className="sm:col-span-2">
              <label className="block text-2xs font-bold tracking-wider text-oven-black/70 mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of responsibilities"
                className="w-full px-3.5 py-2 rounded-xl border border-[#D9D3C0] bg-flour/30 text-xs sm:text-sm focus:outline-none focus:border-verdigris focus:bg-white"
              />
            </div>
          </div>

          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {PERMISSION_GROUPS.map((group) => {
              const keys = group.perms.map((p) => p.key);
              const allChecked = keys.every((k) => selectedPermissions.includes(k));
              return (
                <div key={group.category} className="p-3.5 rounded-2xl bg-flour/50 border border-[#D9D3C0]/60 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-oven-black">{group.category}</span>
                    <button
                      type="button"
                      onClick={() => handleSelectAllGroup(keys)}
                      className="text-2xs font-semibold text-verdigris hover:underline cursor-pointer"
                    >
                      {allChecked ? 'Deselect all' : 'Select all'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {group.perms.map((perm) => (
                      <label key={perm.key} className="flex items-center gap-2 text-xs text-oven-black/80 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={selectedPermissions.includes(perm.key)}
                          onChange={() => handleTogglePermission(perm.key)}
                          className="rounded border-[#D9D3C0] text-verdigris focus:ring-verdigris"
                        />
                        <span>{perm.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[#D9D3C0]/60">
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
