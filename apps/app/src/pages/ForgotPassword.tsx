/**
 * @file Forgot Password page with fullscreen hero video background and centered elevated modal card.
 */

import React from 'react';
import { Logo } from '@repo/ui/component/Logo';
import { ForgotPasswordForm } from '../components/auth/ForgotPasswordForm';

/**
 * @description Forgot Password view featuring looping video background and card layout matching Login/Register.
 * @returns {React.ReactElement} Forgot password page view.
 */
export function ForgotPassword(): React.ReactElement {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-between overflow-hidden px-4 py-10 font-sans sm:px-6">
      {/* Background Video Layer */}
      <video
        autoPlay
        loop
        muted
        playsInline
        className="pointer-events-none absolute inset-0 z-0 size-full object-cover"
      >
        <source src="/videos/hero-background.mp4" type="video/mp4" />
      </video>

      {/* Translucent Soft Overlay */}
      <div className="pointer-events-none absolute inset-0 z-0 bg-linear-to-b from-flour/85 via-flour/75 to-oven-black/80 backdrop-blur-[2px]" />

      {/* Spacer to push card towards optical center */}
      <div className="z-10 h-2 w-full" />

      {/* Floating Center Card (Matching Reference Layout) */}
      <div className="animate-fade-in relative z-10 my-auto w-full max-w-[420px] overflow-hidden rounded-xl border border-white/60 bg-white shadow-2xl">
        {/* Top Logo Badge Matching Brand Header */}
        <div className="flex flex-col items-center px-8 pt-8 pb-3 text-center">
          <Logo showTagline={true} />
        </div>

        {/* Card Content */}
        <div className="px-8 pt-2 pb-8">
          {/* Title & Amber Accent Line */}
          <div className="mb-6">
            <h1 className="text-xl font-bold tracking-tight text-oven-black">
              Reset your password
            </h1>
            <div className="mt-1.5 h-1 w-10 rounded-full bg-[#A9501A]" />
          </div>

          {/* Form */}
          <ForgotPasswordForm />
        </div>
      </div>

      {/* Bottom Ribbon Banner (Matching Reference) */}
      <div className="relative z-10 mt-6 flex w-full max-w-md items-center justify-center gap-2 rounded-md border-l-4 border-[#A9501A] bg-verdigris px-4 py-2.5 text-xs font-medium tracking-wide text-white/95 shadow-md">
        <span>2026 © Cadence Operations & Reconciliation Platform</span>
      </div>
    </div>
  );
}

export default ForgotPassword;
