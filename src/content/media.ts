import type { CardMedia, Hotspot, MediaAsset } from './types';

/**
 * A `srcset` for an image the CMS made smaller copies of, so the browser loads one about as wide as it is
 * shown instead of the original (photos are uploaded at up to 5000 px). Undefined when there are none.
 */
export function imageSrcSet(image: MediaAsset): string | undefined {
  const variants = image.variants ?? [];
  if (!variants.length) return undefined;
  const candidates = variants.map(
    (variant) => `${variant.url} ${variant.width}w`,
  );
  if (image.width) candidates.push(`${image.url} ${image.width}w`);
  return candidates.join(', ');
}

/** A hotspot card's pictures and videos: its video first, if it has one, then its images in order. */
export function cardMedia(hotspot: Hotspot): CardMedia[] {
  const images = hotspot.images.length
    ? hotspot.images
    : hotspot.image
      ? [hotspot.image]
      : [];
  return [
    ...(hotspot.video
      ? [
          {
            kind: 'video' as const,
            url: hotspot.video.url,
            alt: hotspot.video.alt,
          },
        ]
      : []),
    ...images.map((image) => ({
      kind: 'image' as const,
      url: image.url,
      alt: image.alt,
      caption: image.caption,
      srcSet: imageSrcSet(image),
      width: image.width,
      height: image.height,
    })),
  ];
}
