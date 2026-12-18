import { describe, expect, it } from 'vitest';
import { richTextPlainText, richTextPreview } from './RichText';

describe('richTextPreview', () => {
  it('keeps content at the 400-character boundary intact', () => {
    const text = 'a'.repeat(400);

    expect(richTextPreview(text, 400)).toEqual({ text, truncated: false });
  });

  it('shortens longer Unicode text without splitting a code point', () => {
    const preview = richTextPreview('😀'.repeat(401), 400);

    expect(preview.truncated).toBe(true);
    expect(Array.from(preview.text)).toHaveLength(401);
    expect(preview.text.endsWith('…')).toBe(true);
  });

  it('keeps rich-text blocks and list items separate in the preview', () => {
    const text = richTextPlainText([
      { type: 'paragraph', children: [{ type: 'text', text: 'First' }] },
      {
        type: 'list',
        format: 'unordered',
        children: [
          { type: 'list-item', children: [{ type: 'text', text: 'One' }] },
          {
            type: 'list-item',
            children: [
              {
                type: 'link',
                url: 'https://example.com',
                children: [{ type: 'text', text: 'Two' }],
              },
            ],
          },
        ],
      },
      { type: 'paragraph', children: [{ type: 'text', text: 'Last' }] },
    ]);

    expect(text).toBe('First\n\nOne\nTwo\n\nLast');
  });

  it('does not collapse image-only content', () => {
    expect(
      richTextPreview(
        [
          {
            type: 'image',
            image: { url: '/cms/uploads/partner.webp', alternativeText: '' },
          },
        ],
        400,
      ),
    ).toEqual({ text: '', truncated: false });
  });

  it('uses the requested limit for existing partner descriptions', () => {
    const preview = richTextPreview(`${'detail '.repeat(40)}TAILMARK`, 200);

    expect(preview.truncated).toBe(true);
    expect(preview.text).not.toContain('TAILMARK');
  });

  it('uses the compact card limit without splitting long words', () => {
    const preview = richTextPreview(`${'x'.repeat(250)}TAILMARK`, 200);

    expect(preview.truncated).toBe(true);
    expect(preview.text).not.toContain('TAILMARK');
    expect(Array.from(preview.text)).toHaveLength(201);
  });
});
