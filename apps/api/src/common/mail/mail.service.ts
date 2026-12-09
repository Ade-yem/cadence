import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import type { EnvironmentVariables } from '../../config/environment.js';

export type MailDeliveryStatus = 'SENT' | 'SKIPPED' | 'FAILED';

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
}

/**
 * Sends an email via Resend and returns a delivery status without throwing.
 *
 * @param resend - Optional Resend client instance.
 * @param from - Verified sender email address.
 * @param input - Email recipient, subject, and HTML body.
 * @param logger - Logger instance for recording delivery outcomes.
 * @returns Delivery status: `'SENT'`, `'SKIPPED'`, or `'FAILED'`.
 */
export async function deliverWithResend(
  resend: Resend | null,
  from: string | undefined,
  input: SendMailInput,
  logger: Logger,
): Promise<MailDeliveryStatus> {
  if (!resend || !from) {
    logger.warn(
      `Skipping email ("${input.subject}") because RESEND_API_KEY or SENDER_EMAIL is not configured.`,
    );
    return 'SKIPPED';
  }

  try {
    const { error } = await resend.emails.send({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
    });

    if (error) {
      logger.error(
        `Failed to send "${input.subject}" email: ${error.message}`,
      );
      return 'FAILED';
    }

    logger.log(`Email ("${input.subject}") sent successfully.`);
    return 'SENT';
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error(`Failed to send "${input.subject}" email: ${message}`);
    return 'FAILED';
  }
}

/**
 * Transactional email delivery service backed by Resend.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(
    private readonly configService: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Sends a transactional email and returns its delivery status.
   *
   * @param input - Recipient, subject, and HTML body.
   * @returns `'SENT'` when delivered, `'SKIPPED'` when Resend is unconfigured, or `'FAILED'` on provider error.
   */
  async send(input: SendMailInput): Promise<MailDeliveryStatus> {
    const apiKey = process.env.RESEND_API_KEY;
    const senderEmail =
      process.env.SENDER_EMAIL ??
      this.configService.get('SENDER_EMAIL', { infer: true });
    const resend = apiKey ? new Resend(apiKey) : null;
    return deliverWithResend(resend, senderEmail, input, this.logger);
  }
}
