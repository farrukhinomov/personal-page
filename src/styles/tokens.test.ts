import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLOR as PRINT_COLOR } from '@/cv/docx-style';
import { ICON_COLOR } from '@/seo/icons';
import { OG_COLOR } from '@/seo/og-render';
import { EMAIL_COLOR } from '@/server/confirmation-html';

/** Where CSS cannot reach, colours are copied from tokens.css; these copies must follow it. */

const css = readFileSync('src/styles/tokens.css', 'utf8');
const lightStart = css.indexOf(":root[data-theme='light']");

/** The `--color-*` values of one part of the file, without the prefix. */
function colours(source: string): Record<string, string> {
  const found = source.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6});/g);
  return Object.fromEntries([...found].map(([, name, value]) => [name, value]));
}

const dark = colours(css.slice(0, lightStart));
const light = colours(css.slice(lightStart));

describe('colours copied from tokens.css', () => {
  it('match in the icons and preview images (dark theme)', () => {
    expect(ICON_COLOR).toEqual({ bg: dark['bg'], mark: dark['signal'] });
    expect(OG_COLOR).toMatchObject({
      bg: dark['bg'],
      fg: dark['fg'],
      muted: dark['fg-muted'],
      signal: dark['signal'],
      status: dark['status'],
    });
  });

  it('match in emails and documents (light theme)', () => {
    expect(EMAIL_COLOR).toMatchObject({
      card: light['surface'],
      line: light['line'],
      text: light['fg'],
      muted: light['fg-muted'],
      signal: light['signal'],
      onSignal: light['signal-contrast'],
    });
    const print = Object.entries(PRINT_COLOR).map(([name, hex]) => [name, `#${hex.toLowerCase()}`]);
    expect(Object.fromEntries(print)).toEqual({
      text: light['fg'],
      muted: light['fg-muted'],
      accent: light['signal'],
      rule: light['line'],
    });
  });

  it('match in the browser bar (both themes)', () => {
    const layout = readFileSync('src/layouts/BaseLayout.astro', 'utf8');
    expect(layout).toContain(
      `const THEME_COLOR = { dark: '${dark['bg']}', light: '${light['bg']}' } as const;`,
    );
  });
});
