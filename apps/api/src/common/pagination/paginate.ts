import type { OffsetPage } from '@repo/shared';

/**
 * Executes data and count queries and builds a standard `OffsetPage<T>` response.
 *
 * @param runData - Callback returning the current page's rows.
 * @param runCount - Callback returning the total matching record count.
 * @param page - 1-based page number.
 * @param pageSize - Page size (1..100).
 * @returns Standard `OffsetPage<T>` envelope.
 */
export async function paginate<T>(
  runData: () => Promise<T[]>,
  runCount: () => Promise<number>,
  page: number,
  pageSize: number,
): Promise<OffsetPage<T>> {
  const [data, totalRecords] = await Promise.all([runData(), runCount()]);
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  return {
    data,
    page: {
      page,
      pageSize,
      totalRecords,
      totalPages,
    },
  };
}
