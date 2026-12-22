/**
 * @file TEST-OPW-CA-001/002/006: list envelopes, audit cursors and page walking.
 */
import { describe, it, expect, vi } from 'vitest';
import fixtures from '../../../test-fixtures/api-responses.json';
import {
  parseOffsetPage,
  parseKeysetPage,
  parseBranch,
  parseDepartment,
  parseItem,
  parseSupplier,
  parseCustomer,
} from '@repo/ui/api/contracts';
import { fetchAllPages, MAX_PAGES } from '@repo/ui/api/paging';
import type { ApiClient } from '@repo/ui/api/http';

const invalid = { code: 'INVALID_RESPONSE' };
const id = (value: unknown) => value;
const page = (n: number, totalPages: number, rows: unknown[] = [], pageSize = 100) => ({
  data: rows,
  page: { page: n, pageSize, totalPages, totalRecords: rows.length },
});

describe('TEST-OPW-CA-001 offset envelope', () => {
  it.each([
    ['branches', parseBranch],
    ['departments', parseDepartment],
    ['items', parseItem],
    ['suppliers', parseSupplier],
    ['customers', parseCustomer],
  ] as const)('parses the captured %s response', (key, parse) => {
    const result = parseOffsetPage<unknown>(fixtures[key], parse);
    expect(result.data.length).toBe(fixtures[key].data.length);
    expect(result.page).toEqual(fixtures[key].page);
  });

  it.each([
    ['a bare array', []],
    ['null', null],
    ['a missing page', { data: [] }],
    ['a missing data array', { page: { page: 1, pageSize: 1, totalPages: 1, totalRecords: 0 } }],
    ['a non-array data', { data: {}, page: page(1, 1).page }],
    ['a zero page number', page(0, 1)],
    ['a fractional page size', { data: [], page: { ...page(1, 1).page, pageSize: 2.5 } }],
    ['a negative total', { data: [], page: { ...page(1, 1).page, totalRecords: -1 } }],
    ['a string total', { data: [], page: { ...page(1, 1).page, totalRecords: '3' } }],
  ])('rejects %s', (_name, value) => {
    expect(() => parseOffsetPage(value, id)).toThrow(expect.objectContaining(invalid));
  });

  it('rejects a page whose rows fail the row parser', () => {
    expect(() => parseOffsetPage(page(1, 1, [{ nope: true }]), parseBranch)).toThrow();
  });
});

describe('TEST-OPW-CA-002 keyset envelope', () => {
  it('parses the captured audit response including its cursor', () => {
    const result = parseKeysetPage(fixtures.auditEvents, id);
    expect(result.data).toHaveLength(fixtures.auditEvents.data.length);
    expect(result.page.nextCursor).toBe(fixtures.auditEvents.page.nextCursor);
  });

  it('accepts a null cursor as the last page', () => {
    expect(
      parseKeysetPage({ data: [], page: { limit: 50, nextCursor: null } }, id).page.nextCursor
    ).toBeNull();
  });

  it.each([
    ['a bare array', []],
    ['a missing page', { data: [] }],
    ['a numeric cursor', { data: [], page: { limit: 50, nextCursor: 4 } }],
    ['an absent cursor', { data: [], page: { limit: 50 } }],
    ['an absent limit', { data: [], page: { nextCursor: null } }],
  ])('rejects %s', (_name, value) => {
    expect(() => parseKeysetPage(value, id)).toThrow(expect.objectContaining(invalid));
  });
});

describe('TEST-OPW-CA-006 page walking', () => {
  const scope = { tenantId: 't' };
  const apiFor = (respond: (path: string) => unknown) => ({
    request: vi.fn<ApiClient['request']>(async (path) => respond(path)),
  });

  it('requests every page and concatenates rows in order', async () => {
    const api = apiFor((path) =>
      path.includes('page=1')
        ? page(1, 3, ['a', 'b'])
        : path.includes('page=2')
          ? page(2, 3, ['c', 'd'])
          : page(3, 3, ['e'])
    );
    expect(await fetchAllPages(api, '/api/v1/branches', scope, (v) => v)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ]);
    expect(api.request.mock.calls.map(([p]) => p)).toEqual([
      '/api/v1/branches?page=1&pageSize=100',
      '/api/v1/branches?page=2&pageSize=100',
      '/api/v1/branches?page=3&pageSize=100',
    ]);
    expect(api.request.mock.calls[0]![1]).toMatchObject({ scope });
  });

  it('handles an empty list, which the API reports as one empty page', async () => {
    const api = apiFor(() => page(1, 1));
    expect(await fetchAllPages(api, '/api/v1/roles', scope, id)).toEqual([]);
    expect(api.request).toHaveBeenCalledTimes(1);
  });

  it('rejects a server that answers with a different page than requested', async () => {
    const api = apiFor(() => page(1, 3, ['a']));
    await expect(fetchAllPages(api, '/api/v1/staff', scope, id)).rejects.toMatchObject(invalid);
  });

  it('gives up instead of looping when the page count is unbounded', async () => {
    let n = 0;
    const api = apiFor(() => page((n += 1), 1_000_000, ['x']));
    await expect(fetchAllPages(api, '/api/v1/staff', scope, id)).rejects.toMatchObject(invalid);
    expect(api.request.mock.calls.length).toBeLessThanOrEqual(MAX_PAGES);
  });

  it('forwards the abort signal to every request', async () => {
    const api = apiFor((path) => (path.includes('page=1') ? page(1, 2, ['a']) : page(2, 2, ['b'])));
    const { signal } = new AbortController();
    await fetchAllPages(api, '/api/v1/items', scope, id, signal);
    for (const [, options] of api.request.mock.calls) expect(options?.signal).toBe(signal);
  });

  it('surfaces a failure on a later page rather than returning a partial list', async () => {
    const api = apiFor((path) => {
      if (path.includes('page=2')) throw new Error('boom');
      return page(1, 2, ['a']);
    });
    await expect(fetchAllPages(api, '/api/v1/items', scope, id)).rejects.toThrow('boom');
  });
});
