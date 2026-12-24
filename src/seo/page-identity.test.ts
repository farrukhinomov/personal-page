import { describe, expect, it } from 'vitest';
import { LOCALES } from '@/i18n/locales';
import { pageMeta } from '@/i18n/pages';
import { ROUTES, type RouteKey } from '@/i18n/routes';
import { buildOgEntries } from './og-catalog';
import { ogImagePath } from './og';
import { pageIdentity } from './page-identity';

const routes = Object.keys(ROUTES) as RouteKey[];

describe('pageIdentity', () => {
  it('names the start page after Farrukh and his role', () => {
    const page = pageIdentity({ route: 'home' }, 'en');

    expect(page.title).toMatch(/^Farrukh Inomov – /);
    expect(page.imageAlt).toBe('Farrukh Inomov');
    expect(page.ogImage).toBe('/og/en/home.png');
  });

  it('derives a top-level page from its route', () => {
    expect(pageIdentity({ route: 'about' }, 'de')).toEqual({
      title: 'Über mich – Farrukh Inomov',
      description: pageMeta('about', 'de').description,
      imageAlt: 'Über mich',
      alternates: { de: '/ueber-mich', en: '/en/about' },
      ogImage: '/og/de/about.png',
      noindex: false,
    });
  });

  it('describes a child page by its own title, below its route', () => {
    const child = { slug: 'flowpro', title: 'FlowPro', description: 'Time tracking.' };

    expect(pageIdentity({ route: 'projects', child }, 'en')).toEqual({
      title: 'FlowPro – Farrukh Inomov',
      description: 'Time tracking.',
      imageAlt: 'FlowPro',
      alternates: { de: '/projekte/flowpro', en: '/en/projects/flowpro' },
      ogImage: '/og/en/projects/flowpro.png',
      noindex: false,
    });
  });

  it('keeps a page without a route out of search results', () => {
    const page = pageIdentity({ title: 'Seite nicht gefunden' }, 'de');

    expect(page.noindex).toBe(true);
    expect(page.title).toBe('Seite nicht gefunden – Farrukh Inomov');
    expect(page.alternates).toEqual(ROUTES.home);
    expect(page.ogImage).toBe('/og/de/home.png');
  });

  it('only points at Open Graph images that are generated', () => {
    const generated = new Set(
      buildOgEntries({ de: [], en: [] }).map(({ locale, segments }) =>
        ogImagePath(locale, ...segments),
      ),
    );

    for (const locale of LOCALES) {
      for (const route of routes) {
        expect(generated).toContain(pageIdentity({ route }, locale).ogImage);
      }
    }
  });
});
