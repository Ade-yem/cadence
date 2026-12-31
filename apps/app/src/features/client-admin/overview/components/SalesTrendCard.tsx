import { TrendingUp } from 'lucide-react';
import { EmptyState } from '../../../../components/shared';
import { OperationPanel } from '../../operations/OperationPanel';

export function SalesTrendCard() {
  return (
    <OperationPanel title="Weekly sales trend">
      <EmptyState
        variant="custom"
        icon={<TrendingUp className="size-6" />}
        title="Sales trend arrives with owner analytics in Week 4."
      />
    </OperationPanel>
  );
}
