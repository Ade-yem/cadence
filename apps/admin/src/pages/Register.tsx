/**
 * @file Registration page using the shared Cadence Ops split-screen layout.
 */

import React from 'react';
import { Link, useSearchParams } from 'react-router';
import { AuthSplitLayout } from '@repo/ui/component/AuthSplitLayout';
import { RegisterForm } from '../components/auth/RegisterForm';

/**
 * @description Business onboarding view: editorial hero beside an elevated registration card.
 * @returns {React.ReactElement} Registration page view.
 */
export function Register(): React.ReactElement {
  const [searchParams] = useSearchParams();
  const selectedPlan = searchParams.get('plan') || 'starter';

  return (
    <AuthSplitLayout
      title="Create an account"
      subtitle="Set up your business workspace."
      size="lg"
      badge={
        <span className="shrink-0 rounded-full bg-tertiary-container px-gutter-sm py-gutter-xs font-sans text-label-sm text-on-tertiary-container capitalize">
          {selectedPlan} Plan
        </span>
      }
      footer={
        <p>
          Already operating on Cadence?{' '}
          <Link
            to="/login"
            className="font-sans text-label-lg text-primary hover:underline underline-offset-4 transition-colors duration-150"
          >
            Sign In to workspace
          </Link>
        </p>
      }
    >
      <RegisterForm selectedPlan={selectedPlan} />
    </AuthSplitLayout>
  );
}
