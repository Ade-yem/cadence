/**
 * @file Registration page with fullscreen hero video background and elevated reference card design.
 */

import React from 'react';
import { Link } from 'react-router';
import { Logo } from '@repo/ui/component/Logo';
import { RegisterForm } from '../components/auth/RegisterForm';

/**
 * @description Bakery onboarding interface featuring video background and reference design.
 * @returns {React.ReactElement} Registration page view.
 */
export function Register(): React.ReactElement {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-between overflow-hidden px-4 py-10 font-sans sm:px-6">
      {/* Spacer to push card towards optical center */}
      <div className="z-10 h-2 w-full" />

      {/* Floating Center Card */}
      <div className="animate-fade-in relative z-10 my-auto w-full max-w-150 overflow-hidden rounded-xl border border-white/60 bg-white shadow-2xl">
        {/* Top Logo Badge Matching Brand Header */}
        <div className="flex flex-col items-center px-8 pt-8 pb-3 text-center">
          <Logo showTagline={true} />
        </div>

        {/* Card Content */}
        <div className="px-8 pt-2 pb-8">
          {/* Title & Amber Accent Line */}
          <div className="mb-5 flex items-end justify-between">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-oven-black">
                Create an account
              </h1>
              <div className="mt-1.5 h-1 w-10 rounded-full bg-copper" />
            </div>
          </div>

          {/* Form */}
          <RegisterForm/>

          {/* Switch to Login */}
          <div className="mt-5 border-t border-[#E5E0D0] pt-4 text-center text-xs text-oven-black/70">
            <span>Already operating on Cadence? </span>
            <Link to="/login" className="font-semibold text-verdigris hover:underline">
              Sign In to workspace
            </Link>
          </div>
        </div>
      </div>

      {/* Bottom Ribbon Banner (Matching Reference) */}
      <div className="relative z-10 mt-6 flex w-full max-w-lg items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium tracking-wide text-oven-black/95">
        <span>2026 &copy; Cadence Operations & Reconciliation Platform</span>
      </div>
    </div>
  );
}
