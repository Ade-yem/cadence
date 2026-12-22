/**
 * @file Loads one record and shows it in the shared Modal, with loading, error and retry inside.
 * Every business-admin row detail uses this, so none has its own load flow or its own frame.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Modal, type ModalSize } from '@repo/ui/component/Modal';
import { useRecord } from '../components/useRecord';
import { OperationState } from './OperationPanel';
import { useOperationScope } from './operation-data';

export function RecordModal<T>({
  title,
  description,
  path,
  parse,
  size = 'lg',
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  path: string;
  parse: (value: unknown) => T;
  size?: ModalSize;
  onClose: () => void;
  children: (data: T) => ReactNode;
}) {
  const { api, scope } = useOperationScope();
  const controller = useRef<AbortController | null>(null);
  const state = useRecord(
    () => {
      controller.current?.abort();
      const next = new AbortController();
      controller.current = next;
      return api.request(path, { scope, signal: next.signal }).then(parse);
    },
    true,
    'Could not load details.',
    path
  );
  // Closing the modal abandons a request that is still running.
  useEffect(() => () => controller.current?.abort(), []);

  return (
    <Modal open onClose={onClose} title={title} description={description} size={size}>
      <OperationState {...state} loading={state.data === null && !state.error} retry={state.reload}>
        {state.data !== null && children(state.data)}
      </OperationState>
    </Modal>
  );
}
