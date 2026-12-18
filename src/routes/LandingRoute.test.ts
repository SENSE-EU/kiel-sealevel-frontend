import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteSettings } from '@/content/types';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import { LandingRoute } from './LandingRoute';

const contentHooks = vi.hoisted(() => ({
  useScenes: vi.fn(),
  useSite: vi.fn(),
}));

vi.mock('@/content/hooks', () => contentHooks);

const site: SiteSettings = {
  landingTitle: 'CMS landing title',
  landingDescription: 'CMS landing description',
  landingBackground: { url: '/cms/uploads/landing.webp', alt: '' },
  navigation: [{ label: 'About', href: '/about' }],
  footerLinks: [],
};

function renderLanding() {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    resources: { de: { translation: de }, en: { translation: en } },
    lng: 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        MemoryRouter,
        { initialEntries: ['/en'] },
        createElement(
          Routes,
          undefined,
          createElement(Route, {
            path: '/:locale',
            element: createElement(LandingRoute),
          }),
        ),
      ),
    ),
  );
}

describe('LandingRoute', () => {
  beforeEach(() => {
    contentHooks.useScenes.mockReturnValue({ status: 'ready', data: [] });
  });

  it('uses CMS landing settings and localized navigation when available', () => {
    contentHooks.useSite.mockReturnValue({ status: 'ready', data: site });

    const html = renderLanding();

    expect(html).toContain('CMS landing title');
    expect(html).toContain('CMS landing description');
    expect(html).toContain('src="/cms/uploads/landing.webp"');
    expect(html).toContain('href="/en/about"');
  });

  it('keeps the existing translated copy and bundled hero when settings are unavailable', () => {
    contentHooks.useSite.mockReturnValue({ status: 'error', retry: () => {} });

    const html = renderLanding();

    expect(html).toContain('Dive into Kiel&#x27;s waters');
    expect(html).toContain('/hero/seabed-1600.jpg');
  });
});
