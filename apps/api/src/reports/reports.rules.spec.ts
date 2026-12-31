/**
 * @file Unit tests for Reports period maths, findings rules, CSV escaping, and decimal sums.
 * Covers ADM-06.2, ADM-06.5, ADM-06.7, ADM-NF-02 (TEST-ADM-022, 025, 048).
 */
import { describe, expect, it } from 'vitest';
import {
  buildFindings,
  csvCell,
  previousPeriod,
  sumDecimalStrings,
  toCsv,
} from './reports.rules.js';

describe('Reports rules (ADM-06.2, 06.5, 06.7, ADM-NF-02)', () => {
  it('TEST-ADM-022: computes an equal-length previous period across a month boundary', () => {
    expect(previousPeriod('2026-12-01', '2026-12-07')).toEqual({
      from: '2026-11-24',
      to: '2026-11-30',
    });
    expect(previousPeriod('2026-12-10', '2026-12-10')).toEqual({
      from: '2026-12-09',
      to: '2026-12-09',
    });
  });

  it('TEST-ADM-025: emits findings only when each documented rule threshold is met', () => {
    // Just below thresholds -> no product short, no material leak, no cash finding
    const below = buildFindings({
      products: [{ name: 'Loaf', totalBatches: 4, shortBatches: 1 }],
      materials: [{ name: 'Flour', varianceQty: '0.5000', thresholdQty: '1.0000' }],
      cashVariance: '0.0000',
      handoverCount: 0,
      topProduct: null,
    });
    expect(below).toHaveLength(0);

    // At thresholds -> all four findings present with links
    const at = buildFindings({
      products: [{ name: 'Loaf', totalBatches: 4, shortBatches: 3 }],
      materials: [{ name: 'Flour', varianceQty: '-2.0000', thresholdQty: '1.0000' }],
      cashVariance: '-500.0000',
      handoverCount: 2,
      topProduct: { name: 'Loaf', sharePercent: '52.0' },
    });
    expect(at.map((f) => f.kind)).toEqual([
      'PRODUCT_SHORT',
      'MATERIAL_VARIANCE',
      'CASH_ACCURACY',
      'BEST_SELLER',
    ]);
    for (const f of at) {
      expect(f.link).toMatch(/^\/business\/reports/);
    }
  });

  it('TEST-ADM-019 / ADM-06.7: prefixes spreadsheet formula characters in CSV cells', () => {
    expect(csvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(csvCell('+1+2')).toBe('"\'+1+2"');
    expect(csvCell('-100')).toBe('"\'-100"');
    expect(csvCell('@cmd')).toBe('"\'@cmd"');
    expect(csvCell('Normal text')).toBe('"Normal text"');

    const csv = toCsv(['Name', 'Value'], [['Flour', '12.5000']]);
    expect(csv).toBe('"Name","Value"\r\n"Flour","12.5000"');
  });

  it('TEST-ADM-048: sums decimal strings without floating-point drift', () => {
    expect(sumDecimalStrings(['0.1', '0.2'])).toBe('0.3000');
    expect(sumDecimalStrings(['1000.0001', '2000.0002', '-0.0003'])).toBe(
      '3000.0000',
    );
  });
});
