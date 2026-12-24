/**
 * How long a request waits for Cal.com, Resend or Cloudflare before it gives up, so a provider that
 * hangs shows the Visitor an error instead of an endless "sending".
 */
export const PROVIDER_TIMEOUT_MS = 10_000;
