/** @file The batch form's arithmetic and wording, without rendering anything. */
import { describe, expect, it } from 'vitest';
import {
  againstText,
  batchAgainst,
  batchStage,
  checkDraft,
  emptyDraft,
  gapText,
  isDraft,
  type BatchDraft,
} from '../production/model';
import { batch, options, sentTransfer } from './production-fixtures';

const draft = (patch: Partial<BatchDraft> = {}): BatchDraft => ({
  ...emptyDraft(),
  materials: [{ itemId: 'flour', quantity: '64', countedLeft: '344' }],
  outputs: [{ itemId: 'loaf', quantity: '148', expectedQuantity: '150' }],
  ...patch,
});
const check = (patch: Partial<BatchDraft> = {}) => checkDraft(draft(patch), options(), 'st');
const used = (quantity: string, countedLeft: string, itemId = 'flour') => ({
  materials: [{ itemId, quantity, countedLeft }],
});

describe('checkDraft', () => {
  it('takes what was used off the store and compares the count exactly', () => {
    const line = check(used('0.1', '407.8')).materials[0]!;
    expect(line.left).toBe('407.9000');
    expect(line.gap).toBe('-0.1000');
    expect(check().materials[0]!.gap).toBe('0.0000');
    expect(check().ok).toBe(true);
  });
  it('counts wasted material as gone too', () => {
    const { materials, ok } = check({
      ...used('64', '340'),
      waste: [{ itemId: 'flour', quantity: '4', reason: 'SPOILED' }],
    });
    expect(materials[0]).toMatchObject({ left: '340.0000', gap: '0.0000' });
    expect(ok).toBe(true);
  });
  it('says how much the store has when more is asked for', () => {
    const { materials, ok } = check(used('640', '0'));
    expect(materials[0]).toMatchObject({ shortage: 'Only 408 kg in store', left: null, gap: null });
    expect(ok).toBe(false);
    // Together the used and the wasted are more than there is.
    const both = check({
      ...used('400', '0'),
      waste: [{ itemId: 'flour', quantity: '9', reason: 'SPOILED' }],
    });
    expect(both.materials[0]!.shortage).toBe('Only 408 kg in store');
    expect(both.waste[0]!.shortage).toBeNull();
  });
  it('treats a material with no stock row as none left', () => {
    expect(check(used('1', '0', 'nylon')).materials[0]!.shortage).toBe('Only 0 in store');
  });
  it.each([
    ['no material', { ...used('1', '1', '') }],
    ['a blank count', used('64', '')],
    ['a negative count', used('64', '-1')],
    ['nothing used', used('0', '408')],
    ['half a bag', used('1.5', '1', 'nylon')],
    ['half a loaf', { outputs: [{ itemId: 'loaf', quantity: '1.5', expectedQuantity: '' }] }],
    ['no goods', { outputs: [{ itemId: 'loaf', quantity: '0', expectedQuantity: '' }] }],
    [
      'half an expected loaf',
      { outputs: [{ itemId: 'loaf', quantity: '1', expectedQuantity: '2.5' }] },
    ],
    ['waste with no reason', { waste: [{ itemId: 'loaf', quantity: '1', reason: '' as const }] }],
    ['the same product twice', { outputs: [draft().outputs[0]!, draft().outputs[0]!] }],
  ])('refuses %s', (_name, patch) => {
    expect(check(patch).ok).toBe(false);
  });
  it('allows an empty expectation and a count of zero', () => {
    expect(
      check({
        ...used('408', '0'),
        outputs: [{ itemId: 'loaf', quantity: '1', expectedQuantity: '' }],
      }).ok
    ).toBe(true);
  });
});

it('drops a draft an older version of the form left behind', () => {
  expect(isDraft(draft())).toBe(true);
  expect(isDraft({ ...draft(), materials: [{ itemId: 'a', quantity: '1' }] })).toBe(false);
  expect(isDraft(null)).toBe(false);
});

it('words differences for people', () => {
  expect(againstText('-2.0000', 'EACH')).toBe('2 fewer');
  expect(againstText('-0.5000', 'KILOGRAM')).toBe('0.5 kg less');
  expect(againstText('3.0000', 'EACH')).toBe('3 more');
  expect(againstText('0.0000', 'EACH')).toBe('As expected');
  expect(gapText('-4.0000', 'KILOGRAM')).toBe('4 kg short');
  expect(gapText('1.0000', 'BAG')).toBe('1 bag over');
});

describe('a recorded batch', () => {
  const stage = (patch: Parameters<typeof batch>[0]) => batchStage(batch(patch)).text;
  it('says where it is', () => {
    expect(stage({})).toBe('Not sent yet');
    expect(stage({ transfer: sentTransfer('PENDING') })).toBe('Waiting for Dispatch');
    expect(stage({ transfer: sentTransfer('ACCEPTED') })).toBe('Accepted');
    expect(stage({ transfer: sentTransfer('CANCELLED'), status: 'REVERSED' })).toBe('Reversed');
  });
  it('says how far off Dispatch’s count was, when one figure can say it', () => {
    const [loaf] = batch().outputs;
    const transfer = sentTransfer('ACCEPTED_WITH_DISCREPANCY');
    const counted = { ...loaf!, acceptedQuantity: '146.0000' };
    expect(stage({ transfer, outputs: [counted] })).toBe('Accepted, 2 short');
    expect(stage({ transfer, outputs: [counted, { ...counted, itemId: 'pie' }] })).toBe(
      'Accepted with a difference'
    );
  });
  it('compares with what was expected only when something was', () => {
    expect(batchAgainst(batch())).toEqual({ text: '2 fewer', short: true });
    const [loaf] = batch().outputs;
    expect(
      batchAgainst(batch({ outputs: [{ ...loaf!, expectedQuantity: null, yieldVariance: null }] }))
    ).toBeNull();
  });
});
