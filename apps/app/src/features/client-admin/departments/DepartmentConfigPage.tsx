/**
 * @file Department Configuration page awaiting backend duties & record-permissions API support.
 */

import React from 'react';
import { Sliders } from 'lucide-react';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../components/AdminPageHeader';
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

      <div className="bg-surface-container-lowest rounded-xl border border-outline-variant p-gutter-lg">
        <EmptyState
          variant="no-data"
          icon={<Sliders className="w-6 h-6" />}
          title="Department duty configuration is planned"
          description="Manage department details and active status in Department Builder."
        />
      </div>
    </div>
  );
}
