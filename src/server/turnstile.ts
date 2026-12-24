import { PROVIDER_TIMEOUT_MS } from './provider-timeout';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Cloudflare's test secrets (`1x…`, `2x…`, `3x…`) answer with the hostname `example.com`, so the
 * hostname check is skipped for them in local development and tests.
 */
const TEST_SECRET = /^[123]x0{30,}A{2}$/;

/**
 * Asks Cloudflare whether a Turnstile token is valid. Any failure, including Cloudflare being
 * unreachable, counts as not verified: without the check the form would be open to bots.
 * A token solved on another site than `expectedHostname` is refused too, as Cloudflare advises.
 */
export async function verifyTurnstile(
  secret: string,
  token: string,
  ip: string,
  expectedHostname: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await fetcher(SITEVERIFY_URL, {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Turnstile siteverify answered ${response.status}`);
    const result: unknown = await response.json();
    if (typeof result !== 'object' || result === null || !('success' in result)) return false;
    if (result.success !== true) return false;
    if (TEST_SECRET.test(secret)) return true;
    return 'hostname' in result && result.hostname === expectedHostname;
  } catch (error) {
    console.error('Turnstile verification failed.', error);
    return false;
  }
}
