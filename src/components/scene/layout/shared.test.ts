import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import type { Hotspot, Scene } from '@/content/types';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import { type LayoutProps, SceneHeader } from './shared';

const baseScene: Scene = {
  id: 'scene',
  slug: 'scene',
  active: true,
  title: 'Scene title',
  teaser: 'Scene teaser',
  cardImage: null,
  model: null,
  startViewpointId: null,
  credits: '',
  viewpoints: [],
  hotspots: [],
};

function hotspot(id: string, title: string, order: number): Hotspot {
  return {
    id,
    title,
    body: '',
    images: [],
    image: null,
    video: null,
    anchor: `hs_${id}`,
    order,
  };
}

function renderHeader(
  badge: Scene['badge'],
  locale: 'de' | 'en' = 'en',
  overrides: Partial<LayoutProps> = {},
) {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    resources: { de: { translation: de }, en: { translation: en } },
    lng: locale,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  const props: LayoutProps = {
    scene: { ...baseScene, badge },
    locale,
    hotspots: [],
    visited: [],
    activeHotspotId: null,
    onOpenHotspot: () => {},
    focusedHotspotId: null,
    onFocusHotspot: () => {},
    onInsets: () => {},
    ...overrides,
  };

  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(
        MemoryRouter,
        { initialEntries: [`/${locale}/scenes/scene`] },
        createElement(SceneHeader, props),
      ),
    ),
  );
}

describe('SceneHeader', () => {
  it('renders the full 25-character CMS badge', () => {
    const badge = 'A'.repeat(25);

    expect(renderHeader(badge)).toContain(badge);
  });

  it('renders the localized badge supplied by the selected scene', () => {
    expect(renderHeader('English badge', 'en')).toContain('English badge');
    expect(renderHeader('Deutsches Abzeichen', 'de')).toContain(
      'Deutsches Abzeichen',
    );
  });

  it('does not render a blank badge panel', () => {
    expect(renderHeader('   ')).toBe(renderHeader(undefined));
  });

  it('exposes the scene teaser only to screen readers', () => {
    const header = renderHeader(undefined);

    expect(header).toContain('<p class="sr-only">Scene teaser</p>');
  });

  it('uses the focused station for progress and links to the text version', () => {
    const hotspots: Hotspot[] = [
      hotspot('first', 'First station', 1),
      hotspot('second', 'Second station', 2),
    ];

    const header = renderHeader(undefined, 'en', {
      hotspots,
      focusedHotspotId: 'second',
    });

    expect(header).toContain('Station 2 of 2');
    expect(header).toContain('<button type="button" aria-current="true"');
    expect(header).toContain('href="/en/scenes/scene/text"');
  });

  it('prefers the active station over the focused station for progress', () => {
    const hotspots: Hotspot[] = [
      hotspot('first', 'First station', 1),
      hotspot('second', 'Second station', 2),
    ];

    const header = renderHeader(undefined, 'en', {
      hotspots,
      activeHotspotId: 'first',
      focusedHotspotId: 'second',
    });

    expect(header).toContain('Station 1 of 2');
  });

  it('renders rich-text badge formatting and omits empty blocks', () => {
    const badge: NonNullable<Scene['badge']> = [
      {
        type: 'paragraph',
        children: [
          { type: 'text', text: 'CMS ', bold: true },
          { type: 'text', text: 'badge' },
        ],
      },
      {
        type: 'list',
        format: 'unordered',
        children: [
          { type: 'list-item', children: [{ type: 'text', text: 'Detail' }] },
        ],
      },
    ];

    expect(renderHeader(badge)).toContain('<strong>CMS </strong>');
    expect(renderHeader(badge)).toContain('<li><span>Detail</span></li>');
    expect(renderHeader([{ type: 'paragraph', children: [] }])).toBe(
      renderHeader(undefined),
    );
  });
});
