/**
 * @file Unit tests for the welcome splash state machine (ODX-03).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createWelcomeSplashController,
  welcomeSplashStorageKey,
  type SplashPhase,
} from '../welcome-splash-controller';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

function setup(opts: Partial<Parameters<typeof createWelcomeSplashController>[0]> = {}) {
  const phases: SplashPhase[] = [];
  const storage = memoryStorage();
  const controller = createWelcomeSplashController({
    tenantId: 'tenant-a',
    storage,
    onChange: (p) => phases.push(p),
    ...opts,
  });
  return { controller, phases, storage };
}

describe('welcome splash controller', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('TEST-ODX-SPL-001: stays pending until started', () => {
    const { controller, storage } = setup();
    vi.advanceTimersByTime(10_000);
    expect(controller.getPhase()).toBe('pending');
    expect(storage.map.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('TEST-ODX-SPL-002: holds fully visible for 2500 ms', () => {
    const { controller } = setup();
    controller.start();
    expect(controller.getPhase()).toBe('visible');
    vi.advanceTimersByTime(2499);
    expect(controller.getPhase()).toBe('visible');
    vi.advanceTimersByTime(1);
    expect(controller.getPhase()).toBe('leaving');
  });

  it('TEST-ODX-SPL-003: fades out over 500 ms then finishes', () => {
    const { controller, phases } = setup();
    controller.start();
    vi.advanceTimersByTime(2500);
    vi.advanceTimersByTime(499);
    expect(controller.getPhase()).toBe('leaving');
    vi.advanceTimersByTime(1);
    expect(controller.getPhase()).toBe('done');
    expect(phases).toEqual(['visible', 'leaving', 'done']);
  });

  it('TEST-ODX-SPL-004: records the session marker once the splash starts leaving', () => {
    const { controller, storage } = setup();
    controller.start();
    expect(storage.map.get(welcomeSplashStorageKey('tenant-a'))).toBeUndefined();
    vi.advanceTimersByTime(2500);
    expect(storage.map.get(welcomeSplashStorageKey('tenant-a'))).toBe('1');
  });

  it('TEST-ODX-SPL-005: skips straight to done when already shown this session', () => {
    const storage = memoryStorage({ [welcomeSplashStorageKey('tenant-a')]: '1' });
    const { controller, phases } = setup({ storage });
    controller.start();
    expect(controller.getPhase()).toBe('done');
    expect(phases).toEqual(['done']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('TEST-ODX-SPL-006: keys the marker per tenant', () => {
    const storage = memoryStorage({ [welcomeSplashStorageKey('tenant-a')]: '1' });
    const { controller } = setup({ storage, tenantId: 'tenant-b' });
    controller.start();
    expect(controller.getPhase()).toBe('visible');
  });

  it('TEST-ODX-SPL-007: skip() jumps to the fade and is idempotent', () => {
    const { controller, phases } = setup();
    controller.start();
    controller.skip();
    expect(controller.getPhase()).toBe('leaving');
    controller.skip();
    expect(phases).toEqual(['visible', 'leaving']);
    vi.advanceTimersByTime(500);
    expect(controller.getPhase()).toBe('done');
  });

  it('finishFade() completes early when the CSS transition ends', () => {
    const { controller } = setup();
    controller.start();
    controller.skip();
    controller.finishFade();
    expect(controller.getPhase()).toBe('done');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('TEST-ODX-SPL-008: keeps the hold but drops the fade for reduced motion', () => {
    const { controller } = setup({ prefersReducedMotion: true });
    controller.start();
    vi.advanceTimersByTime(2499);
    expect(controller.getPhase()).toBe('visible');
    vi.advanceTimersByTime(1);
    expect(controller.getPhase()).toBe('done');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('TEST-ODX-SPL-009: survives storage failures', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const { controller } = setup({ storage });
    expect(() => controller.start()).not.toThrow();
    expect(controller.getPhase()).toBe('visible');
    expect(() => vi.advanceTimersByTime(3000)).not.toThrow();
    expect(controller.getPhase()).toBe('done');
  });

  it('also works without any storage', () => {
    const { controller } = setup({ storage: null });
    controller.start();
    expect(controller.getPhase()).toBe('visible');
  });

  it('TEST-ODX-SPL-010: dispose() clears timers and stops notifications', () => {
    const { controller, phases } = setup();
    controller.start();
    controller.dispose();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(phases).toEqual(['visible']);
  });
});
