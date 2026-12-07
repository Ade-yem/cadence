/**
 * @file React binding for the welcome splash controller (ODX-03).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createWelcomeSplashController,
  type SplashPhase,
  type WelcomeSplashController,
} from './welcome-splash-controller';

function safeSessionStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

/**
 * @description Runs the welcome splash once per browser session per tenant while `enabled`.
 * @param {{ tenantId: string; enabled: boolean }} input - Tenant scope and readiness.
 * @returns {{ phase: SplashPhase; skip: () => void; finishFade: () => void }} Splash state and actions.
 */
export function useWelcomeSplash({ tenantId, enabled }: { tenantId: string; enabled: boolean }): {
  phase: SplashPhase;
  skip: () => void;
  finishFade: () => void;
} {
  const [phase, setPhase] = useState<SplashPhase>('pending');
  const controllerRef = useRef<WelcomeSplashController | null>(null);

  useEffect(() => {
    if (!enabled || !tenantId) return;
    const controller = createWelcomeSplashController({
      tenantId,
      storage: safeSessionStorage(),
      prefersReducedMotion: prefersReducedMotion(),
      onChange: setPhase,
    });
    controllerRef.current = controller;
    controller.start();
    return () => {
      controller.dispose();
      controllerRef.current = null;
      setPhase((current) => (current === 'done' ? current : 'pending'));
    };
  }, [tenantId, enabled]);

  const skip = useCallback(() => controllerRef.current?.skip(), []);
  const finishFade = useCallback(() => controllerRef.current?.finishFade(), []);

  return { phase, skip, finishFade };
}
