import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ContentUnavailable } from '@/components/ContentUnavailable';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { LoadingIndicator } from '@/components/LoadingIndicator';
import { RichText } from '@/components/RichText';
import { ChevronLeft } from '@/components/scene/icons';
import { filterByAnchors } from '@/content/anchors';
import { useScene } from '@/content/hooks';
import { cardMedia } from '@/content/media';
import { useModelAnchors } from '@/content/modelAnchors';
import type { Scene } from '@/content/types';
import type { Locale } from '@/i18n/locales';
import { useLocale } from './LocaleLayout';
import { NotFoundRoute } from './NotFoundRoute';

/** Every station of a scene as one plain page: for screen readers, keyboards and devices without 3D. */
function SceneText({
  scene,
  locale,
  anchors,
}: {
  scene: Scene;
  locale: Locale;
  /** The model's node names, when known: the stations the 3D view shows, numbered the same way. */
  anchors: ReadonlySet<string> | null;
}) {
  const { t } = useTranslation();
  const hotspots = anchors
    ? filterByAnchors(scene.hotspots, anchors, 'hotspot')
    : scene.hotspots;
  const total = hotspots.length;
  useEffect(() => {
    document.title = `${scene.title} · ${t('scene.textVersion')} · SEALEVEL Kiel`;
    return () => {
      document.title = 'SEALEVEL Kiel';
    };
  }, [scene.title, t]);

  return (
    <div className="min-h-dvh bg-abyss">
      <header className="sticky top-0 z-10 border-b border-line bg-abyss/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-3">
          <Link
            to={`/${locale}/scenes/${scene.slug}`}
            className="flex min-h-11 items-center gap-2 rounded-full pr-3 text-sm text-foam transition-colors hover:text-signal"
          >
            <ChevronLeft />
            {t('textPage.back')}
          </Link>
          <LanguageSwitch />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 pt-8 pb-16">
        <p className="label text-signal">{t('scene.textVersion')}</p>
        <h1 className="mt-2 display text-4xl leading-tight font-light text-balance md:text-5xl">
          {scene.title}
        </h1>
        {scene.teaser && (
          <p className="mt-4 text-lg leading-relaxed text-mist">
            {scene.teaser}
          </p>
        )}

        <ol className="mt-10 space-y-12">
          {hotspots.map((hotspot, index) => {
            const titleId = `station-${hotspot.id}`;
            const media = cardMedia(hotspot);
            return (
              <li key={hotspot.id}>
                <article aria-labelledby={titleId}>
                  <p className="label text-signal">
                    {t('scene.stationProgress', { number: index + 1, total })}
                  </p>
                  <h2
                    id={titleId}
                    className="mt-1.5 display text-[1.75rem] leading-tight font-light"
                  >
                    {hotspot.title}
                  </h2>
                  <div className="mt-4">
                    <RichText value={hotspot.body} />
                  </div>
                  {media.length > 0 && (
                    <div className="mt-6 grid gap-5 sm:grid-cols-2">
                      {media.map((item, mediaIndex) => (
                        <figure
                          key={`${item.url}-${mediaIndex}`}
                          className="overflow-hidden rounded-card border border-line bg-deep"
                        >
                          {item.kind === 'video' ? (
                            <video
                              controls
                              playsInline
                              preload="metadata"
                              src={item.url}
                              aria-label={item.alt || undefined}
                              className="aspect-[3/2] w-full bg-black object-cover"
                            />
                          ) : (
                            <img
                              src={item.url}
                              srcSet={item.srcSet}
                              sizes={
                                item.srcSet
                                  ? '(min-width: 48rem) 22rem, 100vw'
                                  : undefined
                              }
                              width={item.width}
                              height={item.height}
                              alt={item.alt}
                              loading="lazy"
                              decoding="async"
                              className="aspect-[3/2] w-full object-cover"
                            />
                          )}
                          {item.caption && (
                            <figcaption className="px-3.5 py-2.5 text-sm leading-snug text-mist">
                              {item.caption}
                            </figcaption>
                          )}
                        </figure>
                      ))}
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ol>

        {scene.credits.trim() && (
          <section aria-labelledby="credits" className="mt-14">
            <h2 id="credits" className="label text-signal">
              {t('textPage.credits')}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-mist">
              {scene.credits}
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

export function SceneTextRoute() {
  const { t } = useTranslation();
  const { slug = '' } = useParams();
  const locale = useLocale();
  const scene = useScene(slug, locale);
  const ready = scene.status === 'ready' ? scene.data : null;
  const anchors = useModelAnchors(slug, ready?.model?.url ?? null);
  if (scene.status === 'loading' || (ready && anchors === undefined))
    return (
      <div className="flex h-dvh items-center justify-center">
        <LoadingIndicator label={t('status.loading')} />
      </div>
    );
  if (scene.status === 'error')
    return <ContentUnavailable onRetry={scene.retry} />;
  if (!scene.data) return <NotFoundRoute />;
  return (
    <SceneText scene={scene.data} locale={locale} anchors={anchors ?? null} />
  );
}
