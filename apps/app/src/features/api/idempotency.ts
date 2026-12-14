/**
 * @file Keeps one `Idempotency-Key` per distinct submission.
 */

/**
 * @description Returns a key cache: resubmitting identical input reuses the key, so a retry after a
 * lost response cannot create a second record. Changed input gets a new key.
 */
export function createKeyCache(): { keyFor: (payload: unknown) => string; reset: () => void } {
  let current: { payload: string; key: string } | null = null;
  return {
    keyFor(payload) {
      const serialized = JSON.stringify(payload);
      if (current?.payload !== serialized)
        current = { payload: serialized, key: globalThis.crypto.randomUUID() };
      return current.key;
    },
    reset() {
      current = null;
    },
  };
}
