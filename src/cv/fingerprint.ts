import { createHash } from 'node:crypto';
import { LOCALES } from '@/i18n/locales';
import { buildCvModel } from './model';

/** Any fixed day: the footer's date must not make the content look changed. */
const FIXED_DAY = new Date('2026-01-01T12:00:00Z');

/**
 * A short mark of everything the CV says, in both languages. `pnpm cv` stores it beside the PDFs it
 * exports (published.json), and a test compares it with the data, because the PDFs cannot follow
 * by themselves: they need Microsoft Word.
 */
export function cvFingerprint(): string {
  const models = LOCALES.map((locale) => buildCvModel(locale, { now: FIXED_DAY }));
  return createHash('sha256').update(JSON.stringify(models)).digest('hex').slice(0, 16);
}
