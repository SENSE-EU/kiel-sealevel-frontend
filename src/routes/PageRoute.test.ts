import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Page, SiteSettings } from '@/content/types';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import { PageRoute, sectionAnchorId, sectionIdFromHash } from './PageRoute';

const contentHooks = vi.hoisted(() => ({
  usePage: vi.fn(),
  useSite: vi.fn(),
}));

vi.mock('@/content/hooks', () => contentHooks);

const page: Page = {
  id: 'about',
  title: 'About SENSE',
  slug: 'about',
  content: [
    {
      type: 'content-card',
      heading: 'The project',
      body: [
        {
          type: 'paragraph',
          children: [
            { type: 'text', text: 'Important', bold: true },
            { type: 'text', text: ' information' },
          ],
        },
      ],
      link: { label: 'Contact', href: '/contact' },
    },
    {
      type: 'partners',
      heading: 'Partners',
      partners: [
        {
          name: 'Example partner',
          logo: { url: '/partner-logo.svg', alt: 'Shared library alt' },
          alternativeText: 'English partner logo',
          description: 'Partner description',
          url: 'https://example.com',
        },
      ],
    },
  ],
};

const site: SiteSettings = {
  landingTitle: 'Landing title',
  landingDescription: 'Landing description',
  landingBackground: null,
  navigation: [{ label: 'About', href: '/about' }],
  footerLinks: [
    { label: 'Contact', href: '/contact' },
    { label: 'Partners', href: '/about#partners' },
  ],
};

function renderPage(locale: 'de' | 'en' = 'en') {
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
        { initialEntries: [`/${locale}/about`] },
        createElement(
          Routes,
          undefined,
          createElement(Route, {
            path: '/:locale/:slug',
            element: createElement(PageRoute),
          }),
        ),
      ),
    ),
  );
}

describe('PageRoute', () => {
  beforeEach(() => {
    contentHooks.usePage.mockReturnValue({ status: 'ready', data: page });
    contentHooks.useSite.mockReturnValue({ status: 'ready', data: site });
  });

  it('renders CMS page sections, localizes internal links, and uses the component alt text', () => {
    const html = renderPage();

    expect(html).toContain('About SENSE');
    expect(html).toContain('aria-label="Back to the start page"');
    expect(html).toContain('<strong>Important</strong>');
    expect(html).toContain('href="/en/contact"');
    expect(html).toContain('href="/en/about#partners"');
    expect(html).toContain('alt="English partner logo"');
    expect(html).toContain('<section id="partners"');
    expect(html).not.toContain('alt="Shared library alt"');
    expect(html).toContain('<details');
    expect(html.match(/<details/g)).toHaveLength(1);
    expect(html).not.toContain('Read more');
  });

  it('shows a localized compact preview control for long content', () => {
    const body = [
      {
        type: 'paragraph' as const,
        children: [{ type: 'text' as const, text: 'content '.repeat(60) }],
      },
      {
        type: 'paragraph' as const,
        children: [
          { type: 'text' as const, text: 'The complete ' },
          { type: 'text' as const, text: 'rich-text tail', bold: true },
          {
            type: 'link' as const,
            url: 'https://example.com/full-text',
            children: [{ type: 'text' as const, text: ' is linked.' }],
          },
        ],
      },
    ];
    contentHooks.usePage.mockReturnValue({
      status: 'ready',
      data: {
        ...page,
        content: [
          {
            type: 'content-card',
            heading: 'Long card',
            body,
            link: null,
          },
        ],
      },
    });

    const english = renderPage('en');
    const german = renderPage('de');

    expect(english).toContain('Read more');
    expect(english).toContain('aria-expanded="false"');
    expect(english).toContain('…');
    expect(english).toContain('<strong>rich-text tail</strong>');
    expect(english).toContain('href="https://example.com/full-text"');
    expect(german).toContain('Mehr lesen');
  });

  it('collapses short multi-block content to keep compact cards within the viewport', () => {
    contentHooks.usePage.mockReturnValue({
      status: 'ready',
      data: {
        ...page,
        content: [
          {
            type: 'content-card',
            heading: 'Multi-block card',
            body: Array.from({ length: 6 }, (_, index) => ({
              type: 'paragraph' as const,
              children: [{ type: 'text' as const, text: `Paragraph ${index}` }],
            })),
            link: null,
          },
        ],
      },
    });

    const html = renderPage();

    expect(html).toContain('Read more');
    expect(html).toContain('Paragraph 0\n\nParagraph 1');
    expect(html).not.toContain('</p><p>Paragraph 1');
  });

  it('keeps CMS card order and makes only full-width cards span the content grid', () => {
    contentHooks.usePage.mockReturnValue({
      status: 'ready',
      data: {
        ...page,
        content: [
          {
            type: 'content-card',
            heading: 'First card',
            body: [],
            link: null,
          },
          {
            type: 'content-card',
            heading: 'Full-width card',
            body: [],
            link: null,
            fullWidth: true,
          },
          {
            type: 'content-card',
            heading: 'Last card',
            body: [],
            link: null,
          },
        ],
      },
    });

    const html = renderPage();

    expect(html.indexOf('First card')).toBeLessThan(
      html.indexOf('Full-width card'),
    );
    expect(html.indexOf('Full-width card')).toBeLessThan(
      html.indexOf('Last card'),
    );
    expect(html).toContain('page-route-card--full-width');
    expect(html.match(/page-route-card--full-width/g)).toHaveLength(1);
  });

  it('keeps cards without or with a false full-width CMS flag in the regular grid flow', () => {
    const htmlWithoutFlag = renderPage();

    contentHooks.usePage.mockReturnValue({
      status: 'ready',
      data: {
        ...page,
        content: [
          {
            type: 'content-card',
            heading: 'Regular card',
            body: [],
            link: null,
            fullWidth: false,
          },
        ],
      },
    });
    const htmlWithFalseFlag = renderPage();

    expect(htmlWithoutFlag).not.toContain('page-route-card--full-width');
    expect(htmlWithFalseFlag).not.toContain('page-route-card--full-width');
  });

  it('does not create an empty partner disclosure when its description is blank', () => {
    contentHooks.usePage.mockReturnValue({
      status: 'ready',
      data: {
        ...page,
        content: [
          {
            type: 'partners',
            heading: '   ',
            partners: [
              {
                name: 'Link-only partner',
                logo: null,
                alternativeText: '',
                description: '   ',
                url: 'https://example.com',
              },
            ],
          },
        ],
      },
    });

    const html = renderPage();

    expect(html).not.toContain('<details');
    expect(html).not.toContain('<section id="partners"');
    expect(html).toContain('https://example.com');
  });

  it('renders a partner description in full inside its disclosure', () => {
    const description = `${'a'.repeat(200)} unique-tail-after-200 ${'b'.repeat(127)}`;
    contentHooks.usePage.mockReturnValue({
      status: 'ready',
      data: {
        ...page,
        content: [
          {
            type: 'partners',
            heading: 'Partners',
            partners: [
              {
                name: 'Long-description partner',
                logo: null,
                alternativeText: '',
                description,
                url: null,
              },
            ],
          },
        ],
      },
    });

    const html = renderPage();

    expect(description).toHaveLength(350);
    expect(html).toContain('unique-tail-after-200');
    expect(html).toContain(description);
  });
});

describe('sectionIdFromHash', () => {
  it('decodes valid fragments and ignores empty or malformed fragments', () => {
    expect(sectionIdFromHash('#partners')).toBe('partners');
    expect(sectionIdFromHash('#Kiel%20F%C3%B6rde')).toBe('Kiel Förde');
    expect(sectionIdFromHash('')).toBeNull();
    expect(sectionIdFromHash('#%E0%A4%A')).toBeNull();
  });
});

describe('sectionAnchorId', () => {
  it('derives a stable fragment from CMS headings and omits blank headings', () => {
    expect(sectionAnchorId('Partners')).toBe('partners');
    expect(sectionAnchorId('Our Partners')).toBe('our-partners');
    expect(sectionAnchorId(' Förde & Küste ')).toBe('forde-kuste');
    expect(sectionAnchorId('   ')).toBeUndefined();
  });
});
