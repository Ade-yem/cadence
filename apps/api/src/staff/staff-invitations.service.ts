import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  BASE_ROLE_KEYS,
  ERROR_CODES,
  type InvitationPreviewDto,
  type OffsetPage,
  type StaffInvitationDto,
  type StaffInvitationStatus,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  inArray,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { ActorContext } from '../auth/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import { IdempotencyService } from '../common/idempotency/idempotency.service.js';
import {
  MailService,
  type MailDeliveryStatus,
} from '../common/mail/mail.service.js';
import {
  normalizeOffsetPagination,
  paginate,
} from '../common/pagination/index.js';
import type { EnvironmentVariables } from '../config/environment.js';
import { extractRows, type Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import { EntitlementService } from '../subscriptions/entitlement.service.js';
import { StaffService } from './staff.service.js';
import type {
  CreateStaffInvitationDto,
  ListInvitationsQueryDto,
} from './dto/staff-invitation.dto.js';

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESEND_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_RESENDS_PER_WINDOW = 5;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function generateToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const first = local.charAt(0) || '*';
  return `${first}***@${domain}`;
}

function deriveStatus(
  status: string,
  expiresAt: Date,
  now = new Date(),
): StaffInvitationStatus {
  if (status === 'PENDING' && expiresAt.getTime() <= now.getTime()) {
    return 'EXPIRED';
  }
  return status as StaffInvitationStatus;
}

function toInvitationDto(
  row: typeof schema.staffInvitations.$inferSelect,
  delivery?: MailDeliveryStatus,
): StaffInvitationDto {
  const dto: StaffInvitationDto = {
    id: row.id,
    tenantId: row.tenantId,
    email: row.email,
    displayName: row.displayName,
    username: row.username ?? null,
    roleKey: row.roleKey,
    branchIds: row.branchIds,
    departmentIds: row.departmentIds,
    status: deriveStatus(row.status, row.expiresAt),
    expiresAt: row.expiresAt.toISOString(),
    resendCount: row.resendCount,
    lastSentAt: row.lastSentAt ? row.lastSentAt.toISOString() : null,
    invitedByMembershipId: row.invitedByMembershipId,
    acceptedMembershipId: row.acceptedMembershipId ?? null,
    acceptedAt: row.acceptedAt ? row.acceptedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (delivery !== undefined) {
    dto.delivery = delivery;
  }
  return dto;
}

/**
 * Service managing the staff email invitation lifecycle: creation, listing,
 * token rotation / resending, revocation, public preview, and atomic acceptance.
 */
@Injectable()
export class StaffInvitationsService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly staffService: StaffService,
    private readonly entitlementService: EntitlementService,
    private readonly mailService: MailService,
    private readonly auditService: AuditService,
    private readonly idempotencyService: IdempotencyService,
    private readonly configService: ConfigService<EnvironmentVariables, true>,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  private withTenant<T>(
    tenantId: string,
    fn: (client: Database) => Promise<T>,
  ): Promise<T> {
    if (this.tenantDb) {
      return this.tenantDb.withTenantTransaction(tenantId, (tx) =>
        fn(tx as unknown as Database),
      );
    }
    return fn(this.db);
  }

  private getFrontendBaseUrl(): string {
    const origins = this.configService.get('TRUSTED_ORIGINS', { infer: true });
    return (Array.isArray(origins) && origins[0]) || 'http://localhost:5173';
  }

  private async sendInviteEmail(
    email: string,
    displayName: string,
    tenantName: string,
    token: string,
    username?: string | null,
  ): Promise<MailDeliveryStatus> {
    const acceptUrl = `${this.getFrontendBaseUrl().replace(/\/$/, '')}/invitations/accept?token=${encodeURIComponent(token)}`;
    return this.mailService.send({
      to: email,
      subject: `You're invited to join ${tenantName} on Cadence`,
      html: `<p>Hello ${displayName},</p><p>You have been invited to join <strong>${tenantName}</strong> on Cadence. Open the link below to set your password. It works for 7 days.</p>${username ? `<p>You can log in with your email or the username <strong>${username}</strong>.</p>` : ''}<p><a href="${acceptUrl}">Join ${tenantName}</a></p>`,
    });
  }

  private async validateScopes(
    client: Database,
    tenantId: string,
    branchIds: string[],
    departmentIds: string[],
    actor?: ActorContext,
  ): Promise<{ branchIds: string[]; departmentIds: string[] }> {
    const uniqueBranches = [...new Set(branchIds)];
    const uniqueDepts = [...new Set(departmentIds)];

    if (actor && actor.baseRoleKey !== BASE_ROLE_KEYS.OWNER) {
      for (const bId of uniqueBranches) {
        if (!actor.branchIds.includes(bId)) {
          throw new ForbiddenException({
            code: ERROR_CODES.SCOPE_FORBIDDEN,
            message: 'Branch scope exceeds actor authorized branches.',
            requestId: actor.requestId,
          });
        }
      }
      for (const dId of uniqueDepts) {
        if (!actor.departmentIds.includes(dId)) {
          throw new ForbiddenException({
            code: ERROR_CODES.SCOPE_FORBIDDEN,
            message: 'Department scope exceeds actor authorized departments.',
            requestId: actor.requestId,
          });
        }
      }
    }

    if (uniqueBranches.length > 0) {
      const foundBranches = await client
        .select({
          id: schema.branches.id,
          status: schema.branches.status,
        })
        .from(schema.branches)
        .where(
          and(
            eq(schema.branches.tenantId, tenantId),
            inArray(schema.branches.id, uniqueBranches),
          ),
        );
      if (foundBranches.length !== uniqueBranches.length) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_FAILED,
          message: 'One or more branches were not found in the tenant.',
        });
      }
      if (foundBranches.some((b) => b.status !== 'ACTIVE')) {
        throw new ConflictException({
          code: ERROR_CODES.INVALID_STATUS_TRANSITION,
          message: 'Cannot assign an inactive branch.',
        });
      }
    }

    if (uniqueDepts.length > 0) {
      const foundDepts = await client
        .select({
          id: schema.departments.id,
          status: schema.departments.status,
        })
        .from(schema.departments)
        .where(
          and(
            eq(schema.departments.tenantId, tenantId),
            inArray(schema.departments.id, uniqueDepts),
          ),
        );
      if (foundDepts.length !== uniqueDepts.length) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_FAILED,
          message: 'One or more departments were not found in the tenant.',
        });
      }
      if (foundDepts.some((d) => d.status !== 'ACTIVE')) {
        throw new ConflictException({
          code: ERROR_CODES.INVALID_STATUS_TRANSITION,
          message: 'Cannot assign an inactive department.',
        });
      }
    }

    return { branchIds: uniqueBranches, departmentIds: uniqueDepts };
  }

  /**
   * Creates a new staff invitation, enforces role/scope/capacity invariants,
   * and dispatches an invitation email via `MailService`.
   */
  async create(
    actor: ActorContext,
    dto: CreateStaffInvitationDto,
    idempotencyKey?: string,
  ): Promise<StaffInvitationDto> {
    this.idempotencyService.validateKey(idempotencyKey ?? '');
    const email = dto.email.trim().toLowerCase();

    const fingerprint = this.idempotencyService.computeFingerprint({
      method: 'POST',
      path: '/api/v1/staff',
      body: {
        email,
        displayName: dto.displayName.trim(),
        ...(dto.username ? { username: dto.username } : {}),
        roleKey: dto.roleKey,
        branchIds: [...dto.branchIds].sort(),
        departmentIds: [...dto.departmentIds].sort(),
      },
    });

    const outcome = await this.idempotencyService.runInIdempotentTx(
      {
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        idempotencyKey: idempotencyKey!,
        operation: 'staff:invitation:create',
        fingerprint,
      },
      async (tx) => {
        const client = tx as unknown as Database;
        // 1. Check if email already belongs to a member of this tenant
        const [existingMember] = await client
          .select({ id: schema.tenantMemberships.id })
          .from(schema.tenantMemberships)
          .innerJoin(
            schema.user,
            eq(schema.user.id, schema.tenantMemberships.authUserId),
          )
          .where(
            and(
              eq(schema.tenantMemberships.tenantId, actor.tenantId),
              sql`lower(${schema.user.email}) = ${email}`,
              inArray(schema.tenantMemberships.status, ['ACTIVE', 'INVITED']),
            ),
          )
          .limit(1);

        if (existingMember) {
          throw new ConflictException({
            code: ERROR_CODES.ALREADY_MEMBER,
            message: 'A staff member with this email already exists.',
            requestId: actor.requestId,
          });
        }

        // 2. Check existing pending invite
        const [existingPending] = await client
          .select({ id: schema.staffInvitations.id })
          .from(schema.staffInvitations)
          .where(
            and(
              eq(schema.staffInvitations.tenantId, actor.tenantId),
              eq(schema.staffInvitations.email, email),
              eq(schema.staffInvitations.status, 'PENDING'),
            ),
          )
          .limit(1);

        if (existingPending) {
          throw new ConflictException({
            code: ERROR_CODES.CONFLICT,
            message: 'A pending invitation already exists for this email.',
            requestId: actor.requestId,
            details: { invitationId: existingPending.id },
          });
        }

        // 2b. A username must be free: not held by another account and not
        // reserved by another pending invitation (enforced again by the index).
        if (dto.username) {
          const [holder] = await client
            .select({ email: schema.user.email })
            .from(schema.user)
            .where(sql`lower(${schema.user.username}) = ${dto.username}`)
            .limit(1);
          if (holder && holder.email.trim().toLowerCase() !== email) {
            throw new ConflictException({
              code: ERROR_CODES.CONFLICT,
              message: 'This username is already taken.',
              requestId: actor.requestId,
            });
          }
        }

        // 3. Validate role assignment and scopes
        await this.staffService.assertCanAssignRole(
          actor.tenantId,
          dto.roleKey,
          email,
          actor,
          client,
        );

        const [roleRow] = await client
          .select({ status: schema.tenantRoles.status })
          .from(schema.tenantRoles)
          .where(
            and(
              eq(schema.tenantRoles.tenantId, actor.tenantId),
              eq(schema.tenantRoles.code, dto.roleKey),
            ),
          )
          .limit(1);

        if (!roleRow || roleRow.status !== 'ACTIVE') {
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_FAILED,
            message: 'Assigned role is not active in this tenant.',
            requestId: actor.requestId,
          });
        }

        const scopes = await this.validateScopes(
          client,
          actor.tenantId,
          dto.branchIds,
          dto.departmentIds,
          actor,
        );

        // 4. Enforce plan staff capacity under tenant lock
        await this.entitlementService.assertCapacity(
          actor.tenantId,
          'staff',
          client,
        );

        const [tenantRow] = await client
          .select({ name: schema.tenants.name })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, actor.tenantId))
          .limit(1);

        const { token, tokenHash } = generateToken();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + INVITATION_TTL_MS);

        let inserted: typeof schema.staffInvitations.$inferSelect;
        try {
          // A unique conflict rolls back only this insert so the winner can be read.
          const [row] = await tx.transaction((savepoint) =>
            savepoint
              .insert(schema.staffInvitations)
              .values({
                tenantId: actor.tenantId,
                email,
                displayName: dto.displayName.trim(),
                username: dto.username ?? null,
                roleKey: dto.roleKey,
                branchIds: scopes.branchIds,
                departmentIds: scopes.departmentIds,
                tokenHash,
                status: 'PENDING',
                expiresAt,
                resendCount: 0,
                lastSentAt: now,
                invitedByMembershipId: actor.membershipId,
              })
              .returning(),
          );
          inserted = row!;
        } catch (err: unknown) {
          const pgError = ((err as { cause?: unknown })?.cause ?? err) as {
            code?: string;
            constraint?: string;
          };
          const pgCode = pgError?.code;
          if (
            pgCode === '23505' &&
            pgError.constraint === 'staff_invitations_pending_username_unique'
          ) {
            throw new ConflictException({
              code: ERROR_CODES.CONFLICT,
              message: 'This username is already taken.',
              requestId: actor.requestId,
            });
          }
          if (pgCode === '23505') {
            const [winner] = await client
              .select({ id: schema.staffInvitations.id })
              .from(schema.staffInvitations)
              .where(
                and(
                  eq(schema.staffInvitations.tenantId, actor.tenantId),
                  eq(schema.staffInvitations.email, email),
                  eq(schema.staffInvitations.status, 'PENDING'),
                ),
              )
              .limit(1);
            throw new ConflictException({
              code: ERROR_CODES.CONFLICT,
              message: 'A pending invitation already exists for this email.',
              requestId: actor.requestId,
              details: { invitationId: winner?.id ?? null },
            });
          }
          throw err;
        }

        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'staff:invitation:create',
          subjectType: 'staff_invitation',
          subjectId: inserted.id,
          requestId: actor.requestId,
          summary: {
            roleKey: inserted.roleKey,
            branchCount: inserted.branchIds.length,
            departmentCount: inserted.departmentIds.length,
          },
        });

        const delivery = await this.sendInviteEmail(
          email,
          inserted.displayName,
          tenantRow?.name ?? 'Cadence',
          token,
          inserted.username,
        );

        return { status: 202, body: toInvitationDto(inserted, delivery) };
      },
    );

    return outcome.body;
  }

  /**
   * Lists tenant staff invitations with offset pagination and derived `EXPIRED` status filter.
   */
  async list(
    tenantId: string,
    query: ListInvitationsQueryDto,
  ): Promise<OffsetPage<StaffInvitationDto>> {
    const norm = normalizeOffsetPagination(query, [
      'createdAt',
      'email',
      'expiresAt',
    ]);

    return this.withTenant(tenantId, async (client) => {
      const conditions: SQL[] = [
        eq(schema.staffInvitations.tenantId, tenantId),
      ];

      if (norm.status === 'PENDING') {
        conditions.push(eq(schema.staffInvitations.status, 'PENDING'));
        conditions.push(gt(schema.staffInvitations.expiresAt, sql`now()`));
      } else if (norm.status === 'EXPIRED') {
        conditions.push(eq(schema.staffInvitations.status, 'PENDING'));
        conditions.push(lte(schema.staffInvitations.expiresAt, sql`now()`));
      } else if (norm.status === 'ACCEPTED' || norm.status === 'REVOKED') {
        conditions.push(eq(schema.staffInvitations.status, norm.status));
      }

      if (norm.search) {
        const pattern = `%${norm.search}%`;
        conditions.push(
          sql`(${schema.staffInvitations.email} ILIKE ${pattern} OR ${schema.staffInvitations.displayName} ILIKE ${pattern})`,
        );
      }

      const whereClause = and(...conditions);
      const sortCol =
        norm.sort === 'email'
          ? schema.staffInvitations.email
          : norm.sort === 'expiresAt'
            ? schema.staffInvitations.expiresAt
            : schema.staffInvitations.createdAt;
      const orderFn = norm.order === 'asc' ? asc : desc;

      return paginate(
        async () => {
          const rows = await client
            .select()
            .from(schema.staffInvitations)
            .where(whereClause)
            .orderBy(orderFn(sortCol), orderFn(schema.staffInvitations.id))
            .limit(norm.pageSize)
            .offset(norm.offset);
          return rows.map((r) => toInvitationDto(r));
        },
        async () => {
          const [row] = await client
            .select({ value: count() })
            .from(schema.staffInvitations)
            .where(whereClause);
          return Number(row?.value ?? 0);
        },
        norm.page,
        norm.pageSize,
      );
    });
  }

  /**
   * Rotates the invitation token, extends expiry, enforces the 5/24h resend limit, and resends.
   */
  async resend(
    actor: ActorContext,
    invitationId: string,
    idempotencyKey?: string,
  ): Promise<StaffInvitationDto> {
    this.idempotencyService.validateKey(idempotencyKey ?? '');

    const fingerprint = this.idempotencyService.computeFingerprint({
      method: 'POST',
      path: `/api/v1/staff/invitations/${invitationId}/resend`,
      body: { invitationId },
    });

    const outcome = await this.idempotencyService.runInIdempotentTx(
      {
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        idempotencyKey: idempotencyKey!,
        operation: 'staff:invitation:resend',
        fingerprint,
      },
      async (tx) => {
        const client = tx as unknown as Database;
        const lockRes = await client.execute(sql`
          SELECT id FROM public.staff_invitations
          WHERE id = ${invitationId} AND tenant_id = ${actor.tenantId}
          FOR UPDATE
        `);
        if (extractRows(lockRes).length === 0) {
          throw new NotFoundException({
            code: ERROR_CODES.RESOURCE_NOT_FOUND,
            message: 'Invitation not found.',
            requestId: actor.requestId,
          });
        }

        const [current] = await client
          .select()
          .from(schema.staffInvitations)
          .where(
            and(
              eq(schema.staffInvitations.id, invitationId),
              eq(schema.staffInvitations.tenantId, actor.tenantId),
            ),
          )
          .limit(1);

        if (!current || current.status !== 'PENDING') {
          throw new ConflictException({
            code: ERROR_CODES.INVALID_STATUS_TRANSITION,
            message: 'Only pending invitations can be resent.',
            requestId: actor.requestId,
          });
        }

        const now = new Date();
        const withinWindow =
          current.lastSentAt &&
          now.getTime() - current.lastSentAt.getTime() < RESEND_WINDOW_MS;
        const nextCount = withinWindow ? current.resendCount + 1 : 1;

        if (withinWindow && current.resendCount >= MAX_RESENDS_PER_WINDOW) {
          throw new HttpException(
            {
              code: ERROR_CODES.RATE_LIMITED,
              message: 'Maximum invitation resend limit reached for 24 hours.',
              requestId: actor.requestId,
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }

        const { token, tokenHash } = generateToken();
        const nextExpiresAt = new Date(now.getTime() + INVITATION_TTL_MS);

        const [updated] = await client
          .update(schema.staffInvitations)
          .set({
            tokenHash,
            expiresAt: nextExpiresAt,
            resendCount: nextCount,
            lastSentAt: now,
            updatedAt: now,
          })
          .where(eq(schema.staffInvitations.id, invitationId))
          .returning();

        const [tenantRow] = await client
          .select({ name: schema.tenants.name })
          .from(schema.tenants)
          .where(eq(schema.tenants.id, actor.tenantId))
          .limit(1);

        await this.auditService.log({
          tenantId: actor.tenantId,
          actorAuthUserId: actor.authUserId,
          actorMembershipId: actor.membershipId,
          action: 'staff:invitation:resend',
          subjectType: 'staff_invitation',
          subjectId: invitationId,
          requestId: actor.requestId,
          summary: {
            roleKey: updated!.roleKey,
            branchCount: updated!.branchIds.length,
            departmentCount: updated!.departmentIds.length,
          },
        });

        const delivery = await this.sendInviteEmail(
          updated!.email,
          updated!.displayName,
          tenantRow?.name ?? 'Cadence',
          token,
          updated!.username,
        );

        return { status: 200, body: toInvitationDto(updated!, delivery) };
      },
    );

    return outcome.body;
  }

  /**
   * Revokes a pending invitation.
   */
  async revoke(actor: ActorContext, invitationId: string): Promise<void> {
    await this.withTenant(actor.tenantId, async (client) => {
      const lockRes = await client.execute(sql`
        SELECT id FROM public.staff_invitations
        WHERE id = ${invitationId} AND tenant_id = ${actor.tenantId}
        FOR UPDATE
      `);
      if (extractRows(lockRes).length === 0) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'Invitation not found.',
          requestId: actor.requestId,
        });
      }

      const [current] = await client
        .select()
        .from(schema.staffInvitations)
        .where(
          and(
            eq(schema.staffInvitations.id, invitationId),
            eq(schema.staffInvitations.tenantId, actor.tenantId),
          ),
        )
        .limit(1);

      if (!current || current.status !== 'PENDING') {
        throw new ConflictException({
          code: ERROR_CODES.INVALID_STATUS_TRANSITION,
          message: 'Only pending invitations can be revoked.',
          requestId: actor.requestId,
        });
      }

      const now = new Date();
      await client
        .update(schema.staffInvitations)
        .set({
          status: 'REVOKED',
          revokedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.staffInvitations.id, invitationId));

      await this.auditService.log({
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'staff:invitation:revoke',
        subjectType: 'staff_invitation',
        subjectId: invitationId,
        requestId: actor.requestId,
        summary: {
          roleKey: current.roleKey,
          branchCount: current.branchIds.length,
          departmentCount: current.departmentIds.length,
        },
      });
    });
  }

  private async resolveByToken(
    rawToken: string,
  ): Promise<{ tenantId: string; invitationId: string } | null> {
    if (!rawToken || rawToken.length > 256) return null;
    const tokenHash = hashToken(rawToken);
    const res = await this.db.execute(
      sql`SELECT tenant_id, invitation_id FROM public.invitation_resolve_by_token_hash(${tokenHash})`,
    );
    const rows = extractRows<{ tenant_id: string; invitation_id: string }>(res);
    if (rows.length === 0) return null;
    return {
      tenantId: rows[0]!.tenant_id,
      invitationId: rows[0]!.invitation_id,
    };
  }

  /**
   * Publicly previews a pending, unexpired invitation with a masked email hint.
   * Returns a uniform `404` for unknown, expired, revoked, or accepted tokens.
   */
  async preview(rawToken: string): Promise<InvitationPreviewDto> {
    const resolved = await this.resolveByToken(rawToken);
    const notFound = () =>
      new NotFoundException({
        code: ERROR_CODES.RESOURCE_NOT_FOUND,
        message: 'Invitation not found.',
      });

    if (!resolved) {
      throw notFound();
    }

    return this.withTenant(resolved.tenantId, async (client) => {
      const [inv] = await client
        .select()
        .from(schema.staffInvitations)
        .where(
          and(
            eq(schema.staffInvitations.id, resolved.invitationId),
            eq(schema.staffInvitations.tenantId, resolved.tenantId),
          ),
        )
        .limit(1);

      if (
        !inv ||
        inv.status !== 'PENDING' ||
        inv.expiresAt.getTime() <= Date.now()
      ) {
        throw notFound();
      }

      const [tenantRow] = await client
        .select({ name: schema.tenants.name })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, resolved.tenantId))
        .limit(1);

      const [roleRow] = await client
        .select({ name: schema.tenantRoles.name })
        .from(schema.tenantRoles)
        .where(
          and(
            eq(schema.tenantRoles.tenantId, resolved.tenantId),
            eq(schema.tenantRoles.code, inv.roleKey),
          ),
        )
        .limit(1);

      const [inviterRow] = await client
        .select({ displayName: schema.tenantMemberships.displayName })
        .from(schema.tenantMemberships)
        .where(
          and(
            eq(schema.tenantMemberships.tenantId, resolved.tenantId),
            eq(schema.tenantMemberships.id, inv.invitedByMembershipId),
          ),
        )
        .limit(1);

      const [account] = await client
        .select({ id: schema.user.id })
        .from(schema.user)
        .where(
          and(
            eq(schema.user.email, inv.email),
            eq(schema.user.emailVerified, true),
          ),
        )
        .limit(1);

      return {
        tenantName: tenantRow?.name ?? '',
        roleName: roleRow?.name ?? inv.roleKey,
        inviterName: inviterRow?.displayName ?? 'Team Admin',
        expiresAt: inv.expiresAt.toISOString(),
        emailHint: maskEmail(inv.email),
        displayName: inv.displayName,
        hasAccount: Boolean(account),
      };
    });
  }

  /**
   * Atomically accepts a pending invitation for an authenticated user whose
   * verified email matches the invitation email.
   */
  async accept(
    userId: string,
    rawToken: string,
    idempotencyKey?: string,
  ): Promise<{ membershipId: string; tenantId: string }> {
    this.idempotencyService.validateKey(idempotencyKey ?? '');

    const resolved = await this.resolveByToken(rawToken);
    if (!resolved) {
      throw new GoneException({
        code: ERROR_CODES.INVITATION_UNAVAILABLE,
        message: 'This invitation is no longer available.',
        requestId: randomUUID(),
      });
    }

    const fingerprint = this.idempotencyService.computeFingerprint({
      method: 'POST',
      path: '/api/v1/invitations/accept',
      body: { invitationId: resolved.invitationId },
    });

    const outcome = await this.idempotencyService.runInIdempotentTx(
      {
        tenantId: resolved.tenantId,
        actorAuthUserId: userId,
        idempotencyKey: idempotencyKey!,
        operation: 'staff:invitation:accept',
        fingerprint,
      },
      async (tx) => ({
        status: 200,
        body: await this.completeAcceptance(
          tx as unknown as Database,
          resolved,
          () => Promise.resolve(userId),
        ),
      }),
    );

    return outcome.body;
  }

  /**
   * First visit from the invitation email: sets a password, which creates and
   * verifies the account, and joins the business in the same transaction.
   * The link was delivered to the invited address, so holding it proves ownership.
   */
  async setPassword(
    rawToken: string,
    password: string,
  ): Promise<{ email: string }> {
    const resolved = await this.resolveByToken(rawToken);
    if (!resolved)
      throw new GoneException({
        code: ERROR_CODES.INVITATION_UNAVAILABLE,
        message: 'This invitation is no longer available.',
      });
    const passwordHash = await hashPassword(password);
    return this.withTenant(resolved.tenantId, async (client) => {
      let email = '';
      await this.completeAcceptance(client, resolved, (tx, inv) => {
        email = inv.email;
        return this.createInvitedUser(tx, inv, passwordHash);
      });
      return { email };
    });
  }

  /** Returns the id of a verified user for the invitation, with this password. */
  private async createInvitedUser(
    client: Database,
    inv: typeof schema.staffInvitations.$inferSelect,
    passwordHash: string,
  ): Promise<string> {
    const [created] = await client
      .insert(schema.user)
      .values({
        id: randomUUID(),
        name: inv.displayName,
        email: inv.email,
        emailVerified: true,
      })
      .onConflictDoNothing()
      .returning({ id: schema.user.id });
    let userId = created?.id;
    if (!userId) {
      // Someone signed up with this address. A verified owner must log in with
      // their own password. An unverified sign-up never proved it owns the
      // address, so its password and sessions are discarded.
      const [claimed] = await client
        .update(schema.user)
        .set({ emailVerified: true })
        .where(
          and(
            eq(schema.user.email, inv.email),
            eq(schema.user.emailVerified, false),
          ),
        )
        .returning({ id: schema.user.id });
      if (!claimed)
        throw new ConflictException({
          code: ERROR_CODES.CONFLICT,
          message:
            'You already have a Cadence account. Log in to accept this invitation.',
        });
      userId = claimed.id;
      await client
        .delete(schema.session)
        .where(eq(schema.session.userId, userId));
      await client
        .delete(schema.account)
        .where(eq(schema.account.userId, userId));
    }
    await client.insert(schema.account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: 'credential',
      userId,
      password: passwordHash,
      updatedAt: new Date(),
    });
    return userId;
  }

  /** Locks a pending invitation, resolves who is accepting it, and adds them to the business. */
  private async completeAcceptance(
    client: Database,
    resolved: { tenantId: string; invitationId: string },
    userFor: (
      client: Database,
      inv: typeof schema.staffInvitations.$inferSelect,
    ) => Promise<string>,
  ): Promise<{ membershipId: string; tenantId: string }> {
    const lockRes = await client.execute(sql`
          SELECT id FROM public.staff_invitations
          WHERE id = ${resolved.invitationId} AND tenant_id = ${resolved.tenantId}
          FOR UPDATE
        `);
    if (extractRows(lockRes).length === 0) {
      throw new GoneException({
        code: ERROR_CODES.INVITATION_UNAVAILABLE,
        message: 'This invitation is no longer available.',
      });
    }

    const [inv] = await client
      .select()
      .from(schema.staffInvitations)
      .where(
        and(
          eq(schema.staffInvitations.id, resolved.invitationId),
          eq(schema.staffInvitations.tenantId, resolved.tenantId),
        ),
      )
      .limit(1);

    if (
      !inv ||
      inv.status !== 'PENDING' ||
      inv.expiresAt.getTime() <= Date.now()
    ) {
      throw new GoneException({
        code: ERROR_CODES.INVITATION_UNAVAILABLE,
        message: 'This invitation is no longer available.',
      });
    }

    const userId = await userFor(client, inv);
    const [userRow] = await client
      .select({
        email: schema.user.email,
        emailVerified: schema.user.emailVerified,
        username: schema.user.username,
      })
      .from(schema.user)
      .where(eq(schema.user.id, userId))
      .limit(1);

    if (
      !userRow ||
      !userRow.emailVerified ||
      userRow.email.trim().toLowerCase() !== inv.email
    ) {
      throw new ForbiddenException({
        code: ERROR_CODES.SCOPE_FORBIDDEN,
        message: 'This invitation cannot be accepted by the current account.',
      });
    }

    // Re-check seat capacity under tenant lock (extra = 0 because the
    // pending invite itself already occupies 1 seat in getUsage()).
    await this.entitlementService.assertCapacity(
      resolved.tenantId,
      'staff',
      client,
      0,
    );

    // Re-validate role and scopes (if deactivated after invite -> 409)
    const [roleRow] = await client
      .select({ status: schema.tenantRoles.status })
      .from(schema.tenantRoles)
      .where(
        and(
          eq(schema.tenantRoles.tenantId, resolved.tenantId),
          eq(schema.tenantRoles.code, inv.roleKey),
        ),
      )
      .limit(1);

    if (!roleRow || roleRow.status !== 'ACTIVE') {
      throw new ConflictException({
        code: ERROR_CODES.INVALID_STATUS_TRANSITION,
        message: 'Assigned role is no longer active.',
      });
    }

    await this.validateScopes(
      client,
      resolved.tenantId,
      inv.branchIds,
      inv.departmentIds,
    );

    const [membership] = await client
      .insert(schema.tenantMemberships)
      .values({
        tenantId: resolved.tenantId,
        authUserId: userId,
        displayName: inv.displayName,
        roleKey: inv.roleKey,
        status: 'ACTIVE',
      })
      .returning();

    if (inv.branchIds.length > 0) {
      await client.insert(schema.membershipBranches).values(
        inv.branchIds.map((branchId) => ({
          tenantId: resolved.tenantId,
          membershipId: membership!.id,
          branchId,
        })),
      );
    }

    if (inv.departmentIds.length > 0) {
      await client.insert(schema.membershipDepartments).values(
        inv.departmentIds.map((departmentId) => ({
          tenantId: resolved.tenantId,
          membershipId: membership!.id,
          departmentId,
        })),
      );
    }

    // Apply the owner-assigned username. An account that already has one keeps it.
    if (inv.username && !userRow.username) {
      await client
        .update(schema.user)
        .set({ username: inv.username })
        .where(eq(schema.user.id, userId));
    }

    const now = new Date();
    await client
      .update(schema.staffInvitations)
      .set({
        status: 'ACCEPTED',
        acceptedMembershipId: membership!.id,
        acceptedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.staffInvitations.id, inv.id));

    await this.auditService.log({
      tenantId: resolved.tenantId,
      actorAuthUserId: userId,
      actorMembershipId: membership!.id,
      action: 'staff:invitation:accept',
      subjectType: 'staff_invitation',
      subjectId: inv.id,
      requestId: randomUUID(),
      summary: {
        roleKey: inv.roleKey,
        branchCount: inv.branchIds.length,
        departmentCount: inv.departmentIds.length,
      },
    });

    return { membershipId: membership!.id, tenantId: resolved.tenantId };
  }
}
