/**
 * @file The staff accounts the e2e suite signs in as. They mirror apps/api/scripts/seed-staff.ts,
 * so run that script against the local database first. They are development fixtures only.
 */
export const PASSWORD = 'CadenceStaff123!';

export const ACCOUNTS = {
  /** Manager, who works in the Manager workspace. */
  adeyinka: { email: 'adeyinka@adehlabs.test', name: 'Adeyinka' },
  /** Receptionist, the outgoing lead in the handover scenarios. */
  adeola: { email: 'adeola@adehlabs.test', name: 'Adeola' },
  /** Second receptionist, the incoming lead who co-signs a handover. */
  tunde: { email: 'tunde@adehlabs.test', name: 'Tunde' },
  /** Dispatch officer, who sees what Reception pushes. */
  kamal: { email: 'kamal@adehlabs.test', name: 'Kamal' },
  /** Production supervisor: must never see Reception's money. */
  adedayo: { email: 'adedayo@adehlabs.test', name: 'Adedayo' },
} as const;

export type AccountKey = keyof typeof ACCOUNTS;

export const authFile = (key: AccountKey): string => `e2e/.auth/${key}.json`;
