/**
 * Cloudflare Turnstile as the bot check of the Contact page forms. The script is loaded on the
 * first interaction with any form, so a plain page view sends nothing to Cloudflare. Each form
 * renders its own widget; tokens, waiting and retries live in bot-check.ts.
 */
import { botCheck, type BotCheck } from './bot-check';

interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
    onTurnstileLoad?: () => void;
  }
}

const SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';

let script: Promise<Turnstile> | undefined;

/** Loads the script once for all forms; after a failure the next call tries again. */
function loadScript(): Promise<Turnstile> {
  script ??= new Promise<Turnstile>((resolve, reject) => {
    window.onTurnstileLoad = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error('Turnstile missing'));
    const element = document.createElement('script');
    element.src = SCRIPT_SRC;
    element.async = true;
    element.onerror = () => {
      element.remove();
      script = undefined;
      reject(new Error('Turnstile failed to load'));
    };
    document.head.append(element);
  });
  return script;
}

export function turnstileCheck(
  container: HTMLElement | null,
  options: { siteKey: string; locale: string },
): BotCheck {
  return botCheck(async ({ onToken, onExpired }) => {
    if (!container) throw new Error('The form has no place for Turnstile');
    const turnstile = await loadScript();
    const id = turnstile.render(container, {
      sitekey: options.siteKey,
      language: options.locale,
      theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
      appearance: 'interaction-only',
      callback: onToken,
      'expired-callback': onExpired,
    });
    return { reset: () => turnstile.reset(id) };
  });
}
