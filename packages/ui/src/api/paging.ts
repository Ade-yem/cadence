/**
 * @file Walks every page of an offset-paginated list endpoint.
 */
import { invalid, parseOffsetPage } from './contracts.js';
import type { ApiClient, ApiScope } from './http.js';

export const PAGE_SIZE = 100;
/** Matches the 10 000 row ceiling of `rows()`; also stops a server that never ends. */
export const MAX_PAGES = 100;

/**
 * @description Fetches all rows of a list endpoint. Fails as a whole rather than returning a partial list.
 * @throws {ApiError} `INVALID_RESPONSE` when a page does not match the request or the list is unbounded.
 */
export async function fetchAllPages<T>(
  api: ApiClient,
  path: string,
  scope: ApiScope,
  parseRow: (row: unknown) => T,
  signal?: AbortSignal
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = parseOffsetPage(
      await api.request(`${path}?page=${page}&pageSize=${PAGE_SIZE}`, {
        scope,
        ...(signal ? { signal } : {}),
      }),
      parseRow
    );
    if (response.page.page !== page || response.page.totalPages > MAX_PAGES) throw invalid();
    all.push(...response.data);
    if (page >= response.page.totalPages) return all;
  }
  throw invalid();
}
