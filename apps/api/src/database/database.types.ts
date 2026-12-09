import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export type Database = NodePgDatabase;

/**
 * Extracts typed rows from a Drizzle `execute()` result across Drizzle 1.0 RC return union shapes.
 */
export function extractRows<T = Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  const withRows = result as { rows?: T[] } | null | undefined;
  return withRows?.rows ?? [];
}
