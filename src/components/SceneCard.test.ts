import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import type { SceneSummary } from '@/content/types';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import { SceneCard } from './SceneCard';

const teaser = 'a'.repeat(300);

function scene(active: boolean): SceneSummary {
  return {
    id: active ? 'available' : 'coming-soon',
    slug: active ? 'available' : 'coming-soon',
    active,
    title: active ? 'Available scene' : 'Unavailable scene',
    teaser,
    cardImage: null,
  };
}

function renderCard(active: boolean, locale: 'de' | 'en' = 'en') {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    resources: { de: { translation: de }, en: { translation: en } },
    lng: locale,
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
        undefined,
        createElement(SceneCard, {
          scene: scene(active),
          locale,
          number: 1,
        }),
      ),
    ),
  );
}

describe('SceneCard', () => {
  it('links active scenes and renders their full teaser', () => {
    const html = renderCard(true);

    expect(html).toContain('href="/en/scenes/available"');
    expect(html).toContain(teaser);
    expect(html).not.toContain('Coming soon');
  });

  it('renders inactive scenes as non-interactive, labelled cards', () => {
    const html = renderCard(false);

    expect(html).toContain('<article');
    expect(html).not.toContain('href=');
    expect(html).toContain('Coming soon');
    expect(html).toContain('opacity-60');
  });

  it('renders the coming-soon label in the selected locale', () => {
    const german = renderCard(false, 'de');

    expect(german).toContain('Demnächst');
    expect(german).not.toContain('Coming soon');
  });
});
