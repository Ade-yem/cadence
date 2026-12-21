/**
 * @file Redesigned Catalogue, Suppliers (with recent receipts detail panel), and My profile pages.
 */
import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import type { InventoryBalanceDto, ProcurementReceiptDto } from '@repo/shared';
import { formatMoney, formatQuantity } from '../../api/decimal';
import { parseInventoryBalance, parseReceipt } from '../../api/operations';
import type { ApiSupplier, CatalogItem } from '@repo/ui/api/contracts';
import type { Department } from '@repo/ui/auth/auth';
import {
  DetailPanel,
  FilterBar,
  ListState,
  PageHeader,
  StatusChip,
} from './kit';
import { can, useList, usePagedList, type LiveContext } from './kit-hooks';

export function CatalogueLive({
  context,
  source,
  department,
}: {
  context: LiveContext;
  source: CatalogItem[];
  department: Department;
}): React.ReactElement {
  const { session } = context;
  const canRawStock = can(session, 'inventory:raw:read');
  const canPrice = can(session, 'items:price:read');
  const [search, setSearch] = useState('');

  const balances = usePagedList<InventoryBalanceDto>(
    context,
    '/api/v1/inventory/balances',
    parseInventoryBalance,
    {
      page: 1,
      pageSize: 100,
      params: { departmentId: session.departmentId, itemType: 'RAW_MATERIAL' },
      enabled: canRawStock && (department === 'procurement' || department === 'production'),
    }
  );

  const balanceByItem = useMemo(() => {
    const map = new Map<string, InventoryBalanceDto>();
    for (const row of balances.rows ?? []) map.set(row.itemId, row);
    return map;
  }, [balances.rows]);

  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return source;
    return source.filter((i) => `${i.name} ${i.sku ?? ''}`.toLowerCase().includes(q));
  }, [source, search]);

  const isMaterial = department === 'production' || department === 'procurement';
  const kicker = `${session.departmentName ?? 'Workspace'} · ${session.branchName}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title={isMaterial ? 'Material catalogue' : 'Product catalogue'}
        description={
          canRawStock
            ? 'Items your department works with and current on-hand stock.'
            : 'Catalogue information for your department.'
        }
      />

      <section className="pg-card">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search name or SKU"
          searchLabel="Search catalogue"
          totalCount={items.length}
        />

        {items.length === 0 ? (
          <div className="pg-empty" style={{ marginTop: '16px' }}>
            No matching items in the catalogue.
          </div>
        ) : (
          <table className="pg-table" style={{ marginTop: '16px' }}>
            <thead>
              <tr>
                <th>Item</th>
                <th>SKU</th>
                <th>Unit</th>
                {canRawStock && isMaterial ? <th className="is-num">On hand</th> : null}
                {department === 'reception' && canPrice ? (
                  <th className="is-num">Unit price</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const bal = balanceByItem.get(item.id);
                return (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td className="pg-mono">{item.sku ?? '—'}</td>
                    <td className="pg-mono">{item.uom}</td>
                    {canRawStock && isMaterial ? (
                      <td className="is-num">
                        {bal ? formatQuantity(bal.quantity) : balances.rows ? '0' : '—'}
                      </td>
                    ) : null}
                    {department === 'reception' && canPrice ? (
                      <td className="is-num">
                        {item.sellingPrice !== null && item.currency !== null
                          ? formatMoney(item.sellingPrice, item.currency)
                          : 'Unavailable'}
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

export function SuppliersLive({
  context,
  suppliers,
  onAddSupplier,
}: {
  context: LiveContext;
  suppliers: ApiSupplier[];
  onAddSupplier?: () => void;
}): React.ReactElement {
  const { session } = context;
  const canReadReceipts = can(session, 'procurement:read');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ApiSupplier | null>(null);

  const receipts = useList<ProcurementReceiptDto>(
    context,
    '/api/v1/procurement/receipts',
    parseReceipt,
    canReadReceipts && selected !== null
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        (s.contactName ?? '').toLowerCase().includes(q) ||
        (s.contactPhone ?? '').toLowerCase().includes(q)
    );
  }, [suppliers, search]);

  const recentReceipts = useMemo(() => {
    if (!selected || !receipts.rows) return [];
    return receipts.rows
      .filter((r) => r.supplierId === selected.id && !r.reversesReceiptId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5);
  }, [selected, receipts.rows]);

  const kicker = `${session.departmentName ?? 'Store'} · ${session.branchName}`;

  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={kicker}
        title="Suppliers"
        description="Vendors you buy raw materials from."
        action={
          onAddSupplier ? (
            <button type="button" className="pg-btn" onClick={onAddSupplier}>
              <Plus size={16} aria-hidden="true" />
              <span>Add supplier</span>
            </button>
          ) : undefined
        }
      />

      <section className="pg-card">
        <FilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search supplier or contact"
          searchLabel="Search suppliers"
          totalCount={filtered.length}
        />

        {filtered.length === 0 ? (
          <div className="pg-empty" style={{ marginTop: '16px' }}>
            No matching suppliers.
          </div>
        ) : (
          <div className="pg-list">
            {filtered.map((supplier) => (
              <button
                key={supplier.id}
                type="button"
                className="pg-row pg-row-btn"
                aria-label={supplier.name}
                onClick={() => setSelected(supplier)}
              >
                <div className="pg-row-main">
                  <p className="pg-row-title">{supplier.name}</p>
                  <p className="pg-row-sub">
                    {[supplier.contactName, supplier.contactPhone, supplier.contactEmail]
                      .filter(Boolean)
                      .join(' · ') || 'No contact recorded'}
                  </p>
                </div>
                <div className="pg-row-meta">
                  <StatusChip
                    tone={supplier.status === 'ACTIVE' ? 'posted' : 'muted'}
                    label={supplier.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <DetailPanel
        open={selected !== null}
        title={selected ? selected.name : ''}
        kicker="Supplier"
        onClose={() => setSelected(null)}
      >
        {selected ? (
          <>
            <dl className="pg-dl">
              <div>
                <dt>Contact name</dt>
                <dd>{selected.contactName ?? '—'}</dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd className="pg-mono">{selected.contactPhone ?? '—'}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{selected.contactEmail ?? '—'}</dd>
              </div>
            </dl>

            {canReadReceipts ? (
              <div className="pg-wrap" style={{ gap: '10px' }}>
                <h3 className="pg-card-title">Recent deliveries</h3>
                <ListState
                  list={{
                    rows: receipts.rows ? recentReceipts : null,
                    error: receipts.error,
                    reload: receipts.reload,
                  }}
                  empty="No deliveries from this supplier yet."
                >
                  <div className="pg-list" style={{ marginTop: 0 }}>
                    {recentReceipts.map((r) => (
                      <div key={r.id} className="pg-row">
                        <div className="pg-row-main">
                          <p className="pg-row-title pg-mono">{r.number}</p>
                          <p className="pg-row-sub">
                            <span className="pg-mono">{r.receivedOn}</span> · Ref{' '}
                            <span className="pg-mono">{r.supplierReference}</span>
                          </p>
                        </div>
                        <span className="pg-amount">{formatMoney(r.totalAmount, r.currency)}</span>
                      </div>
                    ))}
                  </div>
                </ListState>
              </div>
            ) : null}
          </>
        ) : null}
      </DetailPanel>
    </div>
  );
}

export function ProfileLive({
  displayName,
  email,
  role,
  branchName,
  departmentLabel,
  onChangeWorkspace,
}: {
  displayName: string;
  email: string;
  role: string;
  branchName: string;
  departmentLabel: string;
  onChangeWorkspace: () => void;
}): React.ReactElement {
  return (
    <div className="pg-wrap">
      <PageHeader
        kicker={`${departmentLabel} · ${branchName}`}
        title="My profile"
        description="Your verified account and selected workspace."
        action={
          <button type="button" className="pg-btn pg-btn-quiet" onClick={onChangeWorkspace}>
            Change workspace
          </button>
        }
      />

      <section className="pg-card">
        <h2 className="pg-card-title" style={{ marginBottom: '16px' }}>
          {displayName}
        </h2>
        <dl className="pg-dl">
          <div>
            <dt>Email</dt>
            <dd>{email}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{role}</dd>
          </div>
          <div>
            <dt>Branch</dt>
            <dd>{branchName}</dd>
          </div>
          <div>
            <dt>Department</dt>
            <dd>{departmentLabel}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
