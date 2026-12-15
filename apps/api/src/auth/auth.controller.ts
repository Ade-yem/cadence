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

    // Usernames are assigned to staff by their business owner, never chosen by
    // the account holder. Keep the plugin's self-service paths closed, and do
    // not expose an unauthenticated way to probe which usernames exist.
    if (requestPath === '/api/auth/is-username-available') {
      return res.status(404).json({
        code: 'NOT_FOUND',
        message: 'Not found',
      });
    }
    if (
      req.method === 'POST' &&
      (requestPath === '/api/auth/sign-up/email' ||
        requestPath === '/api/auth/update-user') &&
      body &&
      typeof body === 'object' &&
      ('username' in body || 'displayUsername' in body)
    ) {
      return res.status(400).json({
        code: 'USERNAME_NOT_SELF_ASSIGNABLE',
        message: 'Usernames are assigned by your business owner.',
      });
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
