import { errorResponse } from './responses';

/**
 * Per-IP daily limits for everything that reaches Farrukh's calendar or inbox (issue #13).
 * The counters live in Upstash Redis; see `upstash.ts` for the connection.
 */

/** One daily limit, and what it does while Redis gives no answer. */
export interface LimitPolicy {
  perDay: number;
  /**
   * `allow` where something else still guards the way (Turnstile, Cal.com approval), so an outage
   * does not lock every Visitor out; `refuse` where the limit is the only guard.
   */
  withoutRedis: 'allow' | 'refuse';
}

/** How often each action may happen per day; per IP, unless the entry says otherwise. */
export const RATE_LIMITS = {
  booking: { perDay: 3, withoutRedis: 'allow' },
  message: { perDay: 10, withoutRedis: 'allow' },
  mcpMessage: { perDay: 3, withoutRedis: 'refuse' },
  /** Per recipient address, not per IP: at most three confirmations a day, however many senders. */
  confirmation: { perDay: 3, withoutRedis: 'allow' },
  /**
   * For all AI assistants together, keyed by `ALL_CLIENTS`: assistants of one provider share
   * IPs, and without Turnstile these caps bound what reaches Farrukh and Cal.com's emails.
   */
  mcpMessageTotal: { perDay: 20, withoutRedis: 'refuse' },
  mcpBookingTotal: { perDay: 10, withoutRedis: 'refuse' },
} as const satisfies Record<string, LimitPolicy>;

/** The key of limits that count every client together. */
export const ALL_CLIENTS = 'all';

export type RateLimitedAction = keyof typeof RATE_LIMITS;

export const RATE_LIMITED_ACTIONS = Object.keys(RATE_LIMITS) as RateLimitedAction[];

/** The part of an Upstash `Ratelimit` this module uses, so tests can pass a fake. */
export interface Limiter {
  /** Upstash answers `success: true` with the reason `timeout` when Redis stays silent. */
  limit(
    identifier: string,
  ): Promise<{ success: boolean; remaining: number; reset: number; reason?: string | undefined }>;
}

export type RateLimitResult =
  { allowed: true; remaining: number } | { allowed: false; retryAfterSeconds: number };

/** IPv6 groups in a /64 network prefix, the block one household or server usually gets. */
const IPV6_PREFIX_GROUPS = 4;

/**
 * The address a limit counts against (an email address passes through as it is). IPv6 clients usually control a whole /64 network, so a
 * limit per full address could be dodged by switching addresses; IPv4 stays as it is.
 */
export function clientKey(ip: string): string {
  const address = ip.trim().toLowerCase().split('%')[0] ?? '';
  if (!address.includes(':')) return address;
  const mappedIpv4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mappedIpv4?.[1]) return mappedIpv4[1];

  const [head = '', tail] = address.split('::');
  const headGroups = head ? head.split(':') : [];
  const tailGroups = tail ? tail.split(':') : [];
  const zeros = Array<string>(Math.max(0, 8 - headGroups.length - tailGroups.length)).fill('0');
  const groups = tail === undefined ? headGroups : [...headGroups, ...zeros, ...tailGroups];
  const prefix = groups
    .slice(0, IPV6_PREFIX_GROUPS)
    .map((group) => parseInt(group || '0', 16).toString(16));
  return `${prefix.join(':')}::/64`;
}

/**
 * Keys the counter by an HMAC of the client address, so Redis never holds an IP. Without the
 * secret the hashes cannot be reversed by trying every IPv4 address. They are still
 * pseudonymous personal data, so the keys expire: Upstash's sliding window keeps a key for two
 * windows, so at most two days (as the privacy policy says).
 */
export async function hashClient(ip: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(clientKey(ip)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Counts one attempt for this client. When Redis fails or does not answer in time, the error is
 * logged and the action's policy decides.
 */
export async function checkRateLimit(
  limiter: Limiter,
  ip: string,
  secret: string,
  { withoutRedis, now = Date.now() }: Pick<LimitPolicy, 'withoutRedis'> & { now?: number },
): Promise<RateLimitResult> {
  try {
    const { success, remaining, reset, reason } = await limiter.limit(await hashClient(ip, secret));
    if (reason === 'timeout') throw new Error('Redis did not answer in time.');
    if (success) return { allowed: true, remaining };
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((reset - now) / 1000)) };
  } catch (error) {
    if (withoutRedis === 'refuse') {
      console.error('Rate limit check failed; refusing the request.', error);
      return { allowed: false, retryAfterSeconds: 60 };
    }
    console.error('Rate limit check failed; letting the request through.', error);
    return { allowed: true, remaining: 0 };
  }
}

/** The 429 answer every limited endpoint returns, in the shared error shape. */
export function rateLimitedResponse(retryAfterSeconds: number): Response {
  return errorResponse(429, 'rate_limited', 'Too many requests. Try again tomorrow.', {
    headers: { 'Retry-After': String(retryAfterSeconds) },
  });
}
