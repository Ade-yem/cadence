// @vitest-environment jsdom
/**
 * @file Unit tests for InviteStaffPage (/business/staff/new) and RoleFormPage (/business/roles/new).
 * Covers ADM-08.2, ADM-08.3, ADM-09.2.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockApi, renderAdmin } from './harness';
import { InviteStaffPage } from '../staff/InviteStaffPage';
import { RoleFormPage } from '../roles/RoleFormPage';

afterEach(cleanup);

describe('InviteStaffPage & RoleFormPage', () => {
  it('validates InviteStaffPage fields beside each input without submitting', async () => {
    const { api, calls } = mockApi();
    renderAdmin(<InviteStaffPage />, { api });

    await screen.findByText('Invite staff');
    await userEvent.click(screen.getByRole('button', { name: /send invitation/i }));

    expect(await screen.findByText('Enter their full name.')).toBeTruthy();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(calls.filter((c) => c.options.method === 'POST')).toHaveLength(0);
  });

  it('renders LevelChoice controls and validates role name on RoleFormPage', async () => {
    const { api, calls } = mockApi();
    renderAdmin(<RoleFormPage />, { api });

    expect(await screen.findByText('Create a role')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Orders' })).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: 'Stock' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: /create role/i }));
    expect(await screen.findByText('Role name needs at least 2 characters.')).toBeTruthy();
    expect(calls.filter((c) => c.options.method === 'POST')).toHaveLength(0);
  });
});
