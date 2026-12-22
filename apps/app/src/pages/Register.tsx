/**
 * @file Registration page using the shared Cadence Ops split-screen layout.
 */

import React from 'react';
import { Link } from 'react-router';
import { AuthSplitLayout } from '@repo/ui/component/AuthSplitLayout';
import { RegisterForm } from '@repo/ui/component/RegisterForm';

/**
 * @description Business onboarding view: editorial hero beside an elevated registration card.
 * @returns {React.ReactElement} Registration page view.
 */
export function Register(): React.ReactElement {
  return (
    <AuthSplitLayout
      title="Create an account"
      subtitle="Set up your business workspace."
      size="lg"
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
      <RegisterForm />
    </AuthSplitLayout>
  );
}
