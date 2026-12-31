/**
 * @file Business admin Overview backed by `/api/v1/reports/overview`.
 * Covers ADM-02.1..02.5: daily money, attention items, duty, handovers, orders by status,
 * production vs expected, earlier-day mode, and first-run setup steps.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import {
  BalanceLine,
  Button,
  EmptyMessage,
  Facts,
  Notice,
  PageHeader,
  Panel,
  Status,
  TextField,
  WorkList,
} from '@repo/ui/kit';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';
import { getBusinessDisplayName } from '../business-identity';

interface OverviewResponse {
  date: string;
  isToday: boolean;
  needsSetup: boolean;
  setup: { hasProducts: boolean; hasMaterials: boolean; hasStaff: boolean };
  money: {
    orderPayments: string;
    repayments: string;
    otherIncome: string;
    paidOut: string;
    net: string;
  };
  attention: Array<{ kind: string; label: string; count: number; link: string }>;
  onDuty: Array<{ membershipId: string; name: string; departmentName: string }>;
  handovers: Array<{
    id: string;
    departmentName: string;
    status: string;
    closedAt: string | null;
  }>;
  ordersByStatus: Array<{ status: string; count: number }>;
  production: { actual: string; expected: string };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function BusinessOverviewPage(): React.ReactElement {
  const { actor, api, business, businessId } = useTenant();
  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.OVERVIEW_VIEW);
  const [date, setDate] = useState(todayIso);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setError(null);
    try {
      const res = (await api.request(
        `/api/v1/reports/overview?date=${encodeURIComponent(date)}`,
        { scope: { tenantId: businessId } }
      )) as OverviewResponse;
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the overview.');
    } finally {
      setLoading(false);
    }
  }, [api, businessId, canView, date]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.OVERVIEW_VIEW} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={getBusinessDisplayName(business)}
        description={data?.isToday ? 'Today across all branches' : `Summary for ${date}`}
        actions={
          <TextField label="Day" type="date" value={date} onChange={setDate} />
        }
      />

      {error && (
        <Notice
          tone="problem"
          title="Could not load overview"
          action={<Button onClick={() => void load()}>Try again</Button>}
        >
          {error}
        </Notice>
      )}

      {loading && !data && (
        <Panel title="Loading overview" padded>
          <p className="text-sm text-on-surface-variant">Calculating today’s figures…</p>
        </Panel>
      )}

      {data?.needsSetup && (
        <Panel title="Finish setting up your business" padded>
          <WorkList
            items={[
              {
                id: 'products',
                title: 'Add your products',
                detail: data.setup.hasProducts ? 'Done' : 'Add the goods Reception sells.',
                action: (
                  <Link to="/business/operations/catalogue" className="text-sm text-primary underline">
                    Open catalogue
                  </Link>
                ),
              },
              {
                id: 'materials',
                title: 'Add your materials',
                detail: data.setup.hasMaterials ? 'Done' : 'Add raw materials used in production.',
                action: (
                  <Link to="/business/operations/catalogue" className="text-sm text-primary underline">
                    Open catalogue
                  </Link>
                ),
              },
              {
                id: 'staff',
                title: 'Invite your staff',
                detail: data.setup.hasStaff ? 'Done' : 'Send sign-in links to your team.',
                action: (
                  <Link to="/business/staff" className="text-sm text-primary underline">
                    Invite staff
                  </Link>
                ),
              },
              {
                id: 'departments',
                title: 'Review departments and branches',
                detail: 'Check who can take orders, handle cash, and count stock.',
                action: (
                  <Link to="/business/departments" className="text-sm text-primary underline">
                    Open departments
                  </Link>
                ),
              },
            ]}
          />
        </Panel>
      )}

      {data && !data.needsSetup && (
        <>
          <Panel title="Money across all branches" padded>
            <BalanceLine
              parts={[
                { label: 'Order payments', value: data.money.orderPayments },
                { label: 'Repayments', value: data.money.repayments, sign: '+' },
                { label: 'Other income', value: data.money.otherIncome, sign: '+' },
                { label: 'Paid out', value: data.money.paidOut, sign: '−' },
                { label: 'Net', value: data.money.net, sign: '=', kind: 'total' },
              ]}
            />
          </Panel>

          {data.isToday && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Panel title="Needs attention" padded>
                {data.attention.length === 0 ? (
                  <EmptyMessage title="Nothing waiting for you right now" />
                ) : (
                  <WorkList
                    items={data.attention.map((item) => ({
                      id: item.kind,
                      title: item.label,
                      action: (
                        <Link to={item.link} className="text-sm text-primary underline">
                          Open
                        </Link>
                      ),
                    }))}
                  />
                )}
              </Panel>

              <Panel title="On duty now" padded>
                {data.onDuty.length === 0 ? (
                  <EmptyMessage title="No shifts open right now" />
                ) : (
                  <Facts
                    items={data.onDuty.map((person) => ({
                      label: person.departmentName,
                      value: person.name,
                    }))}
                  />
                )}
              </Panel>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Panel title="Latest handovers" padded>
              {data.handovers.length === 0 ? (
                <EmptyMessage title="No handovers recorded for this day" />
              ) : (
                <ul className="space-y-2 text-sm">
                  {data.handovers.map((h) => (
                    <li key={h.id} className="flex items-center justify-between gap-2">
                      <span>{h.departmentName}</span>
                      <Status tone={h.status === 'SEALED' ? 'done' : 'waiting'}>{h.status}</Status>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Orders and production" padded>
              <Facts
                items={[
                  ...data.ordersByStatus.map((row) => ({
                    label: row.status.replaceAll('_', ' '),
                    value: String(row.count),
                  })),
                  {
                    label: 'Goods made / expected',
                    value: `${data.production.actual} / ${data.production.expected}`,
                    total: true,
                  },
                ]}
              />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
