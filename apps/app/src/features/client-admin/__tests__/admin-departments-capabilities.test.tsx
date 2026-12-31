// @vitest-environment jsdom
/**
 * @file Phase 4.3 tests for Department capabilities and shift requirement UI.
 * Covers ADM-10.1 and ADM-10.3.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DepartmentModal } from '../departments/components/DepartmentModal';

afterEach(cleanup);

describe('DepartmentModal capabilities (ADM-10.1, ADM-10.3)', () => {
  it('shows only capabilities for the selected department type and saves toggles', async () => {
    const onSave = vi.fn(async () => ({ success: true as const }));
    render(
      <DepartmentModal
        isOpen
        department={{
          id: 'dept-1',
          businessId: 't-1',
          branchId: 'br-1',
          name: 'Front Desk',
          code: 'REC',
          type: 'RECEPTION',
          capabilities: ['take_orders', 'take_payments'],
          requiresShift: true,
          description: '',
          status: 'active',
          staffCount: 2,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        }}
        branches={[
          {
            id: 'br-1',
            businessId: 't-1',
            name: 'Main Branch',
            code: 'MAIN',
            timezone: 'Africa/Lagos',
            address: '',
            contactEmail: '',
            contactPhone: '',
            managerMembershipId: null,
            status: 'active',
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ]}
        onClose={vi.fn()}
        onSave={onSave}
      />
    );

    // Reception capabilities are shown; Production/Dispatch capabilities are not.
    expect(screen.getByLabelText('Take orders')).toBeTruthy();
    expect(screen.getByLabelText('Take payments')).toBeTruthy();
    expect(screen.queryByLabelText('Record batches')).toBeNull();
    expect(screen.queryByLabelText('Fulfil orders')).toBeNull();

    // Toggle off "Take orders" and toggle off "requires shift".
    await userEvent.click(screen.getByLabelText('Take orders'));
    await userEvent.click(screen.getByLabelText(/staff must start a shift/i));
    await userEvent.click(screen.getByRole('button', { name: /save department/i }));

    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilities: ['take_payments'],
        requiresShift: false,
      })
    );
  });
});
