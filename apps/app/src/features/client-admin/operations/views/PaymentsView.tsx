import { formatMoney } from '../../../api/decimal';
import { parseExpense } from '../../../api/operations';
import { OffsetList } from '../OperationLists';
import { ledgerDate, statusLabel } from '../operation-data';
import { OrderPanels } from './OrderPanels';

export default function PaymentsView() {
  return (
    <div className="grid gap-gutter-lg">
      <OffsetList
        title="Petty-cash expenses"
        emptyTitle="No expenses"
        path="/api/v1/expenses"
        parse={parseExpense}
        columns={[
          { heading: 'Expense', cell: (row) => row.number },
          { heading: 'Reason', cell: (row) => row.reason },
          { heading: 'Recorded', cell: (row) => ledgerDate(row.createdAt) },
          { heading: 'Approval', cell: (row) => statusLabel(row.status) },
          {
            heading: 'Amount',
            cell: (row) => formatMoney(row.amount, row.currency),
            numeric: true,
          },
        ]}
      />
      <OrderPanels mode="tenders" />
    </div>
  );
}
