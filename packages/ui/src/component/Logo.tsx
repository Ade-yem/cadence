/**
 * @file Brand Logo component for Cadence shared across all frontend applications.
 */

import React from 'react';
import lightLogoUrl from '../assets/cadence-light-mode-logo.svg';
import darkLogoUrl from '../assets/cadence_dark_mode_logo_svg.svg';

export interface LogoProps {
  variant?: 'light' | 'dark';
  className?: string;
  showTagline?: boolean;
  to?: string;
}

/**
 * @description Official Cadence brand logo rendered from the shared light/dark SVG assets.
 * @param {LogoProps} props - Logo display properties.
 * @returns {React.ReactElement} Clickable brand logo linking to home.
 */
export function Logo({
  variant = 'light',
  className = '',
  showTagline = false,
  to = '/',
}: LogoProps): React.ReactElement {
  const isDark = variant === 'dark';

  return (
    <a
      href={to}
      className={`inline-flex flex-col items-start group focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris rounded-md ${className}`}
      aria-label="Cadence Home"
    >
      <img
        src={isDark ? darkLogoUrl : lightLogoUrl}
        alt="Cadence"
        className="h-10 w-auto rounded-md transition-transform group-hover:scale-[1.02]"
      />
      {showTagline && (
        <span
          className={`text-[9px] tracking-widest font-semibold mt-1 pl-0.5 ${
            isDark ? 'text-[#E9E4D2]/60' : 'text-oven-black/60'
          }`}
        >
          Business Cadence
        </span>
      )}
    </a>
  );
}
