/**
 * @file Custom 404 Not Found page for unmapped routes, supporting both full-page and nested admin layouts.
 */

import React from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeft, Home, Compass } from 'lucide-react';

export interface NotFoundProps {
  /** Optional destination path for the primary home button (defaults to root '/'). */
  homePath?: string;
  /** Optional label for the primary home button. */
  homeLabel?: string;
  /** Whether the component is nested inside an existing layout frame (e.g. Platform Admin). */
  isNested?: boolean;
}

/**
 * @description Renders a branded 404 Not Found view following the TallyBakery design system.
 * @param {NotFoundProps} props - Page configuration options.
 * @returns {React.ReactElement} Custom 404 Not Found element.
 * @example
 * ```tsx
 * <NotFound homePath="/admin/dashboard" homeLabel="Back to Admin Dashboard" isNested />
 * ```
 */
export function NotFound({
  homePath = '/',
  homeLabel = 'Back to Home',
  isNested = false,
}: NotFoundProps): React.ReactElement {
  const navigate = useNavigate();

  const handleGoBack = (): void => {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(homePath);
    }
  };

  const containerClasses = isNested
    ? 'w-full py-12 px-4 flex flex-col items-center justify-center font-sans text-oven-black text-center bg-white'
    : 'min-h-screen w-full flex flex-col items-center justify-center p-4 sm:p-6 bg-white text-oven-black font-sans text-center';

  return (
    <div className={containerClasses} role="main" aria-labelledby="not-found-heading">
      <div className="animate-fade-in flex w-full max-w-2xl flex-col items-center text-center">
        {/* 404 Illustration sized to fit viewport without scrolling */}
        <div className="mb-4 flex w-full max-w-md justify-center">
          <img
            src="/images/error_page.jpg"
            alt="404 Page Not Found Illustration"
            className="max-h-56 w-full object-contain mix-blend-multiply select-none sm:max-h-72"
            loading="eager"
          />
        </div>


        {/* Subtle decorative brand badge */}
        <div className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-verdigris/20 bg-verdigris/10 px-3 py-1 text-xs font-bold tracking-wider text-verdigris">
          <Compass className="size-3.5" aria-hidden="true" />
          <span>Error 404</span>
        </div>

        {/* Heading */}
        <h1
          id="not-found-heading"
          className="mb-2 text-2xl font-extrabold tracking-tight text-oven-black sm:text-3xl md:text-4xl"
        >
          Page not found
        </h1>

        {/* Description */}
        <p className="mb-6 max-w-md text-xs leading-relaxed text-oven-black/75 sm:text-sm">
          The page you&apos;re looking for doesn&apos;t exist or has been moved.
        </p>

        {/* Action Buttons */}
        <div className="flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
          <Link
            to={homePath}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-verdigris px-5 py-2.5 text-sm font-semibold text-flour shadow-xs transition-colors hover:bg-verdigris-lift focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris sm:w-auto"
          >
            <Home className="size-4" aria-hidden="true" />
            <span>{homeLabel}</span>
          </Link>

          <button
            type="button"
            onClick={handleGoBack}
            className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-rule bg-flour px-5 py-2.5 text-sm font-semibold text-oven-black transition-colors hover:bg-flour/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris sm:w-auto"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Go Back</span>
          </button>
        </div>
      </div>
    </div>
  );
}
