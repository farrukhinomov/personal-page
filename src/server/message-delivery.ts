import type { Attachment } from './attachments';
import type { Channel } from './channel';
import { notificationEmail, type Email, type MessageContent } from './message-mail';
import type { CountUsage } from './usage';

/** The outside world delivering a Message touches. */
export interface MessageDelivery {
  send(email: Email): Promise<void>;
  /** Counts outcomes for the weekly summary; never throws. */
  count: CountUsage;
}

/**
 * Emails a checked Message to Farrukh and counts the outcome, for the Contact page and the MCP
 * tool alike. Each channel guards the way here itself: the form with Turnstile, the tool with
 * stricter limits (ADR 0003). Never throws; a failure is logged.
 */
export async function deliverMessage(
  message: MessageContent,
  channel: Channel,
  services: MessageDelivery,
  attachments: readonly Attachment[] = [],
): Promise<'sent' | 'failed'> {
  try {
    await services.send(notificationEmail(message, attachments, channel));
  } catch (error) {
    console.error(`Delivering a Message (${channel}) failed.`, error);
    await services.count('message:failed');
    return 'failed';
  }
  await services.count(`message:${channel}`);
  return 'sent';
}
