import { useState } from 'react';
import type { CashExpenseDto } from '@repo/shared';
import { ModalFacts } from '@repo/ui/component/Modal';
import { Modal } from '@repo/ui/component/Modal';
import { Button } from '../../../../components/shared';
import { formatMoney } from '../../../api/decimal';
import { parseExpense } from '../../../api/operations';
import { CashHandedToYou } from '../../../staff-workspace/live/CashHandedToYou';
import { OffsetList } from '../OperationLists';
import { ledgerDate, statusLabel, useOperationNames, useOperationScope } from '../operation-data';

/** Petty-cash money paid out. Click a row to see who recorded and who decided it. */
export default function ExpensesView() {
  const [selected, select] = useState<CashExpenseDto | null>(null);
  const { departmentName } = useOperationNames();
  const context = useOperationScope();
  return (
    <div className="grid gap-gutter-lg">
      <CashHandedToYou context={context} />
      <OffsetList
        title="Expenses"
        emptyTitle="No expenses"
        path="/api/v1/expenses"
        parse={parseExpense}
        onRowClick={select}
        columns={[
          {
            heading: 'Expense',
            cell: (row) => (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => select(row)}
                aria-label={`View ${row.number}`}
              >
                {row.number}
              </Button>
            ),
          },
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
      {selected && (
        <Modal open onClose={() => select(null)} title={`Expense ${selected.number}`} size="md">
          <ModalFacts
            items={[
              { label: 'Status', value: statusLabel(selected.status) },
              { label: 'Amount', value: formatMoney(selected.amount, selected.currency) },
              { label: 'Category', value: statusLabel(selected.category) },
              { label: 'Department', value: departmentName(selected.departmentId) },
              { label: 'Reason', value: selected.reason },
              { label: 'Paid to', value: selected.payee ?? '—' },
              { label: 'Reference', value: selected.reference ?? '—' },
              {
                label: 'Recorded by',
                value: `${selected.createdByName ?? 'Unknown'} · ${ledgerDate(selected.createdAt)}`,
              },
              ...(selected.decidedAt
                ? [
                    {
                      label: selected.status === 'REJECTED' ? 'Rejected by' : 'Decided by',
                      value: `${selected.decidedByName ?? 'Unknown'} · ${ledgerDate(selected.decidedAt)}`,
                    },
                  ]
                : []),
              ...(selected.decisionNote
                ? [{ label: 'Decision note', value: selected.decisionNote }]
                : []),
              ...(selected.reversesExpenseId
                ? [{ label: 'Reversal', value: 'This entry reverses an earlier expense.' }]
                : selected.status === 'REVERSED'
                  ? [{ label: 'Reversal', value: 'Reversed by a later negative entry.' }]
                  : []),
            ]}
          />
        </Modal>
      )}
    </div>
  );
}
