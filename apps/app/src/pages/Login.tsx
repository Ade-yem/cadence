/**
 * @file Sign In page with fullscreen hero video background and centered elevated modal card.
 */

import React from 'react';
import { Link } from 'react-router';
import { Logo } from '@repo/ui/component/Logo';
import { LoginForm } from '../components/auth/LoginForm';

/**
 * @description Sign In view featuring background looping video and reference card design.
 * @returns {React.ReactElement} Login page view.
 */
export function Login(): React.ReactElement {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-between overflow-hidden px-4 py-10 font-sans sm:px-6">
      {/* Spacer to push card towards optical center */}
      <div className="z-10 h-2 w-full" />

      {/* Floating Center Card (Matching Reference Layout) */}
      <div className="animate-fade-in relative z-10 my-auto w-full max-w-120 overflow-hidden rounded-xl border border-white/60 bg-white shadow-2xl">
        {/* Top Logo Badge Matching Brand Header */}
        <div className="flex flex-col items-center px-8 pt-8 pb-3 text-center">
          <Logo showTagline={true} />
        </div>

        {/* Card Content */}
        <div className="px-8 pt-2 pb-8">
          {/* Title & Amber Accent Line */}
          <div className="mb-6">
            <h1 className="text-xl font-bold tracking-tight text-oven-black">
              Login to your account
            </h1>
            <div className="mt-1.5 h-1 w-10 rounded-full bg-copper" />
          </div>

          {/* Form */}
          <LoginForm />

          {/* Switch to Register */}
          <div className="mt-5 border-t border-[#E5E0D0] pt-4 text-center text-xs text-oven-black/70">
            <span>Don&apos;t have a business account yet? </span>
            <Link to="/register" className="font-semibold text-verdigris hover:underline">
              Register here
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
