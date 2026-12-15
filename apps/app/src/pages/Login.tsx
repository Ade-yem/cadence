/**
 * @file Sign In page using the shared Cadence Ops split-screen layout.
 */

import React from 'react';
import { Link } from 'react-router';
import { AuthSplitLayout } from '@repo/ui/component/AuthSplitLayout';
import { LoginForm } from '../components/auth/LoginForm';

const LINK_CLASS =
  'font-sans text-label-lg text-primary hover:underline underline-offset-4 transition-colors duration-150';

/**
 * @description Sign In view: editorial hero beside an elevated credentials card.
 * @returns {React.ReactElement} Login page view.
 */
export function Login(): React.ReactElement {
  return (
    <AuthSplitLayout
      title="Login to your account"
      subtitle="Enter your credentials."
      footer={
        <>
          <p>
            Forgot your Password?{' '}
            <Link to="/forgot-password" className={LINK_CLASS}>
              Click here to reset it
            </Link>
          </p>
          <p>
            Don&apos;t have a business account yet?{' '}
            <Link to="/register" className={LINK_CLASS}>
              Register
            </Link>
          </p>
        </>
      }
    >
      <LoginForm />
    </AuthSplitLayout>
  );
}
