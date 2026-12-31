/**
 * @file Brand Logo component for Cadence shared across all frontend applications.
 */

import React from 'react';
import lightLogoUrl from '../assets/cadence-light-mode-logo.svg';
import darkLogoUrl from '../assets/cadence_dark_mode_logo_svg.svg';
import markUrl from '../assets/cadence-favicon.svg';
import withTagLogoUrl from '../assets/cadence_business_lockup_svg.svg';

export interface LogoProps {
  variant?: 'light' | 'dark';
  className?: string;
  showTagline?: boolean;
  /** `md` (default) is 40px tall; `lg` is 56px, for hero placements. */
  size?: 'md' | 'lg';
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
  size = 'md',
  to = '/',
}: LogoProps): React.ReactElement {
  const isDark = variant === 'dark';
  const isLight = variant === 'light';

  return (
    <a
      href={to}
      className={`inline-flex flex-col items-start group focus:outline-none focus-visible:ring-2 focus-visible:ring-verdigris rounded-md ${className}`}
      aria-label="Cadence Home"
    >
      <img
        src={showTagline && isLight ? withTagLogoUrl : isDark ? darkLogoUrl : lightLogoUrl}
        alt="Cadence"
        className={`${size === 'lg' ? 'h-14' : 'h-10'} w-auto rounded-md transition-transform group-hover:scale-[1.02]`}
      />
    </a>
  );
}

/** The mark and the name on one line, for the app's sidebar and phone top bar. Not a link. */
export function CadenceMark({ note }: { note?: string }): React.ReactElement {
  return (
    <div className="cd-brand">
      <img src={markUrl} alt="" />
      <div>
        <b>Cadence</b>
        {note && <span>{note}</span>}
      </div>
    </div>
  );
}
