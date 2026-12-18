import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import { SiteHeader } from './SiteChrome';

function renderHeader(label: string) {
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
        createElement(SiteHeader, {
          locale: 'en',
          navigation: [{ label, href: '/about' }],
        }),
      ),
    ),
  );
}

describe('SiteHeader', () => {
  it('keeps a long CMS navigation label and language controls available', () => {
    const label = 'A deliberately long localized navigation label';
    const html = renderHeader(label);

    expect(html).toContain(label);
    expect(html).toContain('href="/en/about"');
    expect(html).toContain('aria-label="English"');
    expect(html).toContain('aria-label="Deutsch"');
  });
});
