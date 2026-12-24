import type { BookingOutcome, BookingRequest } from './calcom';
import type { Channel } from './channel';
import type { CountUsage } from './usage';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Shown to Farrukh below the reason, so he knows who filled in the details. */
const ASSISTANT_NOTE = 'Angefragt über einen KI-Assistenten (MCP).';

/** The outside world requesting an Intro Call touches. */
export interface IntroCallServices {
  /** Free Slots in a range, fresh from Cal.com. */
  slots(range: { from: Date; to: Date }): Promise<string[]>;
  book(booking: BookingRequest): Promise<BookingOutcome>;
  /** Counts outcomes for the weekly summary; never throws. */
  count: CountUsage;
}

export interface IntroCallRequest {
  /** Start of the chosen Slot, as an ISO date with offset. */
  start: string;
  name: string;
  email: string;
  timeZone: string;
  language: string;
  company: string;
  reason: string;
  link: string;
}

/**
 * Books a checked request with Cal.com and counts the outcome, for the Contact page and the MCP
 * tool alike. Each channel guards the way here itself: the form with Turnstile, the tool with
 * stricter limits (ADR 0003). The Slot is checked against Cal.com again, so only times Cal.com
 * itself offers can be booked, whatever the request says. Never throws; a failure is logged.
 */
export async function requestIntroCall(
  request: IntroCallRequest,
  channel: Channel,
  services: IntroCallServices,
): Promise<'requested' | 'slot_unavailable' | 'failed'> {
  try {
    if (!(await book(request, channel, services))) return 'slot_unavailable';
  } catch (error) {
    console.error(`Booking an Intro Call (${channel}) failed.`, error);
    await services.count('booking:failed');
    return 'failed';
  }
  await services.count(`booking:${channel}`);
  return 'requested';
}

/** Whether Cal.com took the request; false when the Slot is not free. */
async function book(
  request: IntroCallRequest,
  channel: Channel,
  services: IntroCallServices,
): Promise<boolean> {
  const start = new Date(request.start);
  const isFree = async () => {
    const free = await services.slots({ from: start, to: new Date(start.getTime() + DAY_MS) });
    return free.includes(start.toISOString());
  };
  if (!(await isFree())) return false;

  // Cal.com only knows the fields of the event type, so the link and the note join the reason.
  const reason = [
    request.reason,
    request.link && `Link: ${request.link}`,
    channel === 'assistant' && ASSISTANT_NOTE,
  ].filter(Boolean);
  const outcome = await services.book({
    start: start.toISOString(),
    name: request.name,
    email: request.email,
    timeZone: request.timeZone,
    language: request.language,
    company: request.company,
    reason: reason.join('\n\n'),
  });
  if (outcome.kind === 'requested') return true;
  // Cal.com does not say why it refuses. If the Slot is gone, someone was faster; if it is still
  // free, the request itself does not fit the event type, which no other Slot would mend.
  if (await isFree()) throw new Error(`Cal.com refused a free Slot (${outcome.status}).`);
  return false;
}
