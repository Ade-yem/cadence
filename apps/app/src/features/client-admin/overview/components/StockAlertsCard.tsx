import { PERMISSION_KEYS, type InventoryBalanceDto } from '@repo/shared';
import { parseItem, parseOffsetPage } from '@repo/ui/api/contracts';
import { fetchAllPages } from '@repo/ui/api/paging';
import { scaled } from '../../../api/decimal';
import { parseIncident, parseInventoryBalance } from '../../../api/operations';
import { useRecord } from '../../components/useRecord';
import { useTenant } from '../../context/tenant-context';
import { ledgerDate, statusLabel, useOperationScope } from '../../operations/operation-data';
import { OperationPanel, OperationState } from '../../operations/OperationPanel';

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

export function StockAlertsCard() {
  const { actor, businessId } = useTenant();
  const permissions = actor?.permissions ?? [];
  const canReadStock =
    permissions.includes(PERMISSION_KEYS.INVENTORY_RAW_READ) ||
    permissions.includes(PERMISSION_KEYS.INVENTORY_READ);

  if (
    !canReadStock ||
    !permissions.includes(PERMISSION_KEYS.INCIDENTS_READ) ||
    !permissions.includes(PERMISSION_KEYS.ITEMS_READ)
  )
    return null;

  return <StockAlerts key={JSON.stringify([businessId, actor?.id, permissions])} />;
}

function StockAlerts() {
  const { departments } = useTenant();
  const { api, scope } = useOperationScope();
  const state = useRecord(
    async () => {
      const [incidentResponse, balances, items] = await Promise.all([
        api.request('/api/v1/incidents?page=1&pageSize=25', { scope }),
        fetchAllPages(api, '/api/v1/inventory/balances', scope, parseInventoryBalance),
        fetchAllPages(api, '/api/v1/items', scope, parseItem),
      ]);
      const now = Date.now();
      const incidents = parseOffsetPage(incidentResponse, parseIncident).data.filter(
        ({ createdAt }) => {
          const age = now - Date.parse(createdAt);
          return age >= 0 && age <= SEVEN_DAYS;
        }
      );
      const activeItems = new Set(
        items.filter((item) => item.status === 'ACTIVE').map((item) => item.id)
      );
      const zeroBalances = balances.filter(
        (balance) => activeItems.has(balance.itemId) && scaled(balance.quantity) === 0n
      );
      const zeroByDepartment = new Map<string, InventoryBalanceDto[]>();
      for (const balance of zeroBalances) {
        const departmentBalances = zeroByDepartment.get(balance.departmentId) ?? [];
        departmentBalances.push(balance);
        zeroByDepartment.set(balance.departmentId, departmentBalances);
      }
      return { incidents, zeroByDepartment };
    },
    true,
    'Could not load stock alerts.'
  );
  const data = state.data;
  return (
    <OperationPanel title="Stock alerts">
      <p className="text-body-md text-on-surface-variant">
        Zero stock and incidents from the last 7 days
      </p>
      <OperationState
        {...state}
        loading={data === null && !state.error}
        emptyTitle={
          data && !data.incidents.length && !data.zeroByDepartment.size
            ? 'No stock alerts'
            : undefined
        }
        retry={state.reload}
      >
        {data && (
          <div className="space-y-gutter-md">
            {data.incidents.length > 0 && (
              <ul aria-label="Recent incidents" className="space-y-gutter-sm">
                {data.incidents.map((incident) => (
                  <li
                    key={incident.id}
                    className="rounded-lg bg-tertiary-container p-gutter-md text-on-tertiary-container"
                  >
                    <strong className="text-label-lg">{statusLabel(incident.type)}</strong>
                    <p className="text-body-md">
                      {departments.find(({ id }) => id === incident.departmentId)?.name ??
                        incident.departmentId}
                      {' · '}
                      <time dateTime={incident.createdAt}>{ledgerDate(incident.createdAt)}</time>
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {[...data.zeroByDepartment].map(([departmentId, balances]) => (
              <div key={departmentId} className="rounded-lg bg-surface-container-low p-gutter-md">
                <h3 className="text-title-md">{balances[0].departmentName}</h3>
                <ul className="mt-gutter-sm space-y-gutter-xs text-body-md">
                  {balances.map((balance) => (
                    <li key={balance.itemId} className="flex justify-between gap-gutter-md">
                      <span>{balance.itemName}</span>
                      <span className="font-mono">0 {statusLabel(balance.uom)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </OperationState>
    </OperationPanel>
  );
}
