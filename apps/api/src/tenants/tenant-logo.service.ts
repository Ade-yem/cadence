import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { ERROR_CODES } from '@repo/shared';
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { ActorContext } from '../auth/actor-context.js';
import { AuditService } from '../audit/audit.service.js';
import type { Database } from '../database/database.types.js';
import * as schema from '../database/schema/index.js';
import { TenantDbService } from '../database/tenant-db.service.js';

export const MAX_LOGO_BYTES = 1_048_576; // 1 MiB

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIG = Buffer.from([0xff, 0xd8, 0xff]);
const RIFF_SIG = Buffer.from('RIFF', 'ascii');
const WEBP_SIG = Buffer.from('WEBP', 'ascii');

/**
 * Detects an allowed raster image MIME type by inspecting its file signature bytes.
 *
 * @param buffer - Raw uploaded file bytes.
 * @returns `'image/png' | 'image/jpeg' | 'image/webp'` or `null` if unsupported.
 */
export function detectLogoContentType(
  buffer: Buffer,
): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIG)) {
    return 'image/png';
  }
  if (buffer.length >= 3 && buffer.subarray(0, 3).equals(JPEG_SIG)) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).equals(RIFF_SIG) &&
    buffer.subarray(8, 12).equals(WEBP_SIG)
  ) {
    return 'image/webp';
  }
  return null;
}

/**
 * Service managing tenant logo storage, retrieval, replacement, and deletion in PostgreSQL.
 */
@Injectable()
export class TenantLogoService {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly auditService: AuditService,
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

  /**
   * Validates and stores (or replaces) the active tenant's logo bytes.
   *
   * @param actor - Authenticated actor context.
   * @param bytes - Raw uploaded file bytes.
   * @returns Object containing the cache-busted `logoUrl` and `sha256`.
   * @throws {BadRequestException} If bytes are empty.
   * @throws {PayloadTooLargeException} If bytes exceed 1 MiB.
   * @throws {UnsupportedMediaTypeException} If file signature is not PNG, JPEG, or WebP.
   */
  async upsert(
    actor: ActorContext,
    bytes: Buffer | undefined,
  ): Promise<{ logoUrl: string; sha256: string; contentType: string }> {
    if (!bytes || bytes.length === 0) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'A PNG, JPEG or WebP logo file is required.',
        requestId: actor.requestId,
      });
    }
    if (bytes.length > MAX_LOGO_BYTES) {
      throw new PayloadTooLargeException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Logo file must be 1 MB or smaller.',
        requestId: actor.requestId,
      });
    }
    const contentType = detectLogoContentType(bytes);
    if (!contentType) {
      throw new UnsupportedMediaTypeException({
        code: ERROR_CODES.VALIDATION_FAILED,
        message: 'Only PNG, JPEG or WebP images are accepted.',
        requestId: actor.requestId,
      });
    }

    const sha256 = createHash('sha256').update(bytes).digest('hex');

    await this.withTenant(actor.tenantId, async (client) => {
      await client
        .insert(schema.tenantLogos)
        .values({
          tenantId: actor.tenantId,
          contentType,
          bytes,
          sha256,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.tenantLogos.tenantId,
          set: {
            contentType,
            bytes,
            sha256,
            updatedAt: new Date(),
          },
        });

      await this.auditService.log({
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'tenant:logo:update',
        subjectType: 'tenant',
        subjectId: actor.tenantId,
        requestId: actor.requestId,
        summary: { contentType, sizeBytes: bytes.length, sha256 },
      });
    });

    return {
      logoUrl: `/api/v1/tenants/current/logo?v=${sha256.slice(0, 12)}`,
      sha256,
      contentType,
    };
  }

  /**
   * Loads the stored logo for the active tenant.
   *
   * @param tenantId - Tenant UUID.
   * @returns Stored logo row (`contentType`, `bytes`, `sha256`).
   * @throws {NotFoundException} If no logo has been uploaded.
   */
  async get(tenantId: string): Promise<{
    contentType: string;
    bytes: Buffer;
    sha256: string;
  }> {
    return this.withTenant(tenantId, async (client) => {
      const [row] = await client
        .select({
          contentType: schema.tenantLogos.contentType,
          bytes: schema.tenantLogos.bytes,
          sha256: schema.tenantLogos.sha256,
        })
        .from(schema.tenantLogos)
        .where(eq(schema.tenantLogos.tenantId, tenantId))
        .limit(1);

      if (!row) {
        throw new NotFoundException({
          code: ERROR_CODES.RESOURCE_NOT_FOUND,
          message: 'No logo uploaded for this business.',
        });
      }
      return row;
    });
  }

  /**
   * Removes the active tenant's stored logo.
   *
   * @param actor - Authenticated actor context.
   * @returns `{ deleted: true }`.
   */
  async remove(actor: ActorContext): Promise<{ deleted: true }> {
    await this.withTenant(actor.tenantId, async (client) => {
      await client
        .delete(schema.tenantLogos)
        .where(eq(schema.tenantLogos.tenantId, actor.tenantId));

      await this.auditService.log({
        tenantId: actor.tenantId,
        actorAuthUserId: actor.authUserId,
        actorMembershipId: actor.membershipId,
        action: 'tenant:logo:delete',
        subjectType: 'tenant',
        subjectId: actor.tenantId,
        requestId: actor.requestId,
        summary: { deleted: true },
      });
    });

    return { deleted: true };
  }
}
