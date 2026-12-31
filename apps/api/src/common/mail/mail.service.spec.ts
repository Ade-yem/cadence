import { describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import type { Resend } from 'resend';
import { MailService, deliverWithResend } from './mail.service.js';

describe('MailService', () => {
  it('returns SKIPPED when RESEND_API_KEY or SENDER_EMAIL is missing', async () => {
    const configService = {
      get: vi.fn().mockReturnValue(undefined),
    } as unknown as ConfigService<never, true>;
    const service = new MailService(configService);
    const result = await service.send({
      to: 'jane@cadence.test',
      subject: 'Invite',
      html: '<p>Hello</p>',
    });
    expect(result).toBe('SKIPPED');
  });

  it('returns SENT when Resend succeeds', async () => {
    const send = vi
      .fn()
      .mockResolvedValue({ data: { id: '123' }, error: null });
    const resend = { emails: { send } } as unknown as Resend;
    const result = await deliverWithResend(
      resend,
      'noreply@cadence.test',
      { to: 'jane@cadence.test', subject: 'Invite', html: '<p>Hi</p>' },
      new Logger('MailServiceTest'),
    );
    expect(result).toBe('SENT');
    expect(send).toHaveBeenCalledWith({
      from: 'noreply@cadence.test',
      to: 'jane@cadence.test',
      subject: 'Invite',
      html: '<p>Hi</p>',
    });
  });

  it('returns FAILED when Resend returns an error or throws', async () => {
    const resendError = {
      emails: {
        send: vi.fn().mockResolvedValue({
          data: null,
          error: { message: 'Invalid domain' },
        }),
      },
    } as unknown as Resend;
    expect(
      await deliverWithResend(
        resendError,
        'noreply@cadence.test',
        { to: 'jane@cadence.test', subject: 'Invite', html: '<p>Hi</p>' },
        new Logger('MailServiceTest'),
      ),
    ).toBe('FAILED');

    const resendThrow = {
      emails: {
        send: vi.fn().mockRejectedValue(new Error('Network timeout')),
      },
    } as unknown as Resend;
    expect(
      await deliverWithResend(
        resendThrow,
        'noreply@cadence.test',
        { to: 'jane@cadence.test', subject: 'Invite', html: '<p>Hi</p>' },
        new Logger('MailServiceTest'),
      ),
    ).toBe('FAILED');
  });
});
