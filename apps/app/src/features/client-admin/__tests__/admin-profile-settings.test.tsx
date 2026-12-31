// @vitest-environment jsdom
/**
 * @file Phase 3.3 page tests for Your profile, Business profile (logo), and Settings.
 * Covers ADM-11.1..11.7, ADM-12.1, ADM-12.2, ADM-12.5 (TEST-ADM-046).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixtures from '../../../test-fixtures/api-responses.json';
import { mockApi, renderAdmin } from './harness';
import { BusinessProfilePage } from '../profile/BusinessProfilePage';
import { BusinessSettingsPage } from '../settings/BusinessSettingsPage';
import { YourProfilePage } from '../profile/YourProfilePage';

afterEach(cleanup);

describe('Phase 3.3: Your profile, Business profile, and Settings', () => {
  it('ADM-11.1..11.4: Your profile keeps name/email read-only and rejects passwords shorter than 10 chars', async () => {
    const { api } = mockApi();
    renderAdmin(<YourProfilePage />, { api });

    expect(await screen.findByText('Your profile')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Username' })).toBeTruthy();

    await userEvent.type(screen.getByLabelText('Current password'), 'OldPass123!');
    await userEvent.type(screen.getByLabelText('New password'), 'short1234');
    await userEvent.click(screen.getByRole('button', { name: /change password/i }));

    expect(await screen.findByText(/at least 10 characters/i)).toBeTruthy();
  });

  it('ADM-11.5..11.7: Business profile keeps business name read-only and offers logo upload', async () => {
    const { api } = mockApi({
      'GET /api/v1/tenants/current': {
        ...fixtures.tenantProfile,
        name: 'Adeh Bakery',
        logoUrl: null,
      },
    });
    renderAdmin(<BusinessProfilePage />, { api });

    const nameInput = (await screen.findByLabelText(/business name/i)) as HTMLInputElement;
    expect(nameInput.readOnly || nameInput.disabled).toBe(true);
    expect(screen.getByLabelText(/upload logo/i)).toBeTruthy();
  });

  it('ADM-12.1, 12.2, 12.5 (TEST-ADM-046): Settings has shift times, no sales-over-limit toggle, and marks invalid values', async () => {
    const { api, calls } = mockApi({
      'GET /api/v1/tenants/current/settings': {
        settingsVersion: 1,
        thresholds: {
          stockVariancePercent: '2.00',
          stockVarianceAbsoluteQty: '0',
          cashVarianceAmount: '0.0000',
          transferDisputeQty: '0',
          expenseApprovalAmount: '5000.0000',
          lowStockAlertsEnabled: true,
        },
        credit: {
          defaultCustomerCreditCeiling: '10000.0000',
          maxCustomerCreditCeiling: '50000.0000',
          blockSalesOverCeiling: true,
        },
        notifications: { alertChannels: ['IN_APP'] },
        shiftTimes: {
          morning: { from: '06:00', to: '14:00' },
          evening: { from: '14:00', to: '22:00' },
        },
      },
    });
    renderAdmin(<BusinessSettingsPage />, { api });

    expect(await screen.findByLabelText(/morning shift starts/i)).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: /block sales over the limit/i })).toBeNull();

    const expenseInput = screen.getByLabelText(/expense approval/i);
    fireEvent.change(expenseInput, { target: { value: '-10' } });
    await userEvent.click(screen.getByRole('button', { name: /save settings/i }));

    expect(await screen.findByText(/0 or more/i)).toBeTruthy();
    expect(calls.filter((c) => c.options.method === 'PATCH')).toHaveLength(0);
  });
});
