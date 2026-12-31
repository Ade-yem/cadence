import { All, Controller, Optional, Req, Res } from '@nestjs/common';
import { toNodeHandler } from 'better-auth/node';
import type { Request, Response } from 'express';
import { TenantsService } from '../tenants/tenants.service.js';
import { AuthService } from './auth.service.js';

/**
 * NestJS controller forwarding `/api/auth/*` requests to Better Auth,
 * while intercepting duplicate sign-up attempts and onboarding new business owners.
 */
@Controller('api/auth')
export class AuthController {
  private nodeHandler: (req: Request, res: Response) => Promise<unknown>;

  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly tenantsService?: TenantsService,
  ) {
    this.nodeHandler = toNodeHandler(this.authService.auth);
  }

  /**
   * Handles all Better Auth HTTP routes and intercepts `POST /api/auth/sign-up/email`
   * to differentiate between unverified and already-verified existing accounts,
   * enforce business name uniqueness, and onboard the owner's business on sign-up.
   *
   * @param req - Incoming Express request.
   * @param res - Outgoing Express response.
   * @returns Response from duplicate sign-up handling or Better Auth node handler.
   */
  @All('{*path}')
  async handleAuth(@Req() req: Request, @Res() res: Response) {
    const requestPath = req.path || req.originalUrl?.split('?')[0] || '';
    const body = req.body as Record<string, unknown> | undefined;
    const isEmailSignUp =
      req.method === 'POST' && requestPath === '/api/auth/sign-up/email';

    // Usernames are assigned at sign-up/invitation, never self-assigned during sign-up.
    // Keep the plugin's availability check closed to avoid username enumeration.
    if (requestPath === '/api/auth/is-username-available') {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Not found',
      });
    }
    if (
      req.method === 'POST' &&
      requestPath === '/api/auth/sign-up/email' &&
      body &&
      typeof body === 'object' &&
      ('username' in body || 'displayUsername' in body)
    ) {
      return res.status(400).json({
        code: 'USERNAME_NOT_SELF_ASSIGNABLE',
        message: 'Usernames are assigned by your business owner.',
      });
    }

    // ADM-11.1 & ADM-11.4: update-user permits only username changes for the signed-in user.
    if (
      req.method === 'POST' &&
      requestPath === '/api/auth/update-user' &&
      body &&
      typeof body === 'object'
    ) {
      const blocked = ['name', 'email', 'image', 'displayUsername'].filter(
        (key) => key in body && body[key] !== undefined,
      );
      if (blocked.length > 0) {
        return res.status(400).json({
          code: 'PROFILE_FIELD_NOT_EDITABLE',
          message: `You cannot change your ${blocked.join(', ')}.`,
        });
      }
    }

    // ADM-11.3: change-password requires at least 10 characters and always revokes other sessions.
    if (
      req.method === 'POST' &&
      requestPath === '/api/auth/change-password' &&
      body &&
      typeof body === 'object'
    ) {
      if (
        typeof body.newPassword === 'string' &&
        body.newPassword.length < 10
      ) {
        return res.status(400).json({
          code: 'PASSWORD_TOO_SHORT',
          message: 'Password must be at least 10 characters.',
        });
      }
      body.revokeOtherSessions = true;
    }

    if (
      isEmailSignUp &&
      typeof body?.email === 'string' &&
      body.email.trim().length > 0
    ) {
      const callbackURL =
        typeof body.callbackURL === 'string' ? body.callbackURL : undefined;
      const duplicateResult = await this.authService.handleDuplicateSignUp(
        body.email,
        callbackURL,
      );

      if (duplicateResult) {
        return res.status(duplicateResult.status).json({
          code: duplicateResult.code,
          message: duplicateResult.message,
        });
      }

      const businessName =
        typeof body.businessName === 'string' ? body.businessName.trim() : '';

      if (businessName && this.tenantsService) {
        const available =
          await this.tenantsService.isBusinessNameAvailable(businessName);
        if (!available) {
          return res.status(409).json({
            code: 'BUSINESS_NAME_TAKEN',
            message:
              'A business with this name already exists. Please choose another.',
          });
        }
      }

      const result = await this.nodeHandler(req, res);

      if (
        businessName &&
        this.tenantsService &&
        res.statusCode >= 200 &&
        res.statusCode < 300
      ) {
        const createdUser = await this.authService.findUserByEmail(body.email);
        if (createdUser) {
          await this.tenantsService.onboardTenant({
            tenantName: businessName,
            actorAuthUserId: createdUser.id,
            userEmail: createdUser.email,
            userName: createdUser.name,
          });
        }
      }

      return result;
    }

    return this.nodeHandler(req, res);
  }
}
