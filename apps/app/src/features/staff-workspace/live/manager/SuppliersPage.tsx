/** @file Who the business buys from. */
import React, { useId, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { parseSupplier, type ApiSupplier } from '@repo/ui/api/contracts';
import {
  Button,
  DataTable,
  FilterBar,
  Modal,
  ModalFooter,
  Notice,
  PageHeader,
  Pager,
  Panel,
  SearchField,
  SelectField,
  TextField,
} from '@repo/ui/kit';
import { dateOnly } from '../common';
import {
  can,
  useDebounced,
  useOnline,
  usePagedList,
  useSubmit,
  type LiveContext,
} from '../kit-hooks';
import { usePageOf } from '../page-state';
import { EMAIL, PHONE } from '../reception/AddCustomerDrawer';

const PAGE_SIZE = 25;

function SupplierDrawer({
  context,
  supplier,
  onClose,
  onSaved,
}: {
  context: LiveContext;
  /** Left out to add one. */
  supplier?: ApiSupplier;
  onClose: () => void;
  onSaved: () => void;
}) {
  const formId = useId();
  const [form, setForm] = useState({
    name: supplier?.name ?? '',
    contactName: supplier?.contactName ?? '',
    contactPhone: supplier?.contactPhone ?? '',
    contactEmail: supplier?.contactEmail ?? '',
  });
  const [checked, setChecked] = useState(false);
  const { submit, busy, error } = useSubmit(context);
  const online = useOnline();
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((now) => ({ ...now, [key]: value }));
  const text = {
    name: form.name.trim(),
    contactName: form.contactName.trim(),
    contactPhone: form.contactPhone.trim(),
    contactEmail: form.contactEmail.trim(),
  };
  const problems = {
    name: text.name.length > 1 ? null : 'Enter the supplier’s name',
    contactPhone:
      !text.contactPhone || PHONE.test(text.contactPhone) ? null : 'Enter a full phone number',
    contactEmail:
      !text.contactEmail || EMAIL.test(text.contactEmail)
        ? null
        : 'This email address is not complete',
  };
  const archived = supplier && supplier.status !== 'ACTIVE';
  const send = (body: object) =>
    supplier
      ? submit(
          `/api/v1/suppliers/${supplier.id}`,
          { ...body, ...(supplier.updatedAt ? { expectedUpdatedAt: supplier.updatedAt } : {}) },
          parseSupplier,
          'PATCH'
        )
      : submit('/api/v1/suppliers', body, parseSupplier);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (Object.values(problems).some(Boolean)) return;
    const { name, ...contact } = text;
    const saved = await send({
      name,
      ...Object.fromEntries(
        Object.entries(contact)
          // Clearing a detail on an existing supplier removes it.
          .filter(([, value]) => value || supplier)
          .map(([key, value]) => [key, value || null])
      ),
    });
    if (!saved) return;
    toast.success(supplier ? `${saved.name} saved` : `${saved.name} added`);
    onSaved();
  };
  const archive = async () => {
    const saved = await send({ status: archived ? 'ACTIVE' : 'INACTIVE' });
    if (!saved) return;
    toast.success(archived ? `${saved.name} is back` : `${saved.name} archived`);
    onSaved();
  };

  return (
    <Modal
      open
      placement="side"
      title={supplier?.name ?? 'Add supplier'}
      busy={busy}
      onClose={onClose}
      footer={
        <ModalFooter>
          {supplier ? (
            <Button onClick={() => void archive()} disabled={busy || !online}>
              {archived ? 'Bring back' : 'Archive'}
            </Button>
          ) : (
            <Button onClick={onClose} disabled={busy}>
              Cancel
            </Button>
          )}
          <Button type="submit" form={formId} tone="primary" busy={busy} disabled={!online}>
            {supplier ? 'Save changes' : 'Add supplier'}
          </Button>
        </ModalFooter>
      }
    >
      <form id={formId} className="cd-form" onSubmit={save} noValidate>
        <TextField
          label="Name"
          maxLength={255}
          value={form.name}
          onChange={set('name')}
          error={checked ? problems.name : null}
        />
        <TextField
          label="Contact"
          optional
          maxLength={255}
          value={form.contactName}
          onChange={set('contactName')}
        />
        <TextField
          label="Phone"
          optional
          type="tel"
          value={form.contactPhone}
          onChange={set('contactPhone')}
          error={checked ? problems.contactPhone : null}
        />
        <TextField
          label="Email"
          optional
          type="email"
          value={form.contactEmail}
          onChange={set('contactEmail')}
          error={checked ? problems.contactEmail : null}
        />
        {error && <Notice tone="problem" title={error} />}
      </form>
    </Modal>
  );
}

export function SuppliersPage({ context }: { context: LiveContext }): React.ReactElement {
  const [show, setShow] = useState('ACTIVE');
  const [query, setQuery] = useState('');
  const search = useDebounced(query.trim());
  const [page, setPage] = usePageOf(`${show}|${search}`);
  const [open, setOpen] = useState<ApiSupplier | 'new' | null>(null);
  const manages = can(context.session, 'suppliers:manage');
  const list = usePagedList(context, '/api/v1/suppliers', parseSupplier, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(
      () => ({ status: show, search: search || undefined, sort: 'name', order: 'asc' }),
      [show, search]
    ),
  });
  return (
    <>
      <PageHeader
        title="Suppliers"
        actions={
          manages && (
            <Button
              tone="primary"
              icon={<Plus size={18} aria-hidden="true" />}
              onClick={() => setOpen('new')}
            >
              Add supplier
            </Button>
          )
        }
      />
      <Panel>
        <FilterBar>
          <SearchField label="Supplier or contact" value={query} onChange={setQuery} />
          <SelectField
            label="Show"
            hideLabel
            value={show}
            onChange={setShow}
            options={[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'INACTIVE', label: 'Archived' },
            ]}
          />
        </FilterBar>
        <DataTable
          label="Suppliers"
          rows={list.rows}
          rowKey={(supplier) => supplier.id}
          onOpen={manages ? setOpen : undefined}
          error={list.error}
          onRetry={list.reload}
          empty={
            search || show !== 'ACTIVE'
              ? {
                  title: search ? `Nothing matches “${search}”` : 'No archived suppliers',
                  action: (
                    <Button
                      onClick={() => {
                        setQuery('');
                        setShow('ACTIVE');
                      }}
                    >
                      Show active suppliers
                    </Button>
                  ),
                }
              : {
                  title: 'No suppliers yet',
                  text: 'Add who you buy from, then raise a purchase order.',
                }
          }
          columns={[
            { key: 'name', header: 'Supplier', phone: 'title', cell: (s) => s.name },
            {
              key: 'contact',
              header: 'Contact',
              phone: 'detail',
              cell: (s) => s.contactName ?? '–',
            },
            { key: 'phone', header: 'Phone', phone: 'status', cell: (s) => s.contactPhone ?? '–' },
            {
              key: 'last',
              header: 'Last delivery',
              numeric: true,
              phone: 'value',
              cell: (s) => (s.lastDeliveryOn ? dateOnly(s.lastDeliveryOn) : 'None yet'),
            },
          ]}
        />
        {list.pageInfo && (
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            total={list.pageInfo.totalRecords}
            onPage={setPage}
          />
        )}
      </Panel>
      {open && (
        <SupplierDrawer
          key={open === 'new' ? 'new' : open.id}
          context={context}
          supplier={open === 'new' ? undefined : open}
          onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            list.reload();
            context.refreshData?.();
          }}
        />
      )}
    </>
  );
}
