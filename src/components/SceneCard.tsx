import { Link } from 'react-router';
import { ArrowUpRight } from '@/components/scene/icons';
import { imageSrcSet } from '@/content/media';
import type { SceneSummary } from '@/content/types';
import { preloadScene } from '@/engine/preloadScene';
import type { Locale } from '@/i18n/locales';

export function SceneCard({
  scene,
  locale,
  number,
}: {
  scene: SceneSummary;
  locale: Locale;
  number: number;
}) {
  const sheen =
    'linear-gradient(160deg, rgb(255 255 255 / 0.12), rgb(255 255 255 / 0.03) 50%)';
  const image = scene.cardImage;
  const srcSet = image ? imageSrcSet(image) : undefined;

  return (
    <Link
      to={`/${locale}/scenes/${scene.slug}`}
      // Start fetching the 3D code as soon as a visitor shows interest, so the scene opens sooner.
      onPointerEnter={() => preloadScene(scene.slug)}
      onFocus={() => preloadScene(scene.slug)}
      onTouchStart={() => preloadScene(scene.slug)}
      style={{ backgroundImage: sheen }}
      className="group relative isolate flex min-h-36 flex-col overflow-hidden rounded-card panel p-4 transition-[border-color,translate] duration-500 ease-out hover:-translate-y-1 hover:border-signal/50 motion-reduce:hover:translate-y-0 md:min-h-44 md:p-5"
    >
      {image && (
        <>
          {/* A picture rather than a CSS background, so the browser can pick a copy about as wide as the card. */}
          <img
            src={image.url}
            srcSet={srcSet}
            sizes={srcSet ? '(min-width: 768px) 33vw, 100vw' : undefined}
            alt=""
            decoding="async"
            className="absolute inset-0 -z-10 size-full object-cover"
          />
          <span
            aria-hidden
            className="absolute inset-0 -z-10 bg-[linear-gradient(160deg,rgb(255_255_255/0.12),rgb(255_255_255/0.03)_50%),linear-gradient(rgb(3_21_32/0.2),rgb(3_21_32/0.85))]"
          />
        </>
      )}
      <span className="flex items-center justify-between text-signal">
        <span className="label">{String(number).padStart(2, '0')}</span>
        <span className="transition-[translate,color] duration-300 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
          <ArrowUpRight />
        </span>
      </span>
      <h2 className="mt-auto pt-6 display text-[1.375rem] leading-tight font-light [overflow-wrap:anywhere] hyphens-auto md:text-xl lg:text-[1.625rem]">
        {scene.title}
      </h2>
      <p className="mt-1.5 text-[0.8125rem] leading-snug text-mist">
        {scene.teaser}
      </p>
    </Link>
  );
}
