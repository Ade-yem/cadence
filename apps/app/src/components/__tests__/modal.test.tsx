// @vitest-environment jsdom
/**
 * @file TEST-MOD-UI-001..015, 017, 018: the shared Modal from @repo/ui.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmModal } from '@repo/ui/component/ConfirmModal';
import { Modal, ModalFacts, ModalFooter, ModalSection } from '@repo/ui/component/Modal';

afterEach(() => {
  cleanup();
  document.body.removeAttribute('style');
  document.getElementById('root')?.remove();
});

function Harness(props: Partial<React.ComponentProps<typeof Modal>> & { withRef?: boolean }) {
  const [open, setOpen] = useState(false);
  const second = useRef<HTMLInputElement>(null);
  return (
    <div>
      <button onClick={() => setOpen(true)}>Open it</button>
      <Modal
        title="Order ORD-1"
        description="Read only"
        {...props}
        initialFocusRef={props.withRef ? second : undefined}
        open={open}
        onClose={() => {
          props.onClose?.();
          setOpen(false);
        }}
      >
        <input aria-label="first" />
        <input aria-label="second" ref={second} />
        <button>last</button>
      </Modal>
    </div>
  );
}
const openIt = async () => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Open it' }));
  return user;
};

describe('Modal', () => {
  it('TEST-MOD-UI-001 is a labelled, described modal dialog', async () => {
    render(<Harness />);
    await openIt();
    const dialog = screen.getByRole('dialog', { name: 'Order ORD-1' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('Read only').id).toBe(dialog.getAttribute('aria-describedby'));
  });

  it('TEST-MOD-UI-002 traps Tab and Shift+Tab inside the panel', async () => {
    render(<Harness />);
    const user = await openIt();
    const dialog = screen.getByRole('dialog');
    for (let i = 0; i < 12; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    screen.getByRole('button', { name: 'last' }).focus();
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }));
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'last' }));
  });

  it('TEST-MOD-UI-003 returns focus to the opener', async () => {
    render(<Harness />);
    const user = await openIt();
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open it' }));
  });

  it('TEST-MOD-UI-004 focuses the body control first, or initialFocusRef', async () => {
    const { unmount } = render(<Harness />);
    await openIt();
    expect(document.activeElement).toBe(screen.getByLabelText('first'));
    unmount();
    render(<Harness withRef />);
    await openIt();
    expect(document.activeElement).toBe(screen.getByLabelText('second'));
  });

  it('TEST-MOD-UI-005 closes on Escape', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const user = await openIt();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('TEST-MOD-UI-006 closes on the backdrop but not on the panel', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const user = await openIt();
    await user.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('dialog').parentElement!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TEST-MOD-UI-007 dismissible=false ignores Escape and the backdrop, not the close button', async () => {
    const onClose = vi.fn();
    render(<Harness dismissible={false} onClose={onClose} />);
    const user = await openIt();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('dialog').parentElement!);
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TEST-MOD-UI-008 busy blocks every way to close', async () => {
    const onClose = vi.fn();
    render(<Harness busy onClose={onClose} />);
    const user = await openIt();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('dialog').parentElement!);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(
      true
    );
  });

  it('TEST-MOD-UI-009 locks page scroll while open and restores it', async () => {
    render(<Harness />);
    const user = await openIt();
    expect(document.body.style.overflow).toBe('hidden');
    await user.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('');
  });

  it('TEST-MOD-UI-010 stacked modals: Escape closes the top one and the page stays locked', async () => {
    function Stack() {
      const [a, setA] = useState(true);
      const [b, setB] = useState(false);
      return (
        <>
          <Modal open={a} onClose={() => setA(false)} title="Lower">
            <button onClick={() => setB(true)}>open upper</button>
          </Modal>
          <Modal open={b} onClose={() => setB(false)} title="Upper">
            <p>upper body</p>
          </Modal>
        </>
      );
    }
    render(<Stack />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'open upper' }));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    await user.keyboard('{Escape}');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Lower' })).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'open upper' }));
    await user.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('');
  });

  it('TEST-MOD-UI-011 renders in a portal on document.body', async () => {
    const { container } = render(<Harness />);
    await openIt();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.querySelector(':scope > div [role="dialog"]')).not.toBeNull();
  });

  it('TEST-MOD-UI-012 hides the app root while open', async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    render(<Harness />, { container: root });
    const user = await openIt();
    expect(root.hasAttribute('inert')).toBe(true);
    await user.keyboard('{Escape}');
    expect(root.hasAttribute('inert')).toBe(false);
  });

  it('TEST-MOD-UI-013 renders nothing when closed', () => {
    render(
      <Modal open={false} onClose={() => {}} title="x">
        <p>hidden</p>
      </Modal>
    );
    expect(screen.queryByText('hidden')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('TEST-MOD-UI-014 exposes size and placement', async () => {
    render(<Harness size="lg" placement="side" />);
    await openIt();
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('data-size')).toBe('lg');
    expect(dialog.getAttribute('data-placement')).toBe('side');
  });

  it('TEST-MOD-UI-015 keeps the footer outside the scrolling body', async () => {
    render(
      <Harness
        footer={
          <ModalFooter>
            <button>Save</button>
          </ModalFooter>
        }
      />
    );
    await openIt();
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save.closest('footer')).not.toBeNull();
    expect(save.closest('.overflow-y-auto')).toBeNull();
  });

  it('layout helpers render their content', async () => {
    render(
      <Modal open onClose={() => {}} title="Details">
        <ModalSection title="Payment">
          <ModalFacts items={[{ label: 'Total', value: '₦1.00' }]} />
        </ModalSection>
      </Modal>
    );
    expect(screen.getByRole('heading', { name: 'Payment' })).toBeTruthy();
    expect(screen.getByText('Total').tagName).toBe('DT');
    expect(screen.getByText('₦1.00').tagName).toBe('DD');
  });

  it('TEST-MOD-UI-017 ConfirmModal confirms, cancels and focuses Cancel first', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmModal
        open
        title="Delete?"
        message="Gone for good"
        confirmLabel="Delete"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('TEST-MOD-UI-018 uses design tokens, not hard-coded colours', () => {
    const sources = {
      'Modal.tsx': readFileSync(
        join(process.cwd(), '../../packages/ui/src/component/Modal.tsx'),
        'utf8'
      ),
      'ConfirmModal.tsx': readFileSync(
        join(process.cwd(), '../../packages/ui/src/component/ConfirmModal.tsx'),
        'utf8'
      ),
    };
    for (const [file, source] of Object.entries(sources)) {
      expect(source, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(source, file).not.toMatch(/bg-black|bg-white|text-black/);
    }
  });
});
