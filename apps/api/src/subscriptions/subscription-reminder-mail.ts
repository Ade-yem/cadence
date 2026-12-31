export type SubscriptionReminderKey =
  | 'due_7d'
  | 'due_3d'
  | 'due_1d'
  | 'past_due'
  | 'grace_1d'
  | 'canceled_3d'
  | 'trial_ending'
  | 'trial_over';

export interface ReminderEmailContent {
  subject: string;
  text: string;
  html: string;
}

export interface BuildReminderEmailInput {
  reminderKey: SubscriptionReminderKey;
  businessName: string;
  planName: string;
  priceLabel: string;
  dueDateLabel: string;
  restrictDateLabel?: string;
  subscriptionUrl: string;
}

/**
 * Builds the subject, plain-text, and HTML body for a subscription renewal email.
 * All links point to the authenticated Subscription page (CPSUB-04.7) and describe
 * renewal as a manual payment rather than automatic card charging (CPSUB-06.5).
 *
 * @param input - Reminder type and tenant/plan display metadata.
 * @returns Subject, text, and HTML email content.
 */
export function buildSubscriptionReminderEmail(
  input: BuildReminderEmailInput,
): ReminderEmailContent {
  const {
    reminderKey,
    businessName,
    planName,
    priceLabel,
    dueDateLabel,
    restrictDateLabel,
    subscriptionUrl,
  } = input;

  let subject = `Subscription reminder for ${businessName}`;
  let lead = `Your ${planName} plan (${priceLabel}) is due on ${dueDateLabel}.`;

  switch (reminderKey) {
    case 'due_7d':
      subject = `Your ${planName} plan is due in 7 days`;
      lead = `Your ${planName} plan (${priceLabel}) for ${businessName} ends on ${dueDateLabel}. Pay on Cadence to keep full access — cards are never charged automatically.`;
      break;
    case 'due_3d':
      subject = `Your ${planName} plan is due in 3 days`;
      lead = `Your ${planName} plan (${priceLabel}) for ${businessName} ends on ${dueDateLabel}. Please pay before the due date to avoid interruption.`;
      break;
    case 'due_1d':
      subject = `Your ${planName} plan is due tomorrow`;
      lead = `Tomorrow (${dueDateLabel}) is the last day of your current ${planName} period (${priceLabel}) for ${businessName}.`;
      break;
    case 'past_due':
      subject = `Payment due: ${businessName} grace period started`;
      lead = `Your ${planName} plan (${priceLabel}) was due on ${dueDateLabel}. Changes will be paused on ${restrictDateLabel ?? dueDateLabel} unless payment is confirmed.`;
      break;
    case 'grace_1d':
      subject = `Final reminder: changes pause tomorrow for ${businessName}`;
      lead = `Only 1 day remains in your grace period. Pay ${priceLabel} for ${planName} today to keep your staff working without interruption.`;
      break;
    case 'canceled_3d':
      subject = `Your cancelled ${planName} plan ends in 3 days`;
      lead = `Your cancelled ${planName} plan for ${businessName} ends on ${dueDateLabel}. After that, changes will be paused and you can still read your records.`;
      break;
    case 'trial_ending':
      subject = `Your Cadence trial ends in 3 days`;
      lead = `Your free trial for ${businessName} ends on ${dueDateLabel}. Choose a plan on Cadence to keep making changes.`;
      break;
    case 'trial_over':
      subject = `Your Cadence trial has ended`;
      lead = `Your free trial for ${businessName} ended on ${dueDateLabel}. Changes will be paused on ${restrictDateLabel ?? dueDateLabel} unless you pay for a plan.`;
      break;
  }

  const text = `${lead}\n\nManage your subscription (sign in required): ${subscriptionUrl}\n`;
  const html = `<!doctype html>
<html lang="en">
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #111827; line-height: 1.5;">
    <div style="max-width: 560px; margin: 0 auto; padding: 24px;">
      <h1 style="font-size: 20px; margin: 0 0 12px;">${subject}</h1>
      <p style="margin: 0 0 16px;">${lead}</p>
      <p style="margin: 0 0 24px;">
        <a href="${subscriptionUrl}" style="display: inline-block; background: #111827; color: #ffffff; padding: 10px 18px; border-radius: 6px; text-decoration: none; font-weight: 600;">
          Open Subscription page
        </a>
      </p>
      <p style="font-size: 13px; color: #6b7280; margin: 0;">
        You will be asked to sign in before opening the payment page. Renewals are paid each period; Cadence never charges your card automatically.
      </p>
    </div>
  </body>
</html>`;

  return { subject, text, html };
}
