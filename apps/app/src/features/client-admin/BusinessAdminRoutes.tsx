/**
 * @file Master routing tree for the Cadence Client Admin Dashboard,
 * wrapped in the multi-tenant context provider and layout shell.
 */

import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router';
import type { ApiClient } from '../api/http';
import { useAuth } from '../integration/auth';
import { TenantProvider, useTenant } from './context/TenantContext';
import { BusinessAdminLayout } from './layout/BusinessAdminLayout';
import { RouteSkeleton } from '../../components/loading/RouteSkeleton';
import { ErrorState } from '../../components/shared/ErrorState';

// Lazy-loaded Client Admin Views
const BusinessOverviewPage = lazy(() =>
  import('./overview/BusinessOverviewPage').then((m) => ({ default: m.BusinessOverviewPage }))
);
const BusinessProfilePage = lazy(() =>
  import('./profile/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage }))
);
const BranchManagementPage = lazy(() =>
  import('./branches/BranchManagementPage').then((m) => ({ default: m.BranchManagementPage }))
);
const DepartmentBuilderPage = lazy(() =>
  import('./departments/DepartmentBuilderPage').then((m) => ({ default: m.DepartmentBuilderPage }))
);
const DepartmentConfigPage = lazy(() =>
  import('./departments/DepartmentConfigPage').then((m) => ({ default: m.DepartmentConfigPage }))
);
const StaffManagementPage = lazy(() =>
  import('./staff/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage }))
);
const RolesPermissionsPage = lazy(() =>
  import('./roles/RolesPermissionsPage').then((m) => ({ default: m.RolesPermissionsPage }))
);
const ShiftSchedulingPage = lazy(() =>
  import('./shifts/ShiftSchedulingPage').then((m) => ({ default: m.ShiftSchedulingPage }))
);
const BusinessOperationsPage = lazy(() =>
  import('./operations/BusinessOperationsPage').then((m) => ({ default: m.BusinessOperationsPage }))
);
const ReportsHistoryPage = lazy(() =>
  import('./reports/ReportsHistoryPage').then((m) => ({ default: m.ReportsHistoryPage }))
);
const BusinessSettingsPage = lazy(() =>
  import('./settings/BusinessSettingsPage').then((m) => ({ default: m.BusinessSettingsPage }))
);

/**
 * Nested 404 notice within the Client Admin workspace layout.
 */
function BusinessNotFound(): React.ReactElement {
  return (
    <div className="animate-fade-in flex w-full flex-col items-center justify-center bg-white px-4 py-8 text-center font-sans text-oven-black">
      {/* 404 illustrator image matching background */}
      <div className="mb-4 flex w-full max-w-md justify-center">
        <img
          src="/images/error_page.jpg"
          alt="Workspace Page Not Found Illustration"
          className="max-h-56 w-full object-contain mix-blend-multiply select-none sm:max-h-64"
          loading="eager"
        />
      </div>
      <h2 className="mb-2 text-xl font-extrabold tracking-tight text-oven-black sm:text-2xl">
        Workspace Page Not Found
      </h2>
      <p className="mb-6 max-w-md text-xs leading-relaxed text-oven-black/70 sm:text-sm">
        The requested business administration section does not exist or has been relocated.
      </p>
      <div>
        <Link
          to="/business/dashboard"
          className="inline-flex items-center justify-center rounded-full bg-verdigris px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#0F7480] focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris sm:text-sm"
        >
          Return to Business Overview
        </Link>
      </div>
    </div>
  );
}

function TenantSessionGate({ children }: { children: React.ReactNode }): React.ReactElement {
  const { authStatus, authError } = useTenant();
  const auth = useAuth();

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen bg-flour p-6">
        <RouteSkeleton variant="dashboard" />
      </div>
    );
  }

  if (authStatus !== 'ready') {
    const title =
      authStatus === 'no_tenant'
        ? 'Active Tenant Context Required'
        : authStatus === 'unavailable'
          ? 'Authentication Service Unavailable'
          : 'Authentication Required';
    const message =
      authStatus === 'no_tenant'
        ? 'Your account does not currently have an active tenant workspace selected.'
        : authError || 'Please sign in with an authorized business account to access the Client Admin dashboard.';

    return (
      <div className="flex min-h-screen items-center justify-center bg-flour p-6">
        <div className="w-full max-w-lg space-y-4">
          <ErrorState
            variant={authStatus === 'unauthenticated' || authStatus === 'no_tenant' ? 'unauthorized' : 'server'}
            title={title}
            description={message}
            onRetry={auth.refresh}
          />
          <div className="text-center">
            <Link
              to="/login"
              className="inline-flex items-center justify-center rounded-full bg-verdigris px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0F7480]"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/**
 * @description Client Admin route tree scoped to the authenticated tenant session.
 * @param {object} [props] - Component props.
 * @param {ApiClient} [props.api] - Optional injected API client.
 * @returns {React.ReactElement} Client Admin routes element.
 */
export function BusinessAdminRoutes({ api }: { api?: ApiClient } = {}): React.ReactElement {
  return (
    <TenantProvider api={api}>
      <TenantSessionGate>
        <BusinessAdminLayout>
          <Suspense fallback={<RouteSkeleton variant="dashboard" />}>
            <Routes>
              <Route index element={<Navigate to="dashboard" replace />} />
              <Route path="dashboard" element={<BusinessOverviewPage />} />
              <Route path="profile" element={<BusinessProfilePage />} />
              <Route path="branches" element={<BranchManagementPage />} />
              <Route path="departments" element={<DepartmentBuilderPage />} />
              <Route path="departments/config" element={<DepartmentConfigPage />} />
              <Route path="staff" element={<StaffManagementPage />} />
              <Route path="roles" element={<RolesPermissionsPage />} />
              <Route path="shifts" element={<ShiftSchedulingPage />} />
              <Route path="operations/:moduleKey" element={<BusinessOperationsPage />} />
              <Route path="reports" element={<ReportsHistoryPage />} />
              <Route path="settings" element={<BusinessSettingsPage />} />
              <Route path="*" element={<BusinessNotFound />} />
            </Routes>
          </Suspense>
        </BusinessAdminLayout>
      </TenantSessionGate>
    </TenantProvider>
  );
}
