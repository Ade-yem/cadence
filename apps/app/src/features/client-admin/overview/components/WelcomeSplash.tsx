/**
 * @file Full-viewport welcome splash shown before the owner dashboard is revealed (ODX-03).
 */

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { BusinessMark } from './BusinessMark';
import { BUSINESS_NAME_PLACEHOLDER } from '../../business-identity';
import type { SplashPhase } from '../welcome-splash-controller';

export interface WelcomeSplashViewProps {
  phase: Exclude<SplashPhase, 'pending' | 'done'>;
  businessName: string;
  logoUrl?: string;
  greeting: string;
  onSkip: () => void;
  onFadeEnd: () => void;
}

/**
 * @description Presentational splash: business mark with the welcome message beneath it.
 * Logo, message, and backdrop share one element so they fade out together.
 * @param {WelcomeSplashViewProps} props - Component props.
 * @returns {React.ReactElement} Splash overlay element.
 */
export function WelcomeSplashView({
  phase,
  businessName,
  logoUrl,
  greeting,
  onSkip,
  onFadeEnd,
}: WelcomeSplashViewProps): React.ReactElement {
  const welcomeLine =
    businessName === BUSINESS_NAME_PLACEHOLDER
      ? 'Welcome to your workspace'
      : `Welcome to ${businessName}`;

  return (
    <div
      data-testid="welcome-splash"
      onClick={onSkip}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'opacity') onFadeEnd();
      }}
      className={`fixed inset-0 z-[60] grid place-items-center bg-flour font-sans cursor-default transition-opacity duration-500 ease-out motion-reduce:transition-none ${
        phase === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center text-center px-6">
        <BusinessMark name={businessName} logoUrl={logoUrl} size="lg" announce />
        <div role="status" aria-live="polite" className="mt-6">
          <p className="text-sm font-medium text-oven-black/60">{greeting}</p>
          <p className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-oven-black">
            {welcomeLine}
          </p>
        </div>
      </div>
    </div>
  );
}

export interface WelcomeSplashProps extends Omit<WelcomeSplashViewProps, 'phase'> {
  phase: SplashPhase;
}

/**
 * @description Portals the splash to `document.body` while it is visible or fading,
 * and lets Escape skip straight to the fade.
 * @param {WelcomeSplashProps} props - Component props.
 * @returns {React.ReactElement | null} Portal or null.
 */
export function WelcomeSplash({
  phase,
  onSkip,
  ...rest
}: WelcomeSplashProps): React.ReactElement | null {
  const active = phase === 'visible' || phase === 'leaving';

  useEffect(() => {
    if (phase !== 'visible') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onSkip();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, onSkip]);

  if (!active || typeof document === 'undefined') return null;
  return createPortal(<WelcomeSplashView phase={phase} onSkip={onSkip} {...rest} />, document.body);
}
