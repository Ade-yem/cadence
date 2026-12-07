import { describe, expect, it } from 'vitest';
import { resolveTenantLogoUrl } from './tenant-branding.js';

describe('resolveTenantLogoUrl', () => {
  it('returns a valid https logo URL from settings.branding.logoUrl', () => {
    expect(
      resolveTenantLogoUrl({
        branding: { logoUrl: 'https://cdn.example.com/logo.png' },
      }),
    ).toBe('https://cdn.example.com/logo.png');
  });

  it('TEST-ODX-API-BRAND-001: rejects non-https and relative URLs', () => {
    for (const logoUrl of [
      'http://cdn.example.com/logo.png',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      '/images/logo.png',
    ]) {
      expect(resolveTenantLogoUrl({ branding: { logoUrl } })).toBeNull();
    }
  });

  it('TEST-ODX-API-BRAND-002: rejects malformed, non-string, and oversized values', () => {
    expect(resolveTenantLogoUrl({ branding: { logoUrl: 42 } })).toBeNull();
    expect(
      resolveTenantLogoUrl({ branding: { logoUrl: 'not a url' } }),
    ).toBeNull();
    expect(
      resolveTenantLogoUrl({
        branding: { logoUrl: `https://cdn.example.com/${'a'.repeat(2049)}` },
      }),
    ).toBeNull();
  });

  it('TEST-ODX-API-BRAND-003: tolerates missing or oddly shaped settings', () => {
    expect(resolveTenantLogoUrl(undefined)).toBeNull();
    expect(resolveTenantLogoUrl(null)).toBeNull();
    expect(resolveTenantLogoUrl({})).toBeNull();
    expect(resolveTenantLogoUrl([])).toBeNull();
    expect(
      resolveTenantLogoUrl({ branding: 'https://cdn.example.com/a.png' }),
    ).toBeNull();
  });
});
