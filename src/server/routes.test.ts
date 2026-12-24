import type { APIContext } from 'astro';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as weeklySummary } from '@/pages/api/cron/weekly-summary';
import { POST as postBooking } from '@/pages/api/booking';
import { ALL as mcp } from '@/pages/api/mcp';
import { POST as postMessage } from '@/pages/api/message';
import { GET as getSlots } from '@/pages/api/slots';

/**
 * The function routes as they are deployed: real handlers, adapters and Upstash packages behind
 * them, with only the network and the secrets replaced. The handlers' own tests cover their
 * behaviour; these cover the wiring, which neither the build nor the browser tests run.
 */

const SECRETS: Record<string, string> = {
  TURNSTILE_SECRET_KEY: 'turnstile-secret',
  RESEND_API_KEY: 'resend-key',
  CALCOM_API_KEY: 'calcom-key',
  KV_REST_API_URL: 'https://redis.example',
  KV_REST_API_TOKEN: 'redis-token',
  CRON_SECRET: 'cron-secret',
};

vi.mock('astro:env/server', () => ({ getSecret: (name: string) => SECRETS[name] }));
vi.mock('@/mcp/posts', () => ({ loadMcpPosts: async () => ({ de: [], en: [] }) }));

const ORIGIN = 'https://inomov.online';
const start = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
start.setUTCHours(16, 0, 0, 0);
const SLOT = start.toISOString();

const MESSAGE = {
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  company: '',
  topic: 'job',
  message: 'We would like to talk about a senior .NET role.',
  consent: true,
  website: '',
  locale: 'en',
  turnstileToken: 'token',
};
const BOOKING = {
  start: SLOT,
  timeZone: 'Europe/Berlin',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  company: 'Analytical Engines',
  reason: 'A senior .NET role in our platform team.',
  link: '',
  consent: true,
  website: '',
  locale: 'en',
  turnstileToken: 'token',
};

interface Call {
  host: string;
  path: string;
  authorization: string | null;
  body: string;
}

let calls: Call[];
/** The site Cloudflare says the token was solved on. */
let solvedOn: string;

const to = (host: string) => calls.filter((call) => call.host === host);
/** The limits counted in Redis, by the prefix of their keys. */
const limitsCounted = () =>
  new Set(to('redis.example').flatMap(({ body }) => body.match(/ratelimit:\w+/g) ?? []));

const network: typeof fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const body = await request.text();
  calls.push({
    host: url.host,
    path: url.pathname,
    authorization: request.headers.get('Authorization'),
    body,
  });
  switch (url.host) {
    case 'challenges.cloudflare.com':
      return Response.json({ success: true, hostname: solvedOn });
    case 'api.cal.com':
      return url.pathname.endsWith('/slots')
        ? Response.json({ data: { day: [{ start: SLOT }] } })
        : Response.json({ status: 'success' }, { status: 201 });
    case 'api.resend.com':
      return Response.json({ id: '1' });
    case 'redis.example':
      return redis(JSON.parse(body) as unknown[]);
    default:
      throw new Error(`Unexpected request to ${url.host}`);
  }
};

/** Answers single commands and pipelines; a limit script gets "2 left". */
function redis(command: unknown[]): Response {
  const answer = ([name]: unknown[]) => ({
    result: /^eval/i.test(String(name)) ? [2, 3] : /^hgetall$/i.test(String(name)) ? [] : 1,
  });
  return Array.isArray(command[0])
    ? Response.json((command as unknown[][]).map(answer))
    : Response.json(answer(command));
}

function context(path: string, init: RequestInit = {}, ip = '203.0.113.7'): APIContext {
  const request = new Request(`${ORIGIN}${path}`, init);
  return { request, url: new URL(request.url), clientAddress: ip } as APIContext;
}

function post(path: string, body: unknown): APIContext {
  return context(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Origin: ORIGIN,
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  calls = [];
  solvedOn = 'inomov.online';
  vi.stubGlobal('fetch', network);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('/api/message', () => {
  it('checks the bot token and the limits, then emails Farrukh and the sender', async () => {
    const response = await postMessage(post('/api/message', MESSAGE));

    expect(response.status).toBe(200);
    expect(to('challenges.cloudflare.com')[0]?.body).toContain('secret=turnstile-secret');
    expect(to('api.resend.com').map((call) => call.authorization)).toEqual([
      'Bearer resend-key',
      'Bearer resend-key',
    ]);
    expect(limitsCounted()).toEqual(new Set(['ratelimit:message', 'ratelimit:confirmation']));
  });

  it('refuses a token solved on another site', async () => {
    solvedOn = 'evil.example';

    expect((await postMessage(post('/api/message', MESSAGE))).status).toBe(403);
    expect(to('api.resend.com')).toEqual([]);
  });
});

describe('/api/booking', () => {
  it('checks the bot token and the limit, then books with Cal.com', async () => {
    const response = await postBooking(post('/api/booking', BOOKING));

    expect(response.status).toBe(200);
    expect(to('api.cal.com').map(({ path, authorization }) => [path, authorization])).toEqual([
      ['/v2/slots', 'Bearer calcom-key'],
      ['/v2/bookings', 'Bearer calcom-key'],
    ]);
    expect(limitsCounted()).toEqual(new Set(['ratelimit:booking']));
  });

  it('refuses a token solved on another site', async () => {
    solvedOn = 'evil.example';

    expect((await postBooking(post('/api/booking', BOOKING))).status).toBe(403);
    expect(to('api.cal.com')).toEqual([]);
  });
});

describe('/api/slots', () => {
  it('returns what Cal.com offers', async () => {
    const response = await getSlots(context('/api/slots'));

    expect(await response.json()).toEqual({ ok: true, slots: [SLOT] });
    expect(to('api.cal.com')[0]?.authorization).toBe('Bearer calcom-key');
  });
});

describe('/api/mcp', () => {
  const call = (name: string, args: unknown) =>
    mcp(
      post('/api/mcp', {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    );

  it('sends a Message under the limits for assistants, without a confirmation', async () => {
    const { name, email, topic, message } = MESSAGE;

    const response = await call('send_message', { name, email, topic, message });

    expect(await response.text()).not.toContain('"isError":true');
    expect(to('api.resend.com')).toHaveLength(1);
    expect(limitsCounted()).toEqual(new Set(['ratelimit:mcpMessage', 'ratelimit:mcpMessageTotal']));
  });

  it('books a call under the shared booking limit and the cap for assistants', async () => {
    const { name, email, company, reason, timeZone } = BOOKING;

    const response = await call('book_call', {
      start: SLOT,
      name,
      email,
      company,
      reason,
      timeZone,
    });

    expect(await response.text()).not.toContain('"isError":true');
    expect(to('api.cal.com').at(-1)?.path).toBe('/v2/bookings');
    expect(limitsCounted()).toEqual(new Set(['ratelimit:booking', 'ratelimit:mcpBookingTotal']));
  });
});

describe('/api/cron/weekly-summary', () => {
  const run = (authorization?: string) =>
    weeklySummary(
      context('/api/cron/weekly-summary', authorization ? { headers: { authorization } } : {}),
    );

  it('emails the summary when Vercel calls it with the secret', async () => {
    expect((await run('Bearer cron-secret')).ok).toBe(true);
    expect(to('api.resend.com')).toHaveLength(1);
  });

  it('refuses anyone else', async () => {
    expect((await run()).status).toBe(401);
    expect(calls).toEqual([]);
  });
});
