import {
  MODULE_KEYS,
  MODULE_PERMISSIONS,
  type EntitlementsDto,
  type ModuleKey,
  type PermissionKey,
  type SubscriptionTier,
} from '@repo/shared';

const STARTER_MODULES: ModuleKey[] = [
  'inventory',
  'sales',
  'orders',
  'payments',
];

const GROWTH_MODULES: ModuleKey[] = [
  'inventory',
  'sales',
  'orders',
  'procurement',
  'production',
  'payments',
];

const ENTERPRISE_MODULES: ModuleKey[] = [...MODULE_KEYS];

/**
 * Fallback entitlements per subscription tier used when a tenant has no
 * `tenant_subscriptions` row yet. Matches the seeded `subscription_plans` defaults.
 */
export const FALLBACK_ENTITLEMENTS: Record<SubscriptionTier, EntitlementsDto> =
  {
    STARTER: {
      planCode: null,
      tier: 'STARTER',
      subscriptionStatus: 'NONE',
      enabledModules: STARTER_MODULES,
      maxBranches: 1,
      maxDepartments: 3,
      maxStaff: 5,
      isMultiBranchSupported: false,
    },
    GROWTH: {
      planCode: null,
      tier: 'GROWTH',
      subscriptionStatus: 'NONE',
      enabledModules: GROWTH_MODULES,
      maxBranches: 3,
      maxDepartments: 15,
      maxStaff: 20,
      isMultiBranchSupported: true,
    },
    ENTERPRISE: {
      planCode: null,
      tier: 'ENTERPRISE',
      subscriptionStatus: 'NONE',
      enabledModules: ENTERPRISE_MODULES,
      maxBranches: 10,
      maxDepartments: 100,
      maxStaff: 100,
      isMultiBranchSupported: true,
    },
  };

const PERMISSION_TO_MODULE: ReadonlyMap<string, ModuleKey> = (() => {
  const map = new Map<string, ModuleKey>();
  for (const [mod, permissions] of Object.entries(MODULE_PERMISSIONS) as Array<
    [ModuleKey, readonly PermissionKey[]]
  >) {
    for (const perm of permissions) {
      map.set(perm, mod);
    }
  }
  return map;
})();

/**
 * Filters a set of granted permissions by the tenant's enabled modules without
 * mutating the input set. Foundation permissions (not mapped to any module) are
 * always preserved.
 *
 * @param grants - Raw role permission grants.
 * @param enabledModules - Modules enabled on the tenant's active plan.
 * @returns New set of effective permissions.
 */
export function applyModuleFilter<T extends string = PermissionKey>(
  grants: ReadonlySet<T>,
  enabledModules: readonly string[],
): Set<T> {
  const enabled = new Set(enabledModules);
  const result = new Set<T>();
  for (const permission of grants) {
    const mod = PERMISSION_TO_MODULE.get(permission);
    if (!mod || enabled.has(mod)) {
      result.add(permission);
    }
  }
  return result;
}
