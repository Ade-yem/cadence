/**
 * @file Pure, decimal-safe rules for Reports period comparison, findings, and CSV export.
 * Covers ADM-06.2, ADM-06.5, ADM-06.7, and ADM-NF-02.
 */

export interface DateRange {
  from: string;
  to: string;
}

export type FindingKind =
  | 'PRODUCT_SHORT'
  | 'MATERIAL_VARIANCE'
  | 'CASH_ACCURACY'
  | 'BEST_SELLER';

export interface ReportFinding {
  kind: FindingKind;
  title: string;
  detail: string;
  link: string;
}

export interface FindingsInput {
  products: Array<{ name: string; totalBatches: number; shortBatches: number }>;
  materials: Array<{ name: string; varianceQty: string; thresholdQty: string }>;
  cashVariance: string;
  handoverCount: number;
  topProduct: { name: string; sharePercent: string } | null;
}

const SCALE = 10_000n;
const DAY_MS = 86_400_000;

/**
 * Parses a signed decimal string into scaled BigInt (4 decimal places) without floats.
 */
export function parseScaled4(raw: string | null | undefined): bigint {
  if (!raw) return 0n;
  const trimmed = raw.trim();
  const negative = trimmed.startsWith('-');
  const unsigned = negative || trimmed.startsWith('+') ? trimmed.slice(1) : trimmed;
  const [whole = '0', frac = ''] = unsigned.split('.');
  const cleanWhole = whole.replace(/[^0-9]/g, '') || '0';
  const cleanFrac = frac.replace(/[^0-9]/g, '').padEnd(4, '0').slice(0, 4);
  const value = BigInt(cleanWhole) * SCALE + BigInt(cleanFrac);
  return negative ? -value : value;
}

/**
 * Formats a scaled BigInt (4 decimal places) as a decimal string.
 */
export function formatScaled4(value: bigint): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / SCALE;
  const frac = (abs % SCALE).toString().padStart(4, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

/**
 * Sums decimal strings exactly using BigInt arithmetic (ADM-NF-02).
 */
export function sumDecimalStrings(values: readonly (string | null | undefined)[]): string {
  let total = 0n;
  for (const v of values) total += parseScaled4(v);
  return formatScaled4(total);
}

/**
 * Computes the inclusive date range immediately preceding `[from, to]` of equal length.
 */
export function previousPeriod(from: string, to: string): DateRange {
  const start = new Date(`${from}T00:00:00.000Z`).getTime();
  const end = new Date(`${to}T00:00:00.000Z`).getTime();
  const days = Math.max(1, Math.round((end - start) / DAY_MS) + 1);
  const prevEnd = new Date(start - DAY_MS);
  const prevStart = new Date(start - days * DAY_MS);
  return {
    from: prevStart.toISOString().slice(0, 10),
    to: prevEnd.toISOString().slice(0, 10),
  };
}

/**
 * Builds "What stands out" findings from fixed, documented rules (ADM-06.5).
 * At most one finding per kind.
 */
export function buildFindings(input: FindingsInput): ReportFinding[] {
  const findings: ReportFinding[] = [];

  const shortProduct = input.products.find(
    (p) => p.shortBatches >= 3 && p.shortBatches * 2 >= p.totalBatches,
  );
  if (shortProduct) {
    findings.push({
      kind: 'PRODUCT_SHORT',
      title: `${shortProduct.name} keeps coming out short`,
      detail: `Below expected in ${shortProduct.shortBatches} of ${shortProduct.totalBatches} batches.`,
      link: '/business/reports?tab=production',
    });
  }

  const leakMaterial = input.materials.find((m) => {
    const variance = parseScaled4(m.varianceQty);
    const threshold = parseScaled4(m.thresholdQty);
    return variance < 0n && -variance > threshold;
  });
  if (leakMaterial) {
    findings.push({
      kind: 'MATERIAL_VARIANCE',
      title: `${leakMaterial.name} going faster than recorded`,
      detail: `Latest count is ${leakMaterial.varianceQty} against records.`,
      link: '/business/reports?tab=stock',
    });
  }

  if (input.handoverCount > 0) {
    const cashVar = parseScaled4(input.cashVariance);
    const status =
      cashVar === 0n ? 'balanced' : cashVar < 0n ? 'short' : 'over';
    findings.push({
      kind: 'CASH_ACCURACY',
      title: `Cash handovers ${status}`,
      detail: `Across ${input.handoverCount} handovers, total variance is ${input.cashVariance}.`,
      link: '/business/reports?tab=cash',
    });
  }

  if (input.topProduct) {
    findings.push({
      kind: 'BEST_SELLER',
      title: `Best seller: ${input.topProduct.name}`,
      detail: `${input.topProduct.sharePercent}% of sales in this period.`,
      link: '/business/reports?tab=sales',
    });
  }

  return findings;
}

/**
 * Escapes a single CSV cell and prefixes spreadsheet formula characters with `'`.
 */
export function csvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

/**
 * Builds an RFC-4180 CSV document with formula-injection protection.
 */
export function toCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ];
  return lines.join('\r\n');
}
