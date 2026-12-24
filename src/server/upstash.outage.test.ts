import { afterEach, expect, it, vi } from 'vitest';

/**
 * The limits with the real Upstash packages and a Redis nobody can reach. The library reports its
 * own timeout as a success, which a mocked library would hide.
 */

vi.mock('astro:env/server', () => ({
  getSecret: (name: string) =>
    name === 'KV_REST_API_URL' ? 'https://redis.invalid' : 'test-token',
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('keeps the MCP limits closed and the form limits open while Redis is unreachable', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));
  const { rateLimit } = await import('./upstash');

  const [mcpMessage, mcpMessageTotal, mcpBookingTotal, message, booking] = await Promise.all([
    rateLimit('mcpMessage', '203.0.113.7'),
    rateLimit('mcpMessageTotal', 'all'),
    rateLimit('mcpBookingTotal', 'all'),
    rateLimit('message', '203.0.113.7'),
    rateLimit('booking', '203.0.113.7'),
  ]);

  expect([mcpMessage, mcpMessageTotal, mcpBookingTotal].map((result) => result.allowed)).toEqual([
    false,
    false,
    false,
  ]);
  expect([message.allowed, booking.allowed]).toEqual([true, true]);
}, 10_000);
