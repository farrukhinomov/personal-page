/**
 * One form's bot check: hands out a token per submit and starts a new check when asked. The widget
 * behind it (turnstile-client.ts) is started on demand, and again when it could not start, so one
 * failed download does not lock the form until the page is reloaded.
 */

/** How long a submit waits for the check before giving up. */
const TOKEN_TIMEOUT_MS = 15_000;

export interface BotCheck {
  /** Starts the widget; safe to call repeatedly. */
  load(): void;
  /** The current token, waiting for the check to finish if needed; rejects when it cannot. */
  token(): Promise<string>;
  /** Discards the used token and starts a new check. */
  reset(): void;
}

/** A started widget. */
export interface BotCheckWidget {
  reset(): void;
}

export type StartWidget = (events: {
  onToken(token: string): void;
  onExpired(): void;
}) => Promise<BotCheckWidget>;

interface Waiting {
  resolve(token: string): void;
  reject(error: unknown): void;
}

export function botCheck(start: StartWidget, timeoutMs = TOKEN_TIMEOUT_MS): BotCheck {
  let starting: Promise<void> | undefined;
  let widget: BotCheckWidget | undefined;
  let current: string | undefined;
  const waiting = new Set<Waiting>();

  const load = () => {
    starting ??= start({
      onToken: (token) => {
        current = token;
        for (const { resolve } of waiting) resolve(token);
      },
      onExpired: () => (current = undefined),
    }).then(
      (started) => {
        widget = started;
      },
      (error: unknown) => {
        starting = undefined;
        for (const { reject } of waiting) reject(error);
      },
    );
  };

  const token = async () => {
    load();
    if (current) return current;
    let entry: Waiting | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await new Promise<string>((resolve, reject) => {
        entry = { resolve, reject };
        waiting.add(entry);
        timer = setTimeout(() => reject(new Error('The bot check timed out.')), timeoutMs);
      });
    } finally {
      clearTimeout(timer);
      if (entry) waiting.delete(entry);
    }
  };

  // A token is valid for one request only.
  const reset = () => {
    current = undefined;
    widget?.reset();
  };

  return { load, token, reset };
}
