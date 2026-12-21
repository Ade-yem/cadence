/// <reference types="vite/client" />

import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as shared from '@repo/shared';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_CEILINGS,
  VALID_PERMISSIONS,
} from './permissions.js';
import {
  AUDIT_SUMMARY_ALLOWLIST,
  toAuditEventDto,
} from '../audit/audit-summary-allowlist.js';
import { resolveTenantLogoUrl } from '../tenants/tenant-branding.js';

const sourceRoot = fileURLToPath(new URL('..', import.meta.url));
const baseRoles = Object.keys(ROLE_CEILINGS);
const contracts = shared as typeof shared & {
  BASE_ROLE_KEYS?: Record<string, string>;
  MODULE_PERMISSIONS?: Record<string, string[]>;
};
const entitlementModules = import.meta.glob<{
  applyModuleFilter?: (
    grants: ReadonlySet<string>,
    enabledModules: string[],
  ) => ReadonlySet<string>;
}>('../subscriptions/entitlements.ts');

describe('Tenant admin access contracts', () => {
  it('TEST-ADM-ROLE-010 aligns shared role keys with the schema constraint and server ceilings', () => {
    const source = readFileSync(
      join(sourceRoot, 'database/schema/tenancy.schema.ts'),
      'utf8',
    );
    const constraint = source.match(
      /'tenant_roles_base_role_key_check',\s*sql`[^\n]*? IN \(([^)]*)\)`/,
    )?.[1];
    expect(constraint).toBeDefined();
    const dbRoles = [...constraint!.matchAll(/'([^']+)'/g)].map(
      (match) => match[1],
    );
    expect(dbRoles.sort()).toEqual([...baseRoles].sort());
    expect(contracts.BASE_ROLE_KEYS).toBeDefined();
    expect(Object.values(contracts.BASE_ROLE_KEYS!).sort()).toEqual(dbRoles);
    expect(Object.values(shared.ROLE_KEYS).sort()).toEqual(dbRoles);
  });

  it('TEST-ADM-ROLE-009 detects base-role literals compared with tenant role codes', () => {
    const offenders: string[] = [];
    const operators = [
      ts.SyntaxKind.EqualsEqualsToken,
      ts.SyntaxKind.EqualsEqualsEqualsToken,
      ts.SyntaxKind.ExclamationEqualsToken,
      ts.SyntaxKind.ExclamationEqualsEqualsToken,
    ];
    const isRoleCode = (node: ts.Node) =>
      ts.isPropertyAccessExpression(node) &&
      ['role', 'roleKey', 'roleCode'].includes(node.name.text);
    const isBaseRole = (node: ts.Node) =>
      ts.isStringLiteralLike(node) && baseRoles.includes(node.text);

    for (const entry of readdirSync(sourceRoot, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (
        !entry.isFile() ||
        !entry.name.endsWith('.ts') ||
        /(?:\.spec|permissions|seed|backfill)\.?(?:service)?\.ts$/.test(
          entry.name,
        )
      )
        continue;
      const filename = join(entry.parentPath, entry.name);
      const source = ts.createSourceFile(
        filename,
        readFileSync(filename, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
      );
      const visit = (node: ts.Node): void => {
        if (
          ts.isBinaryExpression(node) &&
          operators.includes(node.operatorToken.kind) &&
          ((isRoleCode(node.left) && isBaseRole(node.right)) ||
            (isRoleCode(node.right) && isBaseRole(node.left)))
        ) {
          const { line } = source.getLineAndCharacterOfPosition(
            node.getStart(source),
          );
          offenders.push(
            `${relative(sourceRoot, filename)}:${line + 1} ${node.getText(source)}`,
          );
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(offenders).toEqual([]);
  });

  it('TEST-ADM-ENT-005 maps each valid module grant exactly once and preserves foundation permissions', () => {
    const expected = {
      inventory: [
        'inventory:raw:read',
        'inventory:read',
        'inventory:availability:read',
        'inventory:movements:read',
        'inventory:count',
        'inventory:adjust',
      ],
      sales: ['reconciliation:read'],
      orders: [
        'orders:read',
        'orders:create',
        'fulfillment:read',
        'fulfillment:complete',
        'transfer:accept',
        'transfer:read',
        'orders:push',
        'orders:cancel',
      ],
      procurement: [
        'procurement:read',
        'procurement:create',
        'procurement:po:cancel',
      ],
      production: ['production:read', 'production:create', 'transfer:create'],
      payments: [
        'payments:create',
        'expenses:create',
        'expenses:read',
        'expenses:approve',
      ],
      credits: [
        'customers:credit:manage',
        'customers:ledger:read',
        'repayments:create',
      ],
    };
    expect(contracts.MODULE_PERMISSIONS).toBeDefined();
    const map = contracts.MODULE_PERMISSIONS!;
    expect(Object.keys(map).sort()).toEqual(Object.keys(expected).sort());
    const mapped = Object.values(map).flat();
    expect(new Set(mapped).size).toBe(mapped.length);
    for (const [module, keys] of Object.entries(expected))
      expect([...map[module]!].sort()).toEqual([...keys].sort());
    for (const key of mapped) {
      expect(VALID_PERMISSIONS).toContain(key);
      expect(key).not.toMatch(/^(tenant|staff|roles|subscription|settings):/);
    }
  });

  it.each([
    ['OWNER', ['settings:read', 'settings:manage', 'customers:credit:manage']],
    ['MANAGER', ['settings:read', 'customers:credit:manage']],
    ['RECEPTIONIST', []],
    ['PRODUCTION_SUPERVISOR', []],
    ['DISPATCH_OFFICER', []],
  ] as const)(
    'TEST-ADM-X-002 limits new permission ceilings and defaults for %s',
    (role, allowed) => {
      const newKeys = [
        'settings:read',
        'settings:manage',
        'customers:credit:manage',
      ] as const;
      for (const permission of newKeys) {
        const isAllowed = (allowed as readonly string[]).includes(permission);
        expect(
          [...ROLE_CEILINGS[role]!].includes(
            permission as shared.PermissionKey,
          ),
          permission,
        ).toBe(isAllowed);
        expect(
          (DEFAULT_ROLE_PERMISSIONS[role] as readonly string[]).includes(
            permission,
          ),
          permission,
        ).toBe(isAllowed);
      }
    },
  );

  it('TEST-ADM-ENT-003/004 filters entitlements without mutating the input grants', async () => {
    const load = entitlementModules['../subscriptions/entitlements.ts'];
    expect(load, 'Expected subscriptions/entitlements.ts').toBeTypeOf(
      'function',
    );
    const { applyModuleFilter } = await load!();
    expect(applyModuleFilter).toBeTypeOf('function');
    const grants = new Set([
      'tenant:read',
      'staff:read',
      'settings:read',
      'production:read',
      'inventory:raw:read',
    ]);
    const foundation = ['tenant:read', 'staff:read', 'settings:read'];
    expect(applyModuleFilter!(grants, [])).toEqual(new Set(foundation));
    expect(applyModuleFilter!(grants, ['production', 'sales'])).toEqual(
      new Set([...foundation, 'production:read']),
    );
    expect(applyModuleFilter!(grants, ['production', 'inventory'])).toEqual(
      grants,
    );
    expect([...grants]).toEqual([
      ...foundation,
      'production:read',
      'inventory:raw:read',
    ]);
  });
});

describe('Tenant admin presentation helpers', () => {
  it('TEST-ADM-TEN-004 removes stored logo URLs containing credentials', () => {
    expect(
      resolveTenantLogoUrl({
        branding: { logoUrl: 'https://user:pass@cdn.cadence.test/logo.svg' },
      }),
    ).toBeNull();
    expect(
      resolveTenantLogoUrl({
        branding: { logoUrl: 'https://cdn.cadence.test/logo.svg' },
      }),
    ).toBe('https://cdn.cadence.test/logo.svg');
  });

  it.each([
    ['tenant:profile:update', { changedFields: ['contactEmail'] }],
    [
      'tenant:settings:update',
      {
        changes: [
          {
            field: 'thresholds.cashVarianceAmount',
            from: '0.0000',
            to: '1.0000',
          },
        ],
      },
    ],
    ['branch:update', { changedFields: ['timezone'] }],
    ['branch:status:update', { from: 'ACTIVE', to: 'INACTIVE' }],
    [
      'staff:invitation:create',
      { roleKey: 'MANAGER', branchCount: 1, departmentCount: 2 },
    ],
    [
      'staff:invitation:resend',
      { roleKey: 'MANAGER', branchCount: 1, departmentCount: 2 },
    ],
    [
      'staff:invitation:revoke',
      { roleKey: 'MANAGER', branchCount: 1, departmentCount: 2 },
    ],
    [
      'staff:invitation:accept',
      { roleKey: 'MANAGER', branchCount: 1, departmentCount: 2 },
    ],
    [
      'item:update',
      {
        changedFields: ['sellingPrice'],
        price: { from: '1.0000', to: '2.0000' },
      },
    ],
    ['item:status:update', { from: 'ACTIVE', to: 'INACTIVE' }],
    ['supplier:update', { changedFields: ['name'] }],
    ['supplier:status:update', { from: 'ACTIVE', to: 'INACTIVE' }],
    ['customer:update', { changedFields: ['displayName'] }],
    ['customer:status:update', { from: 'ACTIVE', to: 'INACTIVE' }],
    ['customer:credit_ceiling:update', { from: '0.0000', to: '10.0000' }],
  ] as const)('TEST-ADM-MD-012 allowlists and maps %s', (action, summary) => {
    expect([...(AUDIT_SUMMARY_ALLOWLIST[action] ?? [])].sort()).toEqual(
      Object.keys(summary).sort(),
    );
    const row = {
      id: 'event-id',
      action,
      subjectType: 'fixture',
      createdAt: '2026-01-01T00:00:00.000Z',
      summary: {
        ...summary,
        email: 'private@cadence.test',
        token: 'secret-token',
      },
    };
    expect(toAuditEventDto(row, ' Staff ').summary).toEqual(summary);
  });
});
