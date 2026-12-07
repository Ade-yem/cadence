/**
 * @file Terms of Service and Privacy Policy pages for the Cadence operational app.
 */

import React from 'react';
import { Link } from 'react-router';
import { Logo } from '@repo/ui/component/Logo';

/**
 * Renders the Cadence Terms of Service page.
 *
 * @returns {React.ReactElement} Terms of Service page.
 */
export function TermsOfServicePage(): React.ReactElement {
  return (
    <div className="min-h-screen bg-flour text-oven-black py-12 px-4 sm:px-6 font-sans">
      <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-sm border border-[#E5E0D0] p-8 space-y-6">
        <Logo showTagline={true} />
        <h1 className="text-2xl font-bold tracking-tight">Terms of Service</h1>
        <p className="text-sm text-oven-black/80 leading-relaxed">
          By registering a business account on Cadence, you agree to use the platform solely for
          authorized operational, inventory, production, sales, and shift reconciliation workflows.
          Account owners are responsible for maintaining accurate staff permissions and branch
          configurations.
        </p>
        <p className="text-sm text-oven-black/80 leading-relaxed">
          Operational ledgers are append-only to preserve audit integrity. Subscriptions and billing
          terms apply according to your selected plan.
        </p>
        <div className="pt-4 border-t border-[#E5E0D0]">
          <Link to="/register" className="text-sm font-semibold text-verdigris hover:underline">
            Return to registration
          </Link>
        </div>
      </div>
    </div>
  );
}

/**
 * Renders the Cadence Privacy Policy page.
 *
 * @returns {React.ReactElement} Privacy Policy page.
 */
export function PrivacyPolicyPage(): React.ReactElement {
  return (
    <div className="min-h-screen bg-flour text-oven-black py-12 px-4 sm:px-6 font-sans">
      <div className="max-w-3xl mx-auto bg-white rounded-xl shadow-sm border border-[#E5E0D0] p-8 space-y-6">
        <Logo showTagline={true} />
        <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
        <p className="text-sm text-oven-black/80 leading-relaxed">
          Cadence collects only the identity and business operational information needed to
          authenticate users, enforce tenant and department boundaries, and maintain shift
          reconciliation audit trails.
        </p>
        <p className="text-sm text-oven-black/80 leading-relaxed">
          Authentication sessions use secure HTTP-only cookies. We do not sell customer or business
          operational data to third parties.
        </p>
        <div className="pt-4 border-t border-[#E5E0D0]">
          <Link to="/register" className="text-sm font-semibold text-verdigris hover:underline">
            Return to registration
          </Link>
        </div>
      </div>
    </div>
  );
}
