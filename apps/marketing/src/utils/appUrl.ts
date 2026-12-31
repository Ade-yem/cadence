/**
 * @file Centralized application URLs, environment resolution, and official contact details.
 */

const PROD_APP_URL = 'https://app-cad-ence.vercel.app';
const DEV_APP_URL = 'http://localhost:5173';

/**
 * @description Official Cadence contact metadata used across Contact page, footer, and live chat widget.
 */
export const CONTACT_INFO = {
  location: 'Abuja, Nigeria',
  email: 'support@cadence.com',
  privacyEmail: 'privacy@cadence.com',
  legalEmail: 'legal@cadence.com',
  phoneRaw: '+2349056333625',
  phoneDisplay: '+234 905 633 3625',
  phoneHref: 'tel:+2349056333625',
  whatsappHref:
    'https://wa.me/2349056333625?text=Hello%20Cadence%20Team%2C%20I%27d%20like%20to%20learn%20more%20about%20the%20platform.',
  hours: 'Mon–Fri, 6am–6pm UTC',
} as const;

/**
 * @description Resolves the base origin of the Cadence operational application.
 * Honors `VITE_PUBLIC_APP_URL` when explicitly configured, falls back to localhost:5173
 * during local development, and uses the production Vercel URL otherwise.
 * @returns {string} Base application URL without a trailing slash.
 */
export function getAppBaseUrl(): string {
  const configured = import.meta.env.VITE_PUBLIC_APP_URL?.trim();
  if (configured && configured.length > 0) {
    return configured.replace(/\/+$/, '');
  }
  return import.meta.env.DEV ? DEV_APP_URL : PROD_APP_URL;
}

/**
 * @description Builds a full absolute URL targeting a route inside the operational web app.
 * @param {string} [path=''] - Optional path with or without leading slash (e.g. '/register?plan=growth').
 * @returns {string} Absolute URL pointing at the Cadence operational app.
 * @example
 * ```ts
 * getAppUrl('/register?plan=starter'); // "https://app-cad-ence.vercel.app/register?plan=starter"
 * ```
 */
export function getAppUrl(path = ''): string {
  const base = getAppBaseUrl();
  if (!path) {
    return base;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}`;
}

/**
 * @description Determines whether a URL string points outside the marketing SPA router.
 * @param {string} url - Candidate link target.
 * @returns {boolean} True when the target should render as a native anchor element.
 */
export function isExternalHref(url: string): boolean {
  return /^(https?:\/\/|mailto:|tel:)/i.test(url);
}
