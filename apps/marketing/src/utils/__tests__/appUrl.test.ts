import { describe, it, expect } from 'vitest';
import { getAppBaseUrl, getAppUrl, isExternalHref, CONTACT_INFO } from '../appUrl';

describe('appUrl utilities', () => {
  it('returns a valid absolute base URL', () => {
    const base = getAppBaseUrl();
    expect(base).toMatch(/^https?:\/\//);
    expect(base.endsWith('/')).toBe(false);
  });

  it('builds normalized absolute app route URLs', () => {
    const base = getAppBaseUrl();
    expect(getAppUrl()).toBe(base);
    expect(getAppUrl('/register?plan=starter')).toBe(`${base}/register?plan=starter`);
    expect(getAppUrl('login')).toBe(`${base}/login`);
  });

  it('identifies external hrefs accurately', () => {
    expect(isExternalHref('https://app-cad-ence.vercel.app')).toBe(true);
    expect(isExternalHref('http://localhost:5173')).toBe(true);
    expect(isExternalHref('tel:+2349056333625')).toBe(true);
    expect(isExternalHref('mailto:support@cadence.com')).toBe(true);
    expect(isExternalHref('/pricing')).toBe(false);
    expect(isExternalHref('/contact?intent=demo')).toBe(false);
  });

  it('exposes the verified phone number and WhatsApp link', () => {
    expect(CONTACT_INFO.phoneRaw).toBe('+2349056333625');
    expect(CONTACT_INFO.phoneHref).toBe('tel:+2349056333625');
    expect(CONTACT_INFO.whatsappHref).toContain('wa.me/2349056333625');
  });
});
