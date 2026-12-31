/**
 * @file Reports page backed by `/api/v1/reports/:view` and `/api/v1/reports/:view.csv`.
 * Covers ADM-06.1..06.7 with period comparison, findings, bar chart + table, and CSV download.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  BarChart,
  Button,
  EmptyMessage,
  FilterTabs,
  Notice,
  PageHeader,
  Panel,
  PeriodFigure,
  TextField,
  WorkList,
} from '@repo/ui/kit';
import { useTenant } from '../context/tenant-context';
import { PermissionGate } from '../components/PermissionGate';
import { CLIENT_PERMISSIONS, hasClientPermission } from '../permissions';

type ReportTab = 'summary' | 'sales' | 'production' | 'stock' | 'cash';
type RangePreset = 'day' | '7' | '30' | 'custom';

interface ReportResponse {
  view: ReportTab;
  period: { from: string; to: string };
  previousPeriod: { from: string; to: string };
  totals: {
    sales: { current: string; previous: string };
    expenses: { current: string; previous: string };
    net: { current: string; previous: string };
    cashVariance: { current: string; handoverCount: number };
  };
  findings: Array<{ kind: string; title: string; detail: string; link: string }>;
  salesByProduct: Array<{ name: string; quantity: string; total: string }>;
  productionByProduct: Array<{
    name: string;
    totalBatches: number;
    shortBatches: number;
    actual: string;
    expected: string;
  }>;
  stockVariances: Array<{ name: string; varianceQty: string }>;
}

const TABS: Array<{ value: ReportTab; label: string }> = [
  { value: 'summary', label: 'Summary' },
  { value: 'sales', label: 'Sales' },
  { value: 'production', label: 'Production' },
  { value: 'stock', label: 'Stock' },
  { value: 'cash', label: 'Cash & shifts' },
];

function dateDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function ReportsHistoryPage(): React.ReactElement {
  const { actor, api, businessId } = useTenant();
  const canView = hasClientPermission(actor, CLIENT_PERMISSIONS.REPORTS_VIEW);

  const [tab, setTab] = useState<ReportTab>('summary');
  const [preset, setPreset] = useState<RangePreset>('7');
  const [from, setFrom] = useState(() => dateDaysAgo(6));
  const [to, setTo] = useState(() => dateDaysAgo(0));

  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (next: RangePreset) => {
    setPreset(next);
    const today = dateDaysAgo(0);
    if (next === 'day') {
      setFrom(today);
      setTo(today);
    } else if (next === '7') {
      setFrom(dateDaysAgo(6));
      setTo(today);
    } else if (next === '30') {
      setFrom(dateDaysAgo(29));
      setTo(today);
    }
  };

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ from, to });
      const res = (await api.request(`/api/v1/reports/${tab}?${qs}`, {
        scope: { tenantId: businessId },
      })) as ReportResponse;
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this report.');
    } finally {
      setLoading(false);
    }
  }, [api, businessId, canView, from, tab, to]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canView) {
    return <PermissionGate permission={CLIENT_PERMISSIONS.REPORTS_VIEW} />;
  }

  const downloadCsv = () => {
    const qs = new URLSearchParams({ from, to });
    window.open(`/api/v1/reports/${tab}.csv?${qs}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Calculated live from recorded movements and compared against the previous equal period."
        actions={
          <Button icon={<Download size={16} aria-hidden="true" />} onClick={downloadCsv}>
            Download CSV
          </Button>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <FilterTabs
          label="Report view"
          value={tab}
          onChange={(v) => setTab(v as ReportTab)}
          items={TABS}
        />
        <div className="flex flex-wrap items-end gap-3">
          <FilterTabs
            label="Period"
            value={preset}
            onChange={(v) => applyPreset(v as RangePreset)}
            items={[
              { value: 'day', label: 'Today' },
              { value: '7', label: '7 days' },
              { value: '30', label: '30 days' },
              { value: 'custom', label: 'Dates' },
            ]}
          />
          {preset === 'custom' && (
            <div className="flex items-end gap-2">
              <TextField label="From" type="date" value={from} onChange={setFrom} />
              <TextField label="To" type="date" value={to} onChange={setTo} />
            </div>
          )}
        </div>
      </div>

      {error && (
        <Notice
          tone="problem"
          title="Could not load report"
          action={<Button onClick={() => void load()}>Try again</Button>}
        >
          {error}
        </Notice>
      )}

      {loading && !data && (
        <Panel title="Loading report" padded>
          <p className="text-sm text-on-surface-variant">Calculating figures from the ledgers…</p>
        </Panel>
      )}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <PeriodFigure
              label="Sales"
              value={data.totals.sales.current}
              previous={data.totals.sales.previous}
            />
            <PeriodFigure
              label="Expenses"
              value={data.totals.expenses.current}
              previous={data.totals.expenses.previous}
            />
            <PeriodFigure
              label="Net"
              value={data.totals.net.current}
              previous={data.totals.net.previous}
            />
          </div>

          {data.findings.length > 0 && (
            <Panel title="What stands out" padded>
              <WorkList
                items={data.findings.map((f) => ({
                  id: f.kind,
                  title: f.title,
                  detail: f.detail,
                  action: (
                    <Button
                      tone="plain"
                      onClick={() => {
                        const target = f.link.split('tab=')[1] as ReportTab | undefined;
                        if (target) setTab(target);
                      }}
                    >
                      Open
                    </Button>
                  ),
                }))}
              />
            </Panel>
          )}

          {tab === 'sales' && (
            <Panel title="Sales by product" padded>
              {data.salesByProduct.length === 0 ? (
                <EmptyMessage title="No sales in this period" />
              ) : (
                <BarChart
                  title="Product sales"
                  valueLabel="Total"
                  data={data.salesByProduct.map((p) => ({
                    label: p.name,
                    value: Number(p.total) || 0,
                    displayValue: p.total,
                  }))}
                />
              )}
            </Panel>
          )}

          {tab === 'production' && (
            <Panel title="Production output" padded>
              {data.productionByProduct.length === 0 ? (
                <EmptyMessage title="No batches in this period" />
              ) : (
                <BarChart
                  title="Output made by product"
                  valueLabel="Made"
                  data={data.productionByProduct.map((b) => ({
                    label: b.name,
                    value: Number(b.actual) || 0,
                    displayValue: `${b.actual} (expected ${b.expected})`,
                  }))}
                />
              )}
            </Panel>
          )}

          {tab === 'stock' && (
            <Panel title="Stock differences" padded>
              {data.stockVariances.length === 0 ? (
                <EmptyMessage title="No stock counts in this period" />
              ) : (
                <BarChart
                  title="Count variances"
                  valueLabel="Difference"
                  data={data.stockVariances.map((s) => ({
                    label: s.name,
                    value: Number(s.varianceQty) || 0,
                    displayValue: s.varianceQty,
                  }))}
                />
              )}
            </Panel>
          )}

          {tab === 'cash' && (
            <Panel title="Cash and shifts" padded>
              <PeriodFigure
                label={`Total cash variance (${data.totals.cashVariance.handoverCount} handovers)`}
                value={data.totals.cashVariance.current}
              />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
