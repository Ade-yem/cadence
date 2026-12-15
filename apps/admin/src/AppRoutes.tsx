/**
 * @file Root route declarations for the Cadence Platform Admin application.
 */

import React, { Suspense, lazy } from 'react';
import { Routes, Route } from 'react-router';
import { ErrorBoundary } from './components/error/ErrorBoundary';
import { RouteSkeleton } from './components/loading/RouteSkeleton';
import { NotFound } from './pages/NotFound';

const Login = lazy(() => import('./pages/Login').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Register').then((m) => ({ default: m.Register })));
const ForgotPassword = lazy(() =>
  import('./pages/ForgotPassword').then((m) => ({ default: m.ForgotPassword }))
);
const TermsOfServicePage = lazy(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.TermsOfServicePage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const AdminRoutes = lazy(() =>
  import('./features/platform-admin/AdminRoutes').then((m) => ({
    default: m.AdminRoutes,
  }))
);

/**
 * @description Master router tree for Cadence Platform Admin with Suspense loading states and ErrorBoundary protection.
 * @returns {React.ReactElement} Application routes tree.
 */
export function AppRoutes(): React.ReactElement {
  return (
    <ErrorBoundary>
      <Suspense fallback={<RouteSkeleton variant="general" />}>
        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/terms" element={<TermsOfServicePage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />

          <Route
            path="/admin/*"
            element={
              <Suspense fallback={<RouteSkeleton variant="dashboard" />}>
                <AdminRoutes />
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
