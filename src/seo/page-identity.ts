import { profile } from '@/data/profile';
import type { Locale, Localized } from '@/i18n/locales';
import { pageMeta } from '@/i18n/pages';
import { alternatesFor, alternatesForChild, type RouteKey } from '@/i18n/routes';
import { ogImagePath } from './og';

/** A page below a route, like a single Project or Post, which brings its own texts. */
export interface ChildPage {
  slug: string;
  title: string;
  description: string;
}

/** Which page this is: one with a route, or one without, like the 404 page. */
export type PageRef =
  { route: RouteKey; child?: ChildPage; title?: never } | { title: string; route?: never };

/** What search engines, link previews and the language switch need to know about a page. */
export interface PageIdentity {
  /** The whole `<title>`, with the site name. */
  title: string;
  description: string;
  /** Alternative text of the Open Graph image. */
  imageAlt: string;
  /** Paths of this page in every locale. */
  alternates: Localized;
  ogImage: string;
  /** Keeps the page out of search results, without canonical and hreflang links. */
  noindex: boolean;
}

export function pageIdentity(page: PageRef, locale: Locale): PageIdentity {
  if (page.route === undefined) {
    // It has no address of its own, so everything but the title is the start page's.
    return { ...pageIdentity({ route: 'home' }, locale), ...titled(page.title), noindex: true };
  }

  const { route, child } = page;
  const { title, description } = child ?? pageMeta(route, locale);
  return {
    ...(route === 'home'
      ? { title: `${profile.name} – ${profile.headline[locale]}`, imageAlt: profile.name }
      : titled(title)),
    description,
    alternates: child ? alternatesForChild(route, child.slug) : alternatesFor(route),
    ogImage: ogImagePath(locale, route, ...(child ? [child.slug] : [])),
    noindex: false,
  };
}

function titled(title: string): Pick<PageIdentity, 'title' | 'imageAlt'> {
  return { title: `${title} – ${profile.name}`, imageAlt: title };
}
