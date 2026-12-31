/**
 * @file Master routing tree for the Cadence Client Admin Dashboard,
 * wrapped in the multi-tenant context provider and layout shell.
 */

import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Link, useLocation } from 'react-router';
import type { ApiClient } from '@repo/ui/api/http';
import { useAuth } from '@repo/ui/auth/auth';
import { TenantProvider } from './context/TenantContext';
import { useTenant } from './context/tenant-context';
import { BusinessAdminLayout } from './layout/BusinessAdminLayout';
import { RouteSkeleton } from '../../components/loading/RouteSkeleton';
import { ErrorState } from '../../components/shared/ErrorState';
import { canAccessBusinessAdmin } from './permissions';
import { subscriptionCallbackPath } from './subscriptions/subscriptions-api';

// Lazy-loaded Client Admin Views
const BusinessOverviewPage = lazy(() =>
  import('./overview/BusinessOverviewPage').then((m) => ({ default: m.BusinessOverviewPage }))
);
const BusinessProfilePage = lazy(() =>
  import('./profile/BusinessProfilePage').then((m) => ({ default: m.BusinessProfilePage }))
);
const YourProfilePage = lazy(() =>
  import('./profile/YourProfilePage').then((m) => ({ default: m.YourProfilePage }))
);
const SubscriptionsPage = lazy(() =>
  import('./subscriptions/SubscriptionsPage').then((m) => ({ default: m.SubscriptionsPage }))
);
const SubscriptionCallbackPage = lazy(() =>
  import('./subscriptions/SubscriptionCallbackPage').then((m) => ({
    default: m.SubscriptionCallbackPage,
  }))
);
const BranchManagementPage = lazy(() =>
  import('./branches/BranchManagementPage').then((m) => ({ default: m.BranchManagementPage }))
);
const DepartmentBuilderPage = lazy(() =>
  import('./departments/DepartmentBuilderPage').then((m) => ({ default: m.DepartmentBuilderPage }))
);
const StaffManagementPage = lazy(() =>
  import('./staff/StaffManagementPage').then((m) => ({ default: m.StaffManagementPage }))
);
const InviteStaffPage = lazy(() =>
  import('./staff/InviteStaffPage').then((m) => ({ default: m.InviteStaffPage }))
);
const RolesPermissionsPage = lazy(() =>
  import('./roles/RolesPermissionsPage').then((m) => ({ default: m.RolesPermissionsPage }))
);
const RoleFormPage = lazy(() =>
  import('./roles/RoleFormPage').then((m) => ({ default: m.RoleFormPage }))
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
const BusinessLogsPage = lazy(() =>
  import('./logs/BusinessLogsPage').then((m) => ({ default: m.BusinessLogsPage }))
);
const AdminCataloguePage = lazy(() =>
  import('./catalogue/AdminCataloguePage').then((m) => ({ default: m.AdminCataloguePage }))
);
const BusinessSettingsPage = lazy(() =>
  import('./settings/BusinessSettingsPage').then((m) => ({ default: m.BusinessSettingsPage }))
);

/**
 * Nested 404 notice within the Client Admin workspace layout.
 */
function BusinessNotFound(): React.ReactElement {
  return (
    <div className="w-full py-8 px-4 flex flex-col items-center justify-center font-sans text-oven-black text-center bg-white animate-fade-in">
      {/* 404 illustrator image matching background */}
      <div className="w-full max-w-md mb-4 flex justify-center">
        <img
          src="/images/error_page.jpg"
          alt="Workspace Page Not Found Illustration"
          className="w-full max-h-56 sm:max-h-64 object-contain mix-blend-multiply select-none"
          loading="eager"
        />
      </div>
      <h2 className="text-xl sm:text-2xl font-extrabold text-oven-black tracking-tight mb-2">
        Workspace Page Not Found
      </h2>
      <p className="text-xs sm:text-sm text-oven-black/70 max-w-md mb-6 leading-relaxed">
        The requested business administration section does not exist or has been relocated.
      </p>
      <div>
        <Link
          to="/business/dashboard"
          className="inline-flex items-center justify-center px-5 py-2.5 rounded-full bg-verdigris text-white text-xs sm:text-sm font-semibold shadow-xs hover:bg-[#0F7480] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris"
        >
          Return to Business Overview
        </Link>
      </div>
    </div>
  );
}

function TenantSessionGate({ children }: { children: React.ReactNode }): React.ReactElement {
  const { authStatus, authError, actor } = useTenant();
  const auth = useAuth();
  const { pathname, search } = useLocation();
  const signInPath =
    pathname === subscriptionCallbackPath
      ? `/login?${new URLSearchParams({ returnTo: pathname + search })}`
      : '/login';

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
        : authError ||
          'Please sign in with an authorized business account to access the Client Admin dashboard.';

    return (
      <div className="min-h-screen bg-flour flex items-center justify-center p-6">
        <div className="max-w-lg w-full space-y-4">
          <ErrorState
            variant={
              authStatus === 'unauthenticated' || authStatus === 'no_tenant'
                ? 'unauthorized'
                : 'server'
            }
            title={title}
            description={message}
            onRetry={auth.refresh}
          />
          <div className="text-center">
            <Link
              to={signInPath}
              className="inline-flex items-center justify-center px-5 py-2 rounded-full bg-verdigris text-white text-xs font-semibold hover:bg-[#0F7480] transition-colors"
            >
              Go to Sign In
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!canAccessBusinessAdmin(actor)) {
    const fallback = auth.session?.departmentId
      ? `/workspace/${auth.session.departmentId}`
      : '/workspace';
    return <Navigate to={fallback} replace />;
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
              <Route path="me" element={<YourProfilePage />} />
              <Route path="subscriptions" element={<SubscriptionsPage />} />
              <Route path="subscriptions/callback" element={<SubscriptionCallbackPage />} />
              <Route path="branches" element={<BranchManagementPage />} />
              <Route path="departments" element={<DepartmentBuilderPage />} />
              <Route
                path="departments/config"
                element={<Navigate to="/business/departments" replace />}
              />
              <Route path="staff" element={<StaffManagementPage />} />
              <Route path="staff/new" element={<InviteStaffPage />} />
              <Route path="roles" element={<RolesPermissionsPage />} />
              <Route path="roles/new" element={<RoleFormPage />} />
              <Route path="roles/:roleId/edit" element={<RoleFormPage />} />
              <Route path="shifts" element={<ShiftSchedulingPage />} />
              <Route
                path="operations/payments"
                element={<Navigate to="/business/operations/expenses" replace />}
              />
              <Route path="operations/catalogue" element={<AdminCataloguePage />} />
              <Route path="operations/:moduleKey" element={<BusinessOperationsPage />} />
              <Route path="logs" element={<BusinessLogsPage />} />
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
