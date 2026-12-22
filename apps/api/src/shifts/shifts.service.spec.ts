import { describe, expect, it } from 'vitest';
import { computeVarianceLines } from './shifts.rules.js';

describe('TEST-MWP-SH-003 shift variance rules', () => {
  it('computes exact decimal variances without floating-point drift', () => {
    const result = computeVarianceLines([
      {
        kind: 'CASH',
        itemId: null,
        label: 'Cash on hand',
        currency: 'NGN',
        opening: '1000.0000',
        delta: '-200.1000',
        closing: '799.8000',
      },
      {
        kind: 'ITEM',
        itemId: 'flour',
        label: 'Flour',
        currency: null,
        opening: '50.0000',
        delta: '10.5000',
        closing: '60.5000',
      },
    ]);

    expect(result.hasVariance).toBe(true);
    expect(result.lines[0]).toMatchObject({
      expected: '799.9000',
      counted: '799.8000',
      variance: '-0.1000',
    });
    expect(result.lines[1]).toMatchObject({
      expected: '60.5000',
      counted: '60.5000',
      variance: '0.0000',
    });
  });
});
