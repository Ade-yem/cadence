/** @file Production records as the API returns them. */
import type { ProductionBatchDto, ProductionOptionsDto, ProductionSummaryDto } from '@repo/shared';

export const PRODUCER = [
  'items:read',
  'production:read',
  'production:create',
  'transfer:create',
  'shifts:read',
  'shifts:open',
  'shifts:seal',
];

export const options = (patch: Partial<ProductionOptionsDto> = {}): ProductionOptionsDto => ({
  materials: [
    { id: 'flour', name: 'Flour', uom: 'KILOGRAM', reorderLevel: null },
    { id: 'nylon', name: 'Bread nylon', uom: 'EACH', reorderLevel: null },
  ],
  products: [
    { id: 'loaf', name: 'Family Loaf', uom: 'EACH' },
    { id: 'pie', name: 'Meat Pie', uom: 'EACH' },
  ],
  stores: [{ id: 'st', name: 'Main Store' }],
  dispatch: [{ id: 'di', name: 'Dispatch Bay' }],
  stock: [{ departmentId: 'st', itemId: 'flour', quantity: '408.0000' }],
  ...patch,
});

export const batch = (patch: Partial<ProductionBatchDto> = {}): ProductionBatchDto => ({
  id: 'b1',
  number: 'BAT-000061',
  branchId: 'br-1',
  departmentId: 'dep-1',
  sourceDepartmentId: 'st',
  destinationDepartmentId: null,
  status: 'POSTED',
  notes: null,
  differenceReason: null,
  reversalReason: null,
  shiftId: null,
  createdByMembershipId: 'm1',
  createdByName: 'Adedayo',
  createdAt: '2026-12-10T10:00:00.000Z',
  transfer: null,
  materials: [
    {
      itemId: 'flour',
      itemName: 'Flour',
      uom: 'KILOGRAM',
      quantity: '64.0000',
      expectedLeft: '344.0000',
      countedLeft: '344.0000',
    },
  ],
  outputs: [
    {
      itemId: 'loaf',
      itemName: 'Family Loaf',
      uom: 'EACH',
      quantity: '148.0000',
      expectedQuantity: '150.0000',
      yieldVariance: '-2.0000',
      yieldVariancePercent: '-1.3333',
      acceptedQuantity: null,
    },
  ],
  waste: [],
  ...patch,
});

export const sentTransfer = (
  status: NonNullable<ProductionBatchDto['transfer']>['status']
): ProductionBatchDto['transfer'] => ({
  id: 't1',
  number: 'TRF-000061',
  status,
  sentAt: '2026-12-10T10:20:00.000Z',
  sentByName: 'Adedayo',
});

export const summary = (patch: Partial<ProductionSummaryDto> = {}): ProductionSummaryDto => ({
  batches: 2,
  sent: 1,
  products: [
    {
      itemId: 'loaf',
      itemName: 'Family Loaf',
      uom: 'EACH',
      made: '148.0000',
      expected: '150.0000',
      difference: '-2.0000',
    },
  ],
  waste: [{ itemId: 'loaf', itemName: 'Family Loaf', uom: 'EACH', quantity: '3.0000' }],
  ...patch,
});
