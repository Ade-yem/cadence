/**
 * @file Full-viewport welcome splash shown before the owner dashboard is revealed (ODX-03).
 */

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CadenceMark } from '@repo/ui/component/Logo';
import { OrganisationMark } from '@repo/ui/kit';
import type { SplashPhase } from '../welcome-splash-controller';

export interface WelcomeSplashViewProps {
  phase: Exclude<SplashPhase, 'pending' | 'done'>;
  businessName: string;
  logoUrl?: string;
  onSkip: () => void;
  onFadeEnd: () => void;
}

/**
 * @description Presentational splash: business mark and name, with the Cadence mark at the foot.
 * Marks, text, and backdrop share one element so they fade out together.
 * @param {WelcomeSplashViewProps} props - Component props.
 * @returns {React.ReactElement} Splash overlay element.
 */
export function WelcomeSplashView({
  phase,
  businessName,
  logoUrl,
  onSkip,
  onFadeEnd,
}: WelcomeSplashViewProps): React.ReactElement {
  return (
    <div
      data-testid="welcome-splash"
      onClick={onSkip}
      onTransitionEnd={(event) => {
        if (event.target === event.currentTarget && event.propertyName === 'opacity') onFadeEnd();
      }}
      className={`cd-splash transition-opacity duration-500 ease-out motion-reduce:transition-none ${
        phase === 'leaving' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div>
        <OrganisationMark name={businessName} logoUrl={logoUrl} />
        <p className="cd-splash-name">{businessName}</p>
        <p role="status">Opening your workspace…</p>
        <i aria-hidden="true" />
      </div>
      <CadenceMark />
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
