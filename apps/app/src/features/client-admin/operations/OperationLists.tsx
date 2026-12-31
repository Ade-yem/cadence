import { useState } from 'react';
import { Button, Pagination } from '../../../components/shared';
import { useKeysetList, usePagedList } from '../../staff-workspace/live/kit-hooks';
import { OperationPanel, OperationState, OperationTable, type Column } from './OperationPanel';
import { useOperationScope } from './operation-data';

interface ListProps<T> {
  title: string;
  emptyTitle: string;
  path: string;
  parse: (value: unknown) => T;
  columns: readonly Column<T>[];
  rowKey?: (row: T) => string;
  params?: Record<string, string>;
  /** Opens a detail for the clicked row. */
  onRowClick?: (row: T) => void;
}

export function OffsetList<T>({
  title,
  emptyTitle,
  path,
  parse,
  columns,
  rowKey,
  params,
  onRowClick,
}: ListProps<T>) {
  const context = useOperationScope();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const list = usePagedList(context, path, parse, { page, pageSize, params });
  const info = list.pageInfo;

  return (
    <OperationPanel title={title}>
      <OperationState
        {...list}
        retry={list.reload}
        emptyTitle={list.rows?.length ? undefined : emptyTitle}
      >
        <OperationTable
          title={title}
          rows={list.rows ?? []}
          columns={columns}
          rowKey={rowKey ?? getId}
          onRowClick={onRowClick}
        />
      </OperationState>
      {!list.loading && info && (
        <Pagination
          currentPage={info.page}
          totalPages={info.totalPages}
          totalRecords={info.totalRecords}
          pageSize={info.pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      )}
    </OperationPanel>
  );
}

export function KeysetList<T>({
  title,
  emptyTitle,
  path,
  parse,
  columns,
  rowKey,
  params,
  onRowClick,
}: ListProps<T>) {
  const context = useOperationScope();
  const list = useKeysetList(context, path, parse, { params });
  return (
    <OperationPanel title={title}>
      <OperationState
        {...list}
        retry={list.reload}
        emptyTitle={list.rows?.length ? undefined : emptyTitle}
      >
        <OperationTable
          title={title}
          rows={list.rows ?? []}
          columns={columns}
          rowKey={rowKey ?? getId}
          onRowClick={onRowClick}
        />
        {list.hasMore && (
          <div className="mt-gutter-md">
            <Button
              variant="secondary"
              size="sm"
              onClick={list.loadMore}
              loading={list.loadingMore}
            >
              Load more
            </Button>
          </div>
        )}
      </OperationState>
    </OperationPanel>
  );
}

function getId(row: unknown): string {
  return (row as { id: string }).id;
}
