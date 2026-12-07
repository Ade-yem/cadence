/**
 * @file Business Settings page awaiting backend tenant settings API support.
 */

import React from 'react';
import { Settings } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../../platform-admin/AdminPageHeader';
import { EmptyState } from '../../../components/shared';

/**
 * @description Renders explicit awaiting-API state for tenant operational and financial settings.
 * @returns {React.ReactElement} Business Settings page.
 */
export function BusinessSettingsPage(): React.ReactElement {
  const { actor } = useTenant();

  if (!hasClientPermission(actor, CLIENT_PERMISSIONS.SETTINGS_VIEW)) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.SETTINGS_VIEW} />;
  }

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Business Settings"
        description="Configure fiscal currency, VAT rates, shift handover tolerances, and notification rules."
      />

      <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6">
        <EmptyState
          variant="no-data"
          icon={<Settings className="w-6 h-6" />}
          title="Workspace Settings Awaiting Backend API"
          description="Tenant operational preferences and fiscal configuration endpoints are not yet exposed by the backend API."
        />
      </div>
    </div>
  );
}
