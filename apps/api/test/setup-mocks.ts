import { vi } from 'vitest';

/**
 * Global test mock for the `resend` SDK so unit and E2E suites never send
 * real emails or make external HTTP calls to Resend even when `RESEND_API_KEY`
 * is present in `.env`. Individual test files may override this mock with
 * their own `vi.mock('resend', ...)` when asserting on email payloads.
 */
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(function () {
    return {
      emails: {
        send: vi.fn().mockResolvedValue({
          data: { id: 'mock-resend-email-id' },
          error: null,
          headers: null,
        }),
      },
    };
  }),
}));
