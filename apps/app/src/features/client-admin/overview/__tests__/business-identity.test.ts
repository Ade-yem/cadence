/**
 * @file Unit tests for business identity helpers (ODX-01, ODX-02, ODX-03).
 */

import { describe, expect, it } from 'vitest';
import {
  applyDocumentTitle,
  formatRoleLabel,
  getBusinessDisplayName,
  getGreeting,
  getMonogram,
} from '../../business-identity';

describe('business identity helpers', () => {
  it('TEST-ODX-ID-001: derives a monogram from the business name', () => {
    expect(getMonogram('Grand Flourish Bakery')).toBe('GF');
    expect(getMonogram('Cadence')).toBe('C');
    expect(getMonogram('  la  maison ')).toBe('LM');
    expect(getMonogram('')).toBe('?');
  });

  it('TEST-ODX-ID-002: falls back to a neutral label, never an identifier', () => {
    expect(getBusinessDisplayName({ name: '' })).toBe('Your business');
    expect(getBusinessDisplayName({ name: '   ' })).toBe('Your business');
    expect(getBusinessDisplayName({ name: 'Grand Flourish Bakery' })).toBe('Grand Flourish Bakery');
    expect(getBusinessDisplayName({ name: '' })).not.toMatch(/Tenant [0-9a-f]{8}/);
  });

  it('TEST-ODX-ID-003: formats roles in plain words', () => {
    expect(formatRoleLabel('OWNER')).toBe('Owner');
    expect(formatRoleLabel('BRANCH_MANAGER')).toBe('Branch manager');
    expect(formatRoleLabel(undefined)).toBe('');
  });

  it('TEST-ODX-ID-004: greets by time of day and first name', () => {
    expect(getGreeting(new Date(2026, 11, 7, 8), 'Adeyemi Adejumo')).toBe('Good morning, Adeyemi');
    expect(getGreeting(new Date(2026, 11, 7, 13), 'Adeyemi Adejumo')).toBe(
      'Good afternoon, Adeyemi'
    );
    expect(getGreeting(new Date(2026, 11, 7, 19), 'Adeyemi')).toBe('Good evening, Adeyemi');
    expect(getGreeting(new Date(2026, 11, 7, 3), 'Adeyemi')).toBe('Good evening, Adeyemi');
    expect(getGreeting(new Date(2026, 11, 7, 8), '')).toBe('Welcome back');
    expect(getGreeting(new Date(2026, 11, 7, 8), undefined)).toBe('Welcome back');
  });

  it('TEST-ODX-UI-HDR-004: sets and restores the document title', () => {
    const doc = { title: 'Cadence' };
    const restore = applyDocumentTitle(doc, 'Grand Flourish Bakery · Cadence');
    expect(doc.title).toBe('Grand Flourish Bakery · Cadence');
    restore();
    expect(doc.title).toBe('Cadence');
  });
});
