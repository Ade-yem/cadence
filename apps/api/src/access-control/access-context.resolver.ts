import { Inject, Injectable, Optional } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import { BASE_ROLE_KEYS } from '@repo/shared';
import type {
  BaseRoleKey,
  DepartmentType,
  EntitlementsDto,
  MeBranchSummaryDto,
  MeDepartmentSummaryDto,
  MeSelectorErrorDto,
  PermissionKey,
  StatusKey,
} from '@repo/shared';
import { and, asc, desc, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import { extractRows, type Database } from '../database/database.types.js';
import { TenantDbService } from '../database/tenant-db.service.js';
import * as schema from '../database/schema/index.js';
import { resolveTenantLogoUrl } from '../tenants/tenant-branding.js';
import { EntitlementService } from '../subscriptions/entitlement.service.js';
import { applyModuleFilter } from '../subscriptions/entitlements.js';
import { PermissionResolutionService } from './permission-resolution.service.js';

export interface MembershipSummary {
  id: string;
  tenantId: string;
  tenantName: string;
  roleKey: string;
  status: string;
}

export interface ResolvedAccessContext {
  tenantId: string;
  tenantName: string;
  tenantLogoUrl: string | null;
  tenantStatus: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE';
  membershipId: string;
  roleCode: string;
  baseRoleKey: BaseRoleKey;
  roleName: string;
  isSystem: boolean;
  permissions: ReadonlySet<PermissionKey>;
  branches: MeBranchSummaryDto[];
  departments: MeDepartmentSummaryDto[];
  branchIds: readonly string[];
  departmentIds: readonly string[];
  activeBranchId: string | null;
  activeDepartmentId: string | null;
  selectorErrors: MeSelectorErrorDto[];
  entitlements: EntitlementsDto;
}

export interface AccessResolutionResult {
  memberships: MembershipSummary[];
  activeContext: ResolvedAccessContext | null;
}

export interface ResolveAccessOptions {
  tenantId?: string;
  branchId?: string;
  departmentId?: string;
}

/**
 * Single source of truth for resolving a caller's memberships, tenant status,
 * role metadata, module-filtered permissions, entitlements, scopes, and selectors.
 * Used by both `TenantScopeGuard` and `MeController`.
 */
@Injectable()
export class AccessContextResolver {
  constructor(
    @Inject(getDrizzleToken())
    private readonly db: Database,
    private readonly permissionResolution: PermissionResolutionService,
    private readonly entitlementService: EntitlementService,
    @Optional()
    private readonly tenantDb?: TenantDbService,
  ) {}

  /**
   * Resolves all memberships and the active tenant access context for `userId`.
   *
   * @param userId - Authenticated caller user ID.
   * @param options - Optional selector headers (`tenantId`, `branchId`, `departmentId`).
   * @returns Memberships list and resolved `activeContext` (or `null` if no active membership matches).
   */
  async resolve(
    userId: string,
    options: ResolveAccessOptions = {},
  ): Promise<AccessResolutionResult> {
    const memberships = await this.loadMemberships(userId);
    const activeMemberships = memberships.filter((m) => m.status === 'ACTIVE');
    const selected = options.tenantId
      ? activeMemberships.find((m) => m.tenantId === options.tenantId)
      : activeMemberships[0];

    if (!selected) {
      return { memberships, activeContext: null };
    }

    const resolveInTenant = async (
      client: Database,
    ): Promise<ResolvedAccessContext> => {
      const [tenantRow] = await client
        .select({
          id: schema.tenants.id,
          name: schema.tenants.name,
          status: schema.tenants.status,
          settings: schema.tenants.settings,
        })
        .from(schema.tenants)
        .where(eq(schema.tenants.id, selected.tenantId))
        .limit(1);

      const resolvedRole = await this.permissionResolution.resolveRole(
        selected.tenantId,
        selected.roleKey,
        client,
        selected.id,
      );
      const entitlements = await this.entitlementService.resolve(
        selected.tenantId,
        client,
      );

      const effectivePermissions = applyModuleFilter(
        resolvedRole?.grants ?? new Set<PermissionKey>(),
        entitlements.enabledModules,
      );

      const baseRoleKey: BaseRoleKey =
        resolvedRole?.baseRoleKey ?? 'DISPATCH_OFFICER';
      const isOwner =
        resolvedRole?.status === 'ACTIVE' && baseRoleKey === 'OWNER';

      const branchRows = isOwner
        ? await client
            .select({
              id: schema.branches.id,
              name: schema.branches.name,
              code: schema.branches.code,
              status: schema.branches.status,
              timezone: schema.branches.timezone,
            })
            .from(schema.branches)
            .where(eq(schema.branches.tenantId, selected.tenantId))
            .orderBy(asc(schema.branches.createdAt), asc(schema.branches.id))
        : await client
            .select({
              id: schema.branches.id,
              name: schema.branches.name,
              code: schema.branches.code,
              status: schema.branches.status,
              timezone: schema.branches.timezone,
            })
            .from(schema.membershipBranches)
            .innerJoin(
              schema.branches,
              eq(schema.branches.id, schema.membershipBranches.branchId),
            )
            .where(eq(schema.membershipBranches.membershipId, selected.id))
            .orderBy(asc(schema.branches.createdAt), asc(schema.branches.id));

      // Managers run whole branches (see LocationService), so their department list is every
      // department in those branches. The ones they are assigned to come first.
      const managedBranchIds =
        baseRoleKey === BASE_ROLE_KEYS.MANAGER
          ? branchRows.map((b) => b.id)
          : [];
      const assigned = isNotNull(schema.membershipDepartments.departmentId);

      const deptRows = isOwner
        ? await client
            .select({
              id: schema.departments.id,
              branchId: schema.departments.branchId,
              name: schema.departments.name,
              code: schema.departments.code,
              type: schema.departments.type,
              status: schema.departments.status,
              capabilities: schema.departments.capabilities,
              requiresShift: schema.departments.requiresShift,
              branchStatus: schema.branches.status,
            })
            .from(schema.departments)
            .innerJoin(
              schema.branches,
              eq(schema.branches.id, schema.departments.branchId),
            )
            .where(eq(schema.departments.tenantId, selected.tenantId))
            .orderBy(
              asc(schema.departments.createdAt),
              asc(schema.departments.id),
            )
        : await client
            .select({
              id: schema.departments.id,
              branchId: schema.departments.branchId,
              name: schema.departments.name,
              code: schema.departments.code,
              type: schema.departments.type,
              status: schema.departments.status,
              capabilities: schema.departments.capabilities,
              requiresShift: schema.departments.requiresShift,
              branchStatus: schema.branches.status,
            })
            .from(schema.departments)
            .leftJoin(
              schema.membershipDepartments,
              and(
                eq(
                  schema.membershipDepartments.departmentId,
                  schema.departments.id,
                ),
                eq(schema.membershipDepartments.membershipId, selected.id),
              ),
            )
            .innerJoin(
              schema.branches,
              eq(schema.branches.id, schema.departments.branchId),
            )
            .where(
              and(
                eq(schema.departments.tenantId, selected.tenantId),
                managedBranchIds.length > 0
                  ? or(
                      assigned,
                      inArray(schema.departments.branchId, managedBranchIds),
                    )
                  : assigned,
              ),
            )
            .orderBy(
              desc(assigned),
              asc(schema.departments.createdAt),
              asc(schema.departments.id),
            );

      const branches: MeBranchSummaryDto[] = branchRows.map((b) => ({
        id: b.id,
        name: b.name,
        code: b.code,
        status: b.status as StatusKey,
        timezone: b.timezone,
      }));
      const departments: MeDepartmentSummaryDto[] = deptRows.map((d) => ({
        id: d.id,
        branchId: d.branchId,
        name: d.name,
        code: d.code,
        type: d.type as DepartmentType,
        status: d.status as StatusKey,
        capabilities: d.capabilities ?? [],
        requiresShift: d.requiresShift ?? true,
      }));

      const branchMap = new Map(branchRows.map((b) => [b.id, b]));
      const deptMap = new Map(deptRows.map((d) => [d.id, d]));
      const selectorErrors: MeSelectorErrorDto[] = [];

      let activeBranchId: string | null = null;
      if (options.branchId) {
        const branch = branchMap.get(options.branchId);
        if (!branch) {
          selectorErrors.push({
            selector: 'branch',
            code: 'SCOPE_FORBIDDEN',
            message:
              'Branch selector is outside authorized membership branches',
          });
        } else if (branch.status !== 'ACTIVE') {
          selectorErrors.push({
            selector: 'branch',
            code: 'SCOPE_FORBIDDEN',
            message:
              'Inactive branches cannot be selected for active operations',
          });
        } else {
          activeBranchId = branch.id;
        }
      }

      let activeDepartmentId: string | null = null;
      if (options.departmentId) {
        const dept = deptMap.get(options.departmentId);
        if (!dept) {
          selectorErrors.push({
            selector: 'department',
            code: 'SCOPE_FORBIDDEN',
            message:
              'Department selector is outside authorized membership departments',
          });
        } else if (dept.status !== 'ACTIVE') {
          selectorErrors.push({
            selector: 'department',
            code: 'SCOPE_FORBIDDEN',
            message:
              'Inactive departments cannot be selected for active operations',
          });
        } else if (dept.branchStatus !== 'ACTIVE') {
          selectorErrors.push({
            selector: 'department',
            code: 'SCOPE_FORBIDDEN',
            message:
              'Departments belonging to an inactive branch cannot be selected',
          });
        } else if (options.branchId && dept.branchId !== options.branchId) {
          selectorErrors.push({
            selector: 'department',
            code: 'SCOPE_FORBIDDEN',
            message: 'Department does not belong to the selected branch',
          });
        } else {
          activeDepartmentId = dept.id;
        }
      }

      return {
        tenantId: selected.tenantId,
        tenantName: tenantRow?.name ?? selected.tenantName,
        tenantLogoUrl: resolveTenantLogoUrl(tenantRow?.settings),
        tenantStatus: (tenantRow?.status ?? 'ACTIVE') as
          'ACTIVE' | 'SUSPENDED' | 'INACTIVE',
        membershipId: selected.id,
        roleCode: resolvedRole?.code ?? selected.roleKey,
        baseRoleKey,
        roleName: resolvedRole?.name ?? selected.roleKey,
        isSystem: resolvedRole?.isSystem ?? false,
        permissions: effectivePermissions,
        branches,
        departments,
        branchIds: branches.map((b) => b.id),
        departmentIds: departments.map((d) => d.id),
        activeBranchId,
        activeDepartmentId,
        selectorErrors,
        entitlements,
      };
    };

    const activeContext = this.tenantDb
      ? await this.tenantDb.withTenantTransaction(selected.tenantId, (tx) =>
          resolveInTenant(tx as unknown as Database),
        )
      : await resolveInTenant(this.db);

    return { memberships, activeContext };
  }

  private async loadMemberships(userId: string): Promise<MembershipSummary[]> {
    if (this.tenantDb) {
      const res = await this.db.execute(
        sql`SELECT id, tenant_id, tenant_name, role_key, status FROM public.auth_get_user_memberships_with_tenant(${userId})`,
      );
      return extractRows<{
        id: string;
        tenant_id: string;
        tenant_name: string;
        role_key: string;
        status: string;
      }>(res).map((r) => ({
        id: r.id,
        tenantId: r.tenant_id,
        tenantName: r.tenant_name,
        roleKey: r.role_key,
        status: r.status,
      }));
    }

    const rows = await this.db
      .select({
        id: schema.tenantMemberships.id,
        tenantId: schema.tenantMemberships.tenantId,
        tenantName: schema.tenants.name,
        roleKey: schema.tenantMemberships.roleKey,
        status: schema.tenantMemberships.status,
      })
      .from(schema.tenantMemberships)
      .innerJoin(
        schema.tenants,
        eq(schema.tenants.id, schema.tenantMemberships.tenantId),
      )
      .where(eq(schema.tenantMemberships.authUserId, userId))
      .orderBy(
        asc(schema.tenantMemberships.createdAt),
        asc(schema.tenantMemberships.id),
      );
    return rows;
  }
}
