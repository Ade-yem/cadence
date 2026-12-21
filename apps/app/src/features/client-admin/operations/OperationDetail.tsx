import type { ReactNode } from 'react';
import { Button } from '../../../components/shared';
import { useRecord } from '../components/useRecord';
import { OperationPanel, OperationState } from './OperationPanel';
import { useOperationScope } from './operation-data';

export function OperationDetail<T>({
  title,
  path,
  parse,
  children,
  onClose,
}: {
  title: string;
  path: string;
  parse: (value: unknown) => T;
  children: (data: T) => ReactNode;
  onClose?: () => void;
}) {
  const { api, scope } = useOperationScope();
  const state = useRecord(
    () => api.request(path, { scope }).then(parse),
    true,
    'Could not load details.'
  );
  return (
    <OperationPanel title={title}>
      {onClose && (
        <Button size="sm" variant="secondary" onClick={onClose}>
          Close details
        </Button>
      )}
      <OperationState {...state} loading={state.data === null && !state.error} retry={state.reload}>
        {state.data !== null && children(state.data)}
      </OperationState>
    </OperationPanel>
  );
}
