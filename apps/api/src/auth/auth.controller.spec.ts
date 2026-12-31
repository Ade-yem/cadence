import { describe, expect, it, vi, beforeEach } from 'vitest';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import type { Request, Response } from 'express';

describe('AuthService duplicate sign-up handling & AuthController', () => {
  const mockSendVerificationEmail = vi.fn();
  const mockLimit = vi.fn();
  const mockWhere = vi.fn(() => ({ limit: mockLimit }));
  const mockFrom = vi.fn(() => ({ where: mockWhere }));
  const mockSelect = vi.fn(() => ({ from: mockFrom }));

  const mockDb = {
    select: mockSelect,
  } as unknown as ConstructorParameters<typeof AuthService>[1];

  const mockAuth = {
    api: {
      sendVerificationEmail: mockSendVerificationEmail,
    },
  } as unknown as ConstructorParameters<typeof AuthService>[0];

  let service: AuthService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuthService(mockAuth, mockDb);
  });

  it('returns null when no user exists for the given email', async () => {
    mockLimit.mockResolvedValueOnce([]);

    const result = await service.handleDuplicateSignUp(
      'NewUser@Example.com',
      'http://localhost:5173/',
    );

    expect(result).toBeNull();
    expect(mockSendVerificationEmail).not.toHaveBeenCalled();
  });

  it('returns 422 USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL when an existing user is already verified', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-1',
        email: 'verified@example.com',
        emailVerified: true,
      },
    ]);

    const result = await service.handleDuplicateSignUp(
      '  Verified@Example.com ',
      'http://localhost:5173/',
    );

    expect(result).toEqual({
      status: 422,
      code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
      message: 'An account with this email already exists. Please sign in.',
    });
    expect(mockSendVerificationEmail).not.toHaveBeenCalled();
  });

  it('resends verification email and returns 409 EMAIL_NOT_VERIFIED_RESENT when existing user is unverified', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-2',
        email: 'unverified@example.com',
        emailVerified: false,
      },
    ]);
    mockSendVerificationEmail.mockResolvedValueOnce({ status: true });

    const result = await service.handleDuplicateSignUp(
      'Unverified@Example.com',
      'http://localhost:5173/',
    );

    expect(mockSendVerificationEmail).toHaveBeenCalledTimes(1);
    expect(mockSendVerificationEmail).toHaveBeenCalledWith({
      body: {
        email: 'unverified@example.com',
        callbackURL: 'http://localhost:5173/',
      },
    });
    expect(result).toEqual({
      status: 409,
      code: 'EMAIL_NOT_VERIFIED_RESENT',
      message:
        'Your email address is not verified. A new verification email has been sent to your address.',
    });
  });

  it('intercepts POST /api/auth/sign-up/email in AuthController when duplicate user is found', async () => {
    mockLimit.mockResolvedValueOnce([
      {
        id: 'user-2',
        email: 'unverified@example.com',
        emailVerified: false,
      },
    ]);
    mockSendVerificationEmail.mockResolvedValueOnce({ status: true });

    const controller = new AuthController(service);
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const req = {
      method: 'POST',
      path: '/api/auth/sign-up/email',
      body: {
        email: 'unverified@example.com',
        callbackURL: 'http://localhost:5173/',
      },
    } as unknown as Request;
    const res = { status } as unknown as Response;

    await controller.handleAuth(req, res);

    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      code: 'EMAIL_NOT_VERIFIED_RESENT',
      message:
        'Your email address is not verified. A new verification email has been sent to your address.',
    });
  });
  describe('owner-assigned usernames', () => {
    function call(method: string, path: string, body: unknown) {
      const controller = new AuthController(service);
      const json = vi.fn();
      const status = vi.fn(() => ({ json }));
      const req = { method, path, body } as unknown as Request;
      const res = { status } as unknown as Response;
      return { run: () => controller.handleAuth(req, res), status, json };
    }

    it.each([
      ['/api/auth/sign-up/email', { email: 'a@b.co', username: 'baker' }],
      [
        '/api/auth/sign-up/email',
        { email: 'a@b.co', displayUsername: 'Baker' },
      ],
    ])('rejects a self-assigned username on %s', async (path, body) => {
      const { run, status, json } = call('POST', path, body);
      await run();
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'USERNAME_NOT_SELF_ASSIGNABLE' }),
      );
      expect(mockSendVerificationEmail).not.toHaveBeenCalled();
    });

    it.each([
      { name: 'Renamed' },
      { email: 'other@b.co' },
      { displayUsername: 'Baker' },
    ])('ADM-11.4: rejects blocked profile field on /api/auth/update-user: %o', async (body) => {
      const { run, status, json } = call('POST', '/api/auth/update-user', body);
      await run();
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'PROFILE_FIELD_NOT_EDITABLE' }),
      );
    });

    it('does not expose username availability to unauthenticated callers', async () => {
      const { run, status } = call(
        'GET',
        '/api/auth/is-username-available',
        undefined,
      );
      await run();
      expect(status).toHaveBeenCalledWith(404);
    });
  });
});
