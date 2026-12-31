/**
 * @file The staff accounts the e2e suite signs in as. They mirror apps/api/scripts/seed-staff.ts,
 * so run that script against the local database first. They are development fixtures only.
 */
export const PASSWORD = 'CadenceStaff123!';

export const ACCOUNTS = {
  /** Business owner, who works in the Business Admin area. */
  owner: { email: 'owner@adehlabs.test', name: 'OwnerE2E' },
  /** Manager, who works in the Manager workspace. */
  adeyinka: { email: 'adeyinka@adehlabs.test', name: 'Adeyinka' },
  /** Receptionist, the outgoing lead in the handover scenarios. */
  adeola: { email: 'adeola@adehlabs.test', name: 'Adeola' },
  /** Second receptionist, the incoming lead who co-signs a handover. */
  tunde: { email: 'tunde@adehlabs.test', name: 'Tunde' },
  /** Dispatch officer, who sees what Reception pushes. */
  kamal: { email: 'kamal@adehlabs.test', name: 'Kamal' },
  /** Second dispatch lead, who accepts a Dispatch handover. */
  ngozi: { email: 'ngozi@adehlabs.test', name: 'Ngozi' },
  /** Production supervisor: must never see Reception's money. */
  adedayo: { email: 'adedayo@adehlabs.test', name: 'Adedayo' },
  /** Second production lead, who accepts a Production handover. */
  bola: { email: 'bola@adehlabs.test', name: 'Bola' },
} as const;

export type AccountKey = keyof typeof ACCOUNTS;

export const authFile = (key: AccountKey): string => `e2e/.auth/${key}.json`;

/** What the specs sell, and to whom. `data.setup.ts` creates whatever is missing. */
export const PRODUCTS = [
  { name: 'Family Loaf', sku: 'E2E-LOAF', price: '1200' },
  { name: 'Butter Croissant', sku: 'E2E-CROISSANT', price: '450' },
  { name: 'Sourdough Boule', sku: 'E2E-SOURDOUGH', price: '2500' },
] as const;
/** What Production makes them from. */
export const MATERIALS = [
  { name: 'Flour', sku: 'E2E-FLOUR' },
  { name: 'Sugar', sku: 'E2E-SUGAR' },
] as const;
export const REGULAR = { name: 'Grand Cafe', phone: '0800 555 0142' } as const;
