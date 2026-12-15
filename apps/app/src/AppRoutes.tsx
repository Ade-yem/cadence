/**
 * @file Master application route declarations with lazy loading, top-level skeletons, and error boundary protection.
 */

import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router';
import { ErrorBoundary } from './components/error/ErrorBoundary';
import { RouteSkeleton } from './components/loading/RouteSkeleton';
import { NotFound } from './pages/NotFound';
import { WorkspaceRoute } from './features/staff-workspace/WorkspaceRoute';
import { ProcurementPreviewWorkspace } from './features/staff-workspace/procurement/ProcurementPreviewWorkspace';
import type { ApiClient } from './features/api/http';
import type { WorkspaceAdapter } from './features/integration/workspace';
import { resolvePostLoginPath, safeReturnTo, useAuth } from './features/integration/auth';

// Lazy-loaded pages
const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Register').then((m) => ({ default: m.Register })));
const ForgotPassword = lazy(() =>
  import('./pages/ForgotPassword').then((m) => ({ default: m.ForgotPassword }))
);
const ResetPassword = lazy(() =>
  import('./pages/ResetPassword').then((m) => ({ default: m.ResetPassword }))
);
const TermsOfServicePage = lazy(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.TermsOfServicePage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const InvitationAccept = lazy(() =>
  import('./pages/InvitationAccept').then((m) => ({ default: m.InvitationAccept }))
);
const BusinessAdminRoutes = lazy(() =>
  import('./features/client-admin/BusinessAdminRoutes').then((m) => ({
    default: m.BusinessAdminRoutes,
  }))
);

/**
 * @description Redirects authenticated users arriving at `/` or `/login` (e.g. after email verification)
 * to the owner client-admin page (`/business`) or their designated department (`/workspace/:departmentId`).
 * @param {{ fallback: React.ReactElement }} props - Element to render when unauthenticated.
 * @returns {React.ReactElement} Redirect, skeleton while loading, or fallback element.
 */
function AuthenticatedEntryGate({
  fallback,
}: {
  fallback: React.ReactElement;
}): React.ReactElement {
  const auth = useAuth();
  const { search } = useLocation();
  if (auth.status === 'loading') return <RouteSkeleton variant="general" />;
  if (auth.status === 'ready' && auth.session) {
    return <Navigate to={safeReturnTo(search) ?? resolvePostLoginPath(auth.session)} replace />;
  }
  return fallback;
}

/**
 * @description Master router tree with Suspense loading states and ErrorBoundary protection.
 * @returns {React.ReactElement} Application routes tree.
 */
export function AppRoutes({
  workspaceAdapter,
  api,
}: {
  workspaceAdapter?: WorkspaceAdapter;
  api?: ApiClient;
} = {}): React.ReactElement {
  return (
    <ErrorBoundary>
      <Suspense fallback={<RouteSkeleton variant="general" />}>
        <Routes>
          {/* Public & Authentication Routes */}
          <Route
            path="/"
            element={<AuthenticatedEntryGate fallback={<Navigate to="/login" replace />} />}
          />
          <Route path="/login" element={<AuthenticatedEntryGate fallback={<Login />} />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/invitations/accept" element={<InvitationAccept api={api} />} />
          <Route path="/terms" element={<TermsOfServicePage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />

          {/* Staff Workspace Routes */}
          {import.meta.env.DEV && (
            <Route
              path="/workspace-preview/procurement/*"
              element={<ProcurementPreviewWorkspace />}
            />
          )}
          <Route
            path="/workspace/*"
            element={<WorkspaceRoute adapter={workspaceAdapter} api={api} />}
          />

          {/* Client Business Admin Sub-Tree */}
          <Route
            path="/business/*"
            element={
              <Suspense fallback={<RouteSkeleton variant="dashboard" />}>
                <BusinessAdminRoutes api={api} />
              </Suspense>
            }
          />

          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
