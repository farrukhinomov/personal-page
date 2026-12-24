import type { Locale } from '@/i18n/locales';
import { formatMonth } from './dates';
import type { ExperienceEntry, Project, SkillItem } from './schema';

/** Date range of an Experience entry, e.g. "Juli 2022 – heute". */
export function describePeriod(
  entry: Pick<ExperienceEntry, 'start' | 'end'>,
  locale: Locale,
): string {
  const end = entry.end ? formatMonth(entry.end, locale) : locale === 'de' ? 'heute' : 'present';
  return `${formatMonth(entry.start, locale)} – ${end}`;
}

/** The text of a skill in one locale; plain technology names are the same in every locale. */
export function skillLabel(item: SkillItem, locale: Locale): string {
  return typeof item === 'string' ? item : item[locale];
}

/** Where a Project's source can be read; undefined while it is private ("source on request"). */
export function sourceUrl(project: Pick<Project, 'repository' | 'visibility'>): string | undefined {
  return project.visibility === 'public' ? `https://github.com/${project.repository}` : undefined;
}

/** The account name in a profile link, e.g. "inomov" in `https://www.linkedin.com/in/inomov`. */
export function accountName(profileUrl: string): string {
  return new URL(profileUrl).pathname.split('/').filter(Boolean).at(-1) ?? '';
}
