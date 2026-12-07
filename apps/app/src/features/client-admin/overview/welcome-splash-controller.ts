/**
 * @file Framework-free state machine for the owner dashboard welcome splash.
 *
 * pending ─start()─► visible ─(hold elapsed | skip())─► leaving ─(fade elapsed | finishFade())─► done
 *              └─ already shown this session ─────────────────────────────────────────────────► done
 */

export type SplashPhase = 'pending' | 'visible' | 'leaving' | 'done';

export const WELCOME_SPLASH_HOLD_MS = 2500;
export const WELCOME_SPLASH_FADE_MS = 500;

/**
 * @description Builds the per-tenant `sessionStorage` key marking the splash as shown.
 * @param {string} tenantId - Active tenant ID.
 * @returns {string} Storage key.
 */
export function welcomeSplashStorageKey(tenantId: string): string {
  return `cadence:welcome-shown:${tenantId}`;
}

export interface WelcomeSplashControllerOptions {
  tenantId: string;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  onChange: (phase: SplashPhase) => void;
  holdMs?: number;
  fadeMs?: number;
  prefersReducedMotion?: boolean;
}

export interface WelcomeSplashController {
  start: () => void;
  skip: () => void;
  finishFade: () => void;
  dispose: () => void;
  getPhase: () => SplashPhase;
}

/**
 * @description Creates a splash controller. The "shown" marker is written when the splash
 * starts leaving, so a React StrictMode remount does not suppress the first showing.
 * @param {WelcomeSplashControllerOptions} options - Controller options.
 * @returns {WelcomeSplashController} Controller instance.
 */
export function createWelcomeSplashController(
  options: WelcomeSplashControllerOptions
): WelcomeSplashController {
  const holdMs = options.holdMs ?? WELCOME_SPLASH_HOLD_MS;
  const fadeMs = options.prefersReducedMotion ? 0 : (options.fadeMs ?? WELCOME_SPLASH_FADE_MS);
  const key = welcomeSplashStorageKey(options.tenantId);
  let phase: SplashPhase = 'pending';
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const setPhase = (next: SplashPhase) => {
    if (disposed || phase === next) return;
    phase = next;
    options.onChange(next);
  };

  const alreadyShown = (): boolean => {
    try {
      return options.storage?.getItem(key) === '1';
    } catch {
      return false;
    }
  };

  const markShown = () => {
    try {
      options.storage?.setItem(key, '1');
    } catch {
      /* Without storage the splash simply shows once per page load. */
    }
  };

  const finish = () => {
    clearTimer();
    setPhase('done');
  };

  const leave = () => {
    if (phase !== 'visible') return;
    clearTimer();
    markShown();
    setPhase('leaving');
    if (fadeMs <= 0) {
      finish();
      return;
    }
    timer = setTimeout(finish, fadeMs);
  };

  return {
    start() {
      if (disposed || phase !== 'pending') return;
      if (alreadyShown()) {
        setPhase('done');
        return;
      }
      setPhase('visible');
      timer = setTimeout(leave, holdMs);
    },
    skip: leave,
    finishFade() {
      if (phase === 'leaving') finish();
    },
    dispose() {
      clearTimer();
      disposed = true;
    },
    getPhase: () => phase,
  };
}
