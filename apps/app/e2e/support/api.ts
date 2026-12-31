/**
 * @file The public API as a signed-in person, for what a spec needs before it starts and does not
 * test itself.
 */
import { expect, type Page } from '@playwright/test';

const API = process.env.E2E_API_URL ?? 'http://localhost:3000';

export interface Api {
  get(path: string): Promise<any>;
  send(method: 'POST' | 'PATCH', path: string, data: object): Promise<any>;
}

/** Uses the page's own session and active business. */
export async function apiAs(page: Page): Promise<Api> {
  const url = (path: string) => `${API}/api/v1${path}`;
  const me = await page.request.get(url('/me'));
  expect(me.ok(), `/me: ${await me.text()}`).toBe(true);
  const { activeContext } = await me.json();
  const headers = {
    'x-tenant-id': activeContext.tenantId ?? activeContext.tenant.id,
    Origin: new URL(page.url()).origin,
  };
  return {
    async get(path) {
      const response = await page.request.get(url(path), { headers });
      expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
      return response.json();
    },
    async send(method, path, data) {
      const response = await page.request.fetch(url(path), {
        method,
        data,
        headers: { ...headers, 'Idempotency-Key': crypto.randomUUID() },
      });
      expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
      return response.json();
    },
  };
}
