/**
 * @file Shift Scheduling page awaiting backend shift roster API support.
 */

import React from 'react';
import { CalendarClock } from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { AdminPageHeader } from '../../platform-admin/AdminPageHeader';
import { EmptyState } from '../../../components/shared';

/**
 * @description Renders explicit awaiting-API state for shift scheduling.
 * @returns {React.ReactElement} Shift Scheduling page.
 */
export function ShiftSchedulingPage(): React.ReactElement {
  const { actor } = useTenant();

  if (!hasClientPermission(actor, CLIENT_PERMISSIONS.SHIFTS_VIEW)) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.SHIFTS_VIEW} />;
  }

  return (
    <div className="space-y-6 font-sans">
      <AdminPageHeader
        title="Shift Scheduling"
        description="Manage department shift rosters, operating hours, and staff assignments."
      />

      <div className="bg-white rounded-2xl border border-rule shadow-2xs p-6">
        <EmptyState
          variant="no-data"
          icon={<CalendarClock className="w-6 h-6" />}
          title="Shift Scheduling Awaiting Backend API"
          description="Shift creation, roster assignments, and handover schedules are not yet exposed by the backend API."
        />
      </div>
    </div>
  );
}
