/** @file Counts, yields and limits that did not match, and what each was about. */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { IncidentDto } from '@repo/shared';
import {
  BalanceLine,
  Button,
  DataTable,
  Facts,
  FilterBar,
  Modal,
  PageHeader,
  Pager,
  Panel,
  SelectField,
  Shortfall,
} from '@repo/ui/kit';
import { scaled } from '../../../api/decimal';
import { parseIncident } from '../../../api/operations';
import { DATE_OPTIONS, fromDate, whenExactly } from '../common';
import { can, usePagedList, type LiveContext } from '../kit-hooks';
import { useAddress, usePageOf } from '../page-state';
import { INCIDENT_FILTERS, countText, incidentFrom, incidentText, offText } from './model';
import { base } from './purchasing';

const PAGE_SIZE = 25;

export function IncidentDrawer({
  context,
  incident,
  onClose,
}: {
  context: LiveContext;
  incident: IncidentDto;
  onClose: () => void;
}): React.ReactElement {
  const { lines, type } = incident;
  const [only] = lines;
  const cash = (line: IncidentDto['lines'][number]) => line.itemId === null;
  const [should, was] =
    type === 'TRANSFER_DISCREPANCY'
      ? ['Sent', 'Counted']
      : type === 'YIELD_SHORTFALL'
        ? ['Expected', 'Made']
        : type === 'OPENING_DIFFERENCE'
          ? ['On record', 'Counted']
          : ['Should be', 'Counted'];
  const off = (line: IncidentDto['lines'][number]) =>
    scaled(line.counted) < scaled(line.expected) ? (
      <Shortfall>{offText(line)}</Shortfall>
    ) : (
      offText(line)
    );
  return (
    <Modal
      open
      placement="side"
      title={incidentText(incident).title}
      description={whenExactly(incident.createdAt)}
      onClose={onClose}
    >
      {lines.length === 1 && only ? (
        <BalanceLine
          parts={[
            { label: should!, value: countText(only.expected, only, cash(only)) },
            { label: was!, value: countText(only.counted, only, cash(only)) },
            { label: 'Difference', value: offText(only), kind: 'off' },
          ]}
        />
      ) : (
        lines.length > 1 && (
          <DataTable
            label="Counts"
            rows={lines}
            rowKey={(line) => line.itemId ?? 'cash'}
            empty={{ title: 'No figures' }}
            columns={[
              { key: 'item', header: 'Item', phone: 'title', cell: (line) => line.label },
              {
                key: 'should',
                header: should!,
                numeric: true,
                phone: 'detail',
                phoneLabel: should,
                cell: (line) => countText(line.expected, line, cash(line)),
              },
              {
                key: 'was',
                header: was!,
                numeric: true,
                phone: 'value',
                cell: (line) => countText(line.counted, line, cash(line)),
              },
              { key: 'off', header: 'Difference', numeric: true, phone: 'status', cell: off },
            ]}
          />
        )
      )}
      <Facts
        items={[
          { label: 'From', value: incidentFrom(type) },
          ...(incident.batchId
            ? [
                {
                  label: 'Batch',
                  value: can(context.session, 'production:read') ? (
                    <Link to={`${base(context)}/batches?batch=${incident.batchId}`}>
                      {incident.batchNumber}
                    </Link>
                  ) : (
                    incident.batchNumber
                  ),
                },
              ]
            : incident.number
              ? [{ label: 'Record', value: incident.number }]
              : []),
          ...(type === 'DEBT_CEILING_BREACH'
            ? [{ label: 'What happened', value: incidentText(incident).figures }]
            : []),
          ...(incident.madeByName ? [{ label: 'Made by', value: incident.madeByName }] : []),
          ...(incident.countedByName && type !== 'YIELD_SHORTFALL'
            ? [{ label: 'Counted by', value: incident.countedByName }]
            : []),
          { label: 'Reason given', value: incident.reason ?? 'None' },
        ]}
      />
    </Modal>
  );
}

export function IncidentsPage({ context }: { context: LiveContext }): React.ReactElement {
  const [params, setParams] = useAddress();
  const [types, setTypes] = useState('');
  const [date, setDate] = useState('7');
  const [page, setPage] = usePageOf(`${types}|${date}`);
  const list = usePagedList(context, '/api/v1/incidents', parseIncident, {
    page,
    pageSize: PAGE_SIZE,
    params: useMemo(() => ({ types: types || undefined, from: fromDate(date) }), [types, date]),
  });
  const open = list.rows?.find((incident) => incident.id === params.get('incident'));
  return (
    <>
      <PageHeader title="Incidents" description="Counts and yields that did not match." />
      <Panel>
        <FilterBar>
          <SelectField
            label="Type"
            hideLabel
            value={types}
            onChange={setTypes}
            options={INCIDENT_FILTERS}
          />
          <SelectField
            label="Date"
            hideLabel
            value={date}
            onChange={setDate}
            options={DATE_OPTIONS}
          />
        </FilterBar>
        <DataTable
          label="Incidents"
          rows={list.rows}
          rowKey={(incident) => incident.id}
          onOpen={(incident) => setParams({ incident: incident.id })}
          error={list.error}
          onRetry={list.reload}
          empty={
            types || date
              ? {
                  title: 'No incidents here',
                  text: 'Every count matched, or they are older than this.',
                  action: (
                    <Button
                      onClick={() => {
                        setTypes('');
                        setDate('');
                      }}
                    >
                      Show every incident
                    </Button>
                  ),
                }
              : { title: 'No incidents', text: 'Every count and handover has matched so far.' }
          }
          columns={[
            {
              key: 'what',
              header: 'What happened',
              phone: 'title',
              cell: (incident) => incidentText(incident).title,
            },
            {
              key: 'figures',
              header: 'Figures',
              phone: 'detail',
              cell: (incident) => incidentText(incident).figures,
            },
            {
              key: 'when',
              header: 'When',
              phone: 'status',
              cell: (incident) => whenExactly(incident.createdAt),
            },
            {
              key: 'from',
              header: 'From',
              numeric: true,
              phone: 'value',
              cell: (incident) => incidentFrom(incident.type),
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
        <IncidentDrawer
          context={context}
          incident={open}
          onClose={() => setParams({ incident: null })}
        />
      )}
    </>
  );
}
