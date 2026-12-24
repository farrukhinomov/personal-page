import { BOOKING_WINDOW_DAYS, parseBooking } from './booking';
import { requestIntroCall, type IntroCallServices } from './intro-call';
import type { RateLimitResult } from './rate-limit';
import { rateLimitedResponse } from './rate-limit';
import { errorResponse, okResponse } from './responses';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The outside world a booking touches, injected so tests run without network. */
export interface BookingServices extends IntroCallServices {
  verifyTurnstile(token: string, ip: string): Promise<boolean>;
  rateLimit(ip: string): Promise<RateLimitResult>;
}

/** The days the Contact page offers: from today for the booking window. */
export function bookingWindow(now: Date): { from: Date; to: Date } {
  return { from: now, to: new Date(now.getTime() + BOOKING_WINDOW_DAYS * DAY_MS) };
}

/**
 * Free Slots for the Contact page. A short CDN cache keeps Cal.com from being asked per view. The
 * CDN caches per URL, so a query string, which the page never sends, is refused: otherwise random
 * ones would skip the cache and reach Cal.com on every request.
 */
export async function handleSlots(
  url: URL,
  slots: BookingServices['slots'],
  now: Date = new Date(),
): Promise<Response> {
  if (url.search) {
    return errorResponse(400, 'invalid_input', 'This endpoint takes no parameters.');
  }
  try {
    const free = await slots(bookingWindow(now));
    return Response.json(
      { ok: true, slots: free },
      {
        headers: { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' },
      },
    );
  } catch (error) {
    console.error('Loading Slots from Cal.com failed.', error);
    // Cached briefly too, so an outage does not turn every page view into a Cal.com request.
    return errorResponse(502, 'slots_unavailable', 'Free times could not be loaded.', {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=10' },
    });
  }
}

/**
 * Handles one Intro Call request. Cheap checks run first; a booking counts against the daily
 * limit only once Turnstile has passed.
 */
export async function handleBooking(
  body: unknown,
  ip: string,
  services: BookingServices,
): Promise<Response> {
  const parsed = parseBooking(body);
  // Bots get the same answer as people, so they cannot tell the honeypot caught them.
  if (parsed.kind === 'bot') return okResponse();
  if (parsed.kind === 'invalid') {
    return errorResponse(422, 'invalid_input', 'Some fields are invalid.', {
      fields: parsed.fields,
    });
  }
  const booking = parsed.value;

  if (!(await services.verifyTurnstile(booking.turnstileToken, ip))) {
    return errorResponse(403, 'verification_failed', 'The bot check failed. Please try again.');
  }

  const limit = await services.rateLimit(ip);
  if (!limit.allowed) return rateLimitedResponse(limit.retryAfterSeconds);

  switch (await requestIntroCall({ ...booking, language: booking.locale }, 'form', services)) {
    case 'requested':
      return okResponse();
    case 'slot_unavailable':
      return errorResponse(409, 'slot_unavailable', 'This time is no longer free.');
    case 'failed':
      return errorResponse(502, 'booking_failed', 'The Intro Call could not be booked.');
  }
}
