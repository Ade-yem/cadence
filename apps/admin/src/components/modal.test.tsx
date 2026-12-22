// @vitest-environment jsdom
/**
 * @file TEST-MOD-UI-016: the shared Modal works the same inside the platform admin app.
 */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '@repo/ui/component/Modal';

afterEach(cleanup);

it('TEST-MOD-UI-016 renders a labelled dialog that closes on Escape', async () => {
  const onClose = vi.fn();
  render(
    <Modal open onClose={onClose} title="Audit event">
      <p>details</p>
    </Modal>
  );
  expect(screen.getByRole('dialog', { name: 'Audit event' }).getAttribute('aria-modal')).toBe(
    'true'
  );
  await userEvent.setup().keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledTimes(1);
});
