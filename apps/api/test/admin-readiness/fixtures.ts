import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import {
  Controller,
  Get,
  UseGuards,
  type INestApplication,
  type Type,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client, Pool } from 'pg';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, expect } from 'vitest';
import { configureApp } from '../../src/app.config.js';
import { AppModule } from '../../src/app.module.js';
import type { ActorContext } from '../../src/auth/actor-context.js';
import { CurrentActor } from '../../src/auth/decorators/current-actor.decorator.js';
import { RequirePermission } from '../../src/auth/decorators/require-permission.decorator.js';
import { SessionGuard } from '../../src/auth/guards/session.guard.js';
import { TenantScopeGuard } from '../../src/auth/guards/tenant-scope.guard.js';
import { PermissionGuard } from '../../src/auth/guards/permission.guard.js';

@Controller('_readiness')
@UseGuards(SessionGuard, TenantScopeGuard, PermissionGuard)
class ReadinessProbeController {
  @Get('context')
  context(@CurrentActor() actor: ActorContext) {
    return { ...actor, permissions: [...actor.permissions] };
  }

  @Get('production')
  @RequirePermission('production:read')
  production() {
    return { allowed: true };
  }
}

type Verb = 'get' | 'post' | 'patch' | 'put' | 'delete';
export interface Identity {
  cookie: string;
  email: string;
  userId: string;
}
export interface Tenant extends Identity {
  tenantId: string;
  branchId: string;
  departmentId: string;
  membershipId: string;
  name: string;
}

export function assertStatus(
  response: Response,
  status: number,
  code?: string,
) {
  expect(response.status, JSON.stringify(response.body)).toBe(status);
  if (code) expect(response.body).toMatchObject({ code });
  return response.body;
}

export function assertAbsentKeys(value: unknown, keys: RegExp): void {
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      expect(key).not.toMatch(keys);
      assertAbsentKeys(child, keys);
    }
  }
}

export function readinessApp() {
  let app: INestApplication;
  const db = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL });

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ReadinessProbeController],
    }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await db.end();
    }
  });

  function api(
    method: Verb,
    path: string,
    actor?: Identity & { tenantId?: string },
  ) {
    const call = request(app.getHttpServer())[method](`/api/v1${path}`);
    if (actor) call.set('Cookie', actor.cookie);
    if (actor?.tenantId) call.set('x-tenant-id', actor.tenantId);
    return call;
  }

  async function identity(
    email = `adm-${randomUUID()}@cadence.test`,
    verified = true,
  ): Promise<Identity> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/sign-up/email')
      .send({
        email,
        password: 'AdmTestPassword123!',
        name: 'Readiness Tester',
      });
    const { user } = assertStatus(response, 200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies).not.toHaveLength(0);
    if (verified)
      await db.query('UPDATE "user" SET email_verified = true WHERE id = $1', [
        user.id,
      ]);
    return { cookie: cookies[0]!, email, userId: user.id };
  }

  async function tenant(): Promise<Tenant> {
    const owner = await identity();
    const name = `Readiness Bakery ${randomUUID()}`;
    const result = assertStatus(
      await api('post', '/tenants', owner).send({
        name,
        branchName: 'Main Bakery',
      }),
      201,
    );
    return {
      ...owner,
      name,
      tenantId: result.tenant.id,
      branchId: result.branch.id,
      departmentId: result.departments.find(
        (department: { code: string }) => department.code === 'REC',
      ).id,
      membershipId: result.membership.id,
    };
  }

  async function member(owner: Tenant, roleKey: string, email?: string) {
    const account = await identity(email);
    // Fixtures use the database owner so unrelated role-assignment and capacity
    // rules cannot prevent the behavior under test from being exercised.
    const {
      rows: [membership],
    } = await db.query<{ id: string }>(
      `WITH inserted AS (
         INSERT INTO tenant_memberships (tenant_id, auth_user_id, display_name, role_key, status)
         VALUES ($1, $2, 'Readiness Staff', $3, 'ACTIVE') RETURNING id
       ), branch_assignment AS (
         INSERT INTO membership_branches (tenant_id, membership_id, branch_id)
         SELECT $1, id, $4 FROM inserted
       ), department_assignment AS (
         INSERT INTO membership_departments (tenant_id, membership_id, department_id)
         SELECT $1, id, $5 FROM inserted
       )
       SELECT id FROM inserted`,
      [
        owner.tenantId,
        account.userId,
        roleKey,
        owner.branchId,
        owner.departmentId,
      ],
    );
    return {
      ...account,
      tenantId: owner.tenantId,
      membershipId: membership!.id,
    };
  }

  async function audit(owner: Tenant, action: string, entityId: string) {
    const result = await db.query<{ summary: unknown }>(
      'SELECT summary FROM audit_events WHERE tenant_id = $1 AND action = $2 AND subject_id = $3 ORDER BY created_at DESC LIMIT 1',
      [owner.tenantId, action, entityId],
    );
    expect(result.rows, action).toHaveLength(1);
    return result.rows[0]!.summary;
  }

  return {
    api,
    audit,
    db,
    identity,
    member,
    tenant,
    server: () => app.getHttpServer(),
    service: <T>(token: Type<T>) => app.get(token),
  };
}

type Plan = {
  tier: 'STARTER' | 'GROWTH' | 'ENTERPRISE';
  maxBranches: number;
  maxDepartments: number;
  maxStaff: number;
  enabledModules: string[];
};

export const allModules = [
  'inventory',
  'sales',
  'orders',
  'procurement',
  'production',
  'payments',
  'credits',
];

export async function setPlan(
  db: Pool,
  tenantId: string,
  overrides: Partial<Plan> = {},
) {
  const plan: Plan = {
    tier: 'ENTERPRISE',
    maxBranches: 100,
    maxDepartments: 100,
    maxStaff: 100,
    enabledModules: allModules,
    ...overrides,
  };
  const code = `ADM_${randomUUID()}`;
  const {
    rows: [row],
  } = await db.query<{ id: string }>(
    `INSERT INTO subscription_plans
      (code, name, tier, price_amount, currency, interval, max_branches, max_departments, max_staff, enabled_modules)
      VALUES ($1, $1, $2, 1000, 'NGN', 'MONTHLY', $3, $4, $5, $6) RETURNING id`,
    [
      code,
      plan.tier,
      plan.maxBranches,
      plan.maxDepartments,
      plan.maxStaff,
      plan.enabledModules,
    ],
  );
  await db.query(
    `INSERT INTO tenant_subscriptions (tenant_id, plan_id, status, current_period_start, current_period_end)
      VALUES ($1, $2, 'ACTIVE', now(), now() + interval '30 days')
      ON CONFLICT (tenant_id) DO UPDATE SET plan_id = EXCLUDED.plan_id, status = EXCLUDED.status`,
    [tenantId, row!.id],
  );
  return { ...plan, id: row!.id, code };
}

export async function migrationFiles() {
  const migrations = new URL('../../drizzle/', import.meta.url);
  const folders = (await readdir(migrations, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  return Promise.all(
    folders.map((folder) =>
      readFile(new URL(`${folder}/migration.sql`, migrations), 'utf8'),
    ),
  );
}

export async function withScratchDatabase(
  owner: Pool,
  run: (client: Client, connectionString: string) => Promise<void>,
) {
  const name = `cadence_migration_${randomUUID().replaceAll('-', '')}`;
  const url = new URL(process.env.DATABASE_MIGRATION_URL!);
  url.pathname = `/${name}`;
  const connectionString = url.toString();
  await owner.query(`CREATE DATABASE "${name}"`);
  const client = new Client({ connectionString });
  try {
    await client.connect();
    await run(client, connectionString);
  } finally {
    try {
      await client.end();
    } finally {
      await owner.query(`DROP DATABASE "${name}"`);
    }
  }
}
