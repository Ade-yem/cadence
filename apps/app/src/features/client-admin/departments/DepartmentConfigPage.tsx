/**
 * @file Department Configuration page awaiting backend duties & record-permissions API support.
 */

import React from 'react';
import { Sliders } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../../platform-admin/AdminPageHeader';
import { EmptyState } from '../../../components/shared';

/**
 * @description Renders explicit awaiting-API state for department duty and record-type configuration.
 * @returns {React.ReactElement} Department Config page.
 */
export function DepartmentConfigPage(): React.ReactElement {
  const { actor } = useTenant();

  if (!hasClientPermission(actor, CLIENT_PERMISSIONS.DEPARTMENTS_CONFIG_VIEW)) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.DEPARTMENTS_CONFIG_VIEW} />;
  }

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Department Configuration"
        description="Configure department operational duties, SOP checklists, and permitted ledger record types."
      />

      <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6">
        <EmptyState
          variant="no-data"
          icon={<Sliders className="w-6 h-6" />}
          title="Department Duties & Configuration Awaiting Backend API"
          description="Department duty definitions and record-type bindings are not yet exposed by the backend API. Standard department metadata and active/inactive status can be managed under Department Builder."
        />
      </div>
    </div>
  );
}
