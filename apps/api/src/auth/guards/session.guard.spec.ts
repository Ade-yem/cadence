import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AuthService } from '../auth.service.js';
import { SessionGuard } from './session.guard.js';

function createHttpContext(headers: Record<string, string> = {}) {
  const request: {
    headers: Record<string, string>;
    session?: unknown;
    user?: unknown;
  } = { headers };

  const context = {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { context, request };
}

describe('SessionGuard', () => {
  it('TEST-AUTH-BE-001: rejects unauthenticated requests with 401 AUTH_REQUIRED', async () => {
    const getSession = vi.fn().mockResolvedValue(null);
    const guard = new SessionGuard({
      auth: { api: { getSession } },
    } as unknown as AuthService);
    const { context } = createHttpContext();

    await expect(guard.canActivate(context)).rejects.toThrow(
      UnauthorizedException,
    );

    try {
      await guard.canActivate(context);
    } catch (error) {
      expect(error).toBeInstanceOf(UnauthorizedException);
      expect((error as UnauthorizedException).getResponse()).toMatchObject({
        code: 'AUTH_REQUIRED',
      });
    }
  });

  it('TEST-AUTH-BE-002: attaches session and user to request when session is valid', async () => {
    const mockSession = { id: 'sess-1', userId: 'user-1' };
    const mockUser = {
      id: 'user-1',
      email: 'baker@cadence.test',
      name: 'Baker',
    };
    const getSession = vi.fn().mockResolvedValue({
      session: mockSession,
      user: mockUser,
    });
    const guard = new SessionGuard({
      auth: { api: { getSession } },
    } as unknown as AuthService);
    const { context, request } = createHttpContext({
      cookie: 'better-auth.session_token=valid-token',
    });

    const allowed = await guard.canActivate(context);

    expect(allowed).toBe(true);
    expect(request.session).toEqual(mockSession);
    expect(request.user).toEqual(mockUser);
    expect(getSession).toHaveBeenCalledTimes(1);
  });
});
