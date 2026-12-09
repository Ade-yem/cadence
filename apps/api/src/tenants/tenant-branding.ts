/** Maximum accepted length for a tenant logo URL. */
export const MAX_TENANT_LOGO_URL_LENGTH = 2048;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Resolves a safe tenant logo URL from the tenant `settings` jsonb column.
 *
 * Only an absolute `https:` URL stored at `settings.branding.logoUrl` of at most
 * {@link MAX_TENANT_LOGO_URL_LENGTH} characters is returned; anything else yields `null`.
 *
 * @param settings - Raw `tenants.settings` value.
 * @returns The validated logo URL, or `null` when absent or unsafe.
 */
export function resolveTenantLogoUrl(settings: unknown): string | null {
  if (!isRecord(settings) || !isRecord(settings.branding)) return null;
  const candidate = settings.branding.logoUrl;
  if (
    typeof candidate !== 'string' ||
    candidate.length > MAX_TENANT_LOGO_URL_LENGTH
  ) {
    return null;
  }
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || url.username || url.password) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}
