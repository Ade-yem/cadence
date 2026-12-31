import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { BASE_ROLE_KEYS, ERROR_CODES } from '@repo/shared';
import type { ActorContext } from '../auth/actor-context.js';

/**
 * Only Reception takes orders. Owners and managers keep `orders:create` in their
 * grants because they may only assign roles whose permissions they hold themselves.
 */
@Injectable()
export class ReceptionOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { actorContext } = context
      .switchToHttp()
      .getRequest<{ actorContext?: ActorContext }>();
    if (actorContext?.baseRoleKey !== BASE_ROLE_KEYS.RECEPTIONIST)
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'Only Reception can create orders.',
      });
    return true;
  }
}
