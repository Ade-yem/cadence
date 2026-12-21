// @vitest-environment jsdom
/**
 * @file TEST-OPW-CA-007/008: business profile and settings editing.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, waitFor, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixtures from '../../../test-fixtures/api-responses.json';
import { mockApi, renderAdmin, OWNER_PERMISSIONS } from './harness';
import { BusinessProfilePage } from '../profile/BusinessProfilePage';
import { BusinessSettingsPage } from '../settings/BusinessSettingsPage';
import { ApiError } from '@repo/ui/api/http';

afterEach(cleanup);

const profile = {
  ...fixtures.tenantProfile,
  name: 'Ada Bakery',
  contactEmail: 'hello@ada.test',
  address: '1 Road',
};
const without = (...keys: string[]) => OWNER_PERMISSIONS.filter((p) => !keys.includes(p));
const patches = (calls: { options: { method?: string } }[]) =>
  calls.filter((c) => c.options.method === 'PATCH');

describe('TEST-OPW-CA-007 business profile', () => {
  const open = async (routes: Record<string, unknown> = {}, permissions = OWNER_PERMISSIONS) => {
    const harness = mockApi({
      'GET /api/v1/tenants/current': profile,
      'PATCH /api/v1/tenants/current': (c: { options: { body?: unknown } }) => ({
        ...profile,
        ...(c.options.body as object),
      }),
      ...routes,
    });
    renderAdmin(<BusinessProfilePage />, { api: harness.api, patch: { permissions } });
    await screen.findByDisplayValue('Ada Bakery');
    return harness;
  };
  const save = () => userEvent.click(screen.getByRole('button', { name: /save profile/i }));

  it('shows the currency as read-only text, not an input', async () => {
    await open();
    expect(screen.getByText(profile.defaultCurrency)).toBeTruthy();
    expect(screen.queryByLabelText(/currency/i)).toBeNull();
  });

  it('sends only the fields that changed, and null for a cleared field', async () => {
    const { calls } = await open();
    await userEvent.clear(screen.getByLabelText(/business name/i));
    await userEvent.type(screen.getByLabelText(/business name/i), '  Ada Foods  ');
    await userEvent.clear(screen.getByLabelText(/address/i));
    await save();
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0]!.options).toMatchObject({
      body: { name: 'Ada Foods', address: null },
    });
    expect(Object.keys((patches(calls)[0]!.options as never)['body'])).toEqual(['name', 'address']);
    expect((await screen.findByRole('status')).textContent).toMatch(/saved/i);
  });

  it('does not call the API when nothing changed', async () => {
    const { calls } = await open();
    await save();
    expect((await screen.findByRole('status')).textContent).toMatch(/no changes/i);
    expect(patches(calls)).toHaveLength(0);
  });

  it.each([
    ['an http logo', 'http://img.test/a.png'],
    ['a javascript logo', 'javascript:alert(1)'],
    ['a logo with credentials', 'https://user:pw@img.test/a.png'],
    ['a relative logo', '/logo.png'],
    ['a very long logo', `https://img.test/${'a'.repeat(2100)}`],
  ])('rejects %s before calling the API', async (_n, url) => {
    const { calls } = await open();
    fireEvent.change(screen.getByLabelText(/logo/i), { target: { value: url } });
    await save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/https/i);
    expect(patches(calls)).toHaveLength(0);
  });

  it.each([
    ['a one letter name', /business name/i, 'A', /at least 2/i],
    ['a bad email', /contact email/i, 'nope', /valid email/i],
    ['a bad phone', /contact phone/i, 'call me', /valid phone/i],
  ])('rejects %s', async (_n, label, value, message) => {
    const { calls } = await open();
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    await save();
    expect((await screen.findByRole('alert')).textContent).toMatch(message);
    expect(patches(calls)).toHaveLength(0);
  });

  it('explains a duplicate business name and keeps the edits', async () => {
    await open({
      'PATCH /api/v1/tenants/current': () => {
        throw new ApiError(409, 'CONFLICT', 'This record already exists or has changed.');
      },
    });
    fireEvent.change(screen.getByLabelText(/business name/i), { target: { value: 'Taken' } });
    await save();
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /business with this name already exists/i
    );
    expect(screen.getByDisplayValue('Taken')).toBeTruthy();
  });

  it('is read-only without tenant:update', async () => {
    await open({}, without('tenant:update'));
    expect(screen.queryByRole('button', { name: /save profile/i })).toBeNull();
    expect((screen.getByLabelText(/business name/i) as HTMLInputElement).readOnly).toBe(true);
  });

  it('shows a retryable error when the profile cannot load', async () => {
    let fail = true;
    const { api } = mockApi({
      'GET /api/v1/tenants/current': () => {
        if (fail) throw new ApiError(500, 'INTERNAL_ERROR', 'Service down');
        return profile;
      },
    });
    renderAdmin(<BusinessProfilePage />, { api });
    await screen.findByText('Service down');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: /retry|try again/i }));
    expect(await screen.findByDisplayValue('Ada Bakery')).toBeTruthy();
  });
});

describe('TEST-OPW-CA-008 settings', () => {
  const settings = { ...fixtures.tenantSettings, settingsVersion: 3 };
  const open = async (routes: Record<string, unknown> = {}, permissions = OWNER_PERMISSIONS) => {
    const harness = mockApi({
      'GET /api/v1/tenants/current/settings': settings,
      'PATCH /api/v1/tenants/current/settings': (c: { options: { body?: unknown } }) => ({
        ...settings,
        ...(c.options.body as object),
        settingsVersion: (c.options.body as { expectedVersion: number }).expectedVersion + 1,
      }),
      ...routes,
    });
    renderAdmin(<BusinessSettingsPage />, { api: harness.api, patch: { permissions } });
    await screen.findByLabelText(/expense approval/i);
    return harness;
  };
  const set = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => userEvent.click(screen.getByRole('button', { name: /save settings/i }));

  it('sends the version it read with every section', async () => {
    const { calls } = await open();
    set(/expense approval/i, '500.50');
    await save();
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    const body = (patches(calls)[0]!.options as never)['body'] as never;
    expect(body['expectedVersion']).toBe(3);
    expect(body['thresholds']['expenseApprovalAmount']).toBe('500.50');
    expect(body['credit']).toEqual(settings.credit);
    expect(body['notifications']).toEqual(settings.notifications);
  });

  it('uses the new version for a second save', async () => {
    const { calls } = await open();
    set(/expense approval/i, '1');
    await save();
    await screen.findByRole('status');
    set(/expense approval/i, '2');
    await save();
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect((patches(calls)[1]!.options as never)['body']['expectedVersion']).toBe(4);
  });

  it('on a stale version reloads the latest values and asks to re-apply', async () => {
    let reads = 0;
    const { calls } = await open({
      'GET /api/v1/tenants/current/settings': () => {
        reads += 1;
        return reads === 1
          ? settings
          : {
              ...settings,
              settingsVersion: 9,
              thresholds: { ...settings.thresholds, expenseApprovalAmount: '77' },
            };
      },
      'PATCH /api/v1/tenants/current/settings': () => {
        throw new ApiError(409, 'STALE_SETTINGS', 'stale');
      },
    });
    set(/expense approval/i, '5');
    await save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/changed by someone else/i);
    expect(await screen.findByDisplayValue('77')).toBeTruthy();
    expect(patches(calls)).toHaveLength(1);
  });

  it.each([
    ['a negative amount', /expense approval/i, '-1'],
    ['more than four decimals', /expense approval/i, '1.00001'],
    ['text', /cash variance/i, 'ten'],
    ['an empty amount', /cash variance/i, ''],
    ['a percentage over 100', /stock variance \(%\)/i, '101'],
    ['a percentage with three decimals', /stock variance \(%\)/i, '1.001'],
  ])('blocks %s', async (_n, label, value) => {
    const { calls } = await open();
    set(label, value);
    await save();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(patches(calls)).toHaveLength(0);
  });

  it('blocks a default ceiling above the maximum ceiling', async () => {
    const { calls } = await open();
    set(/maximum customer credit/i, '100');
    set(/default customer credit/i, '200');
    await save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/maximum/i);
    expect(patches(calls)).toHaveLength(0);
  });

  it('warns when customers are above the ceiling', async () => {
    await open({
      'GET /api/v1/tenants/current/settings': { ...settings, meta: { customersAboveCeiling: 3 } },
    });
    expect(screen.getByText(/3 customers/i)).toBeTruthy();
  });

  it('shows read-only fields without settings:manage', async () => {
    await open({}, without('settings:manage'));
    expect(screen.queryByRole('button', { name: /save settings/i })).toBeNull();
    expect((screen.getByLabelText(/expense approval/i) as HTMLInputElement).readOnly).toBe(true);
  });

  it('is gated without settings:read', async () => {
    const { api, calls } = mockApi();
    renderAdmin(<BusinessSettingsPage />, {
      api,
      patch: { permissions: without('settings:read', 'settings:manage') },
    });
    await screen.findAllByText(/permission/i);
    expect(calls.some((c) => c.url.pathname.endsWith('/settings'))).toBe(false);
  });
});
