import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useScenes } from '@/content/hooks';
import type { Scene } from '@/content/types';
import type { Locale } from '@/i18n/locales';
import { ArrowRight } from './icons';

const secondary =
  'flex min-h-11 items-center justify-center rounded-full border border-line px-5 text-sm text-foam transition-colors hover:border-signal/60 hover:text-signal';

/**
 * The end of a topic and the way on: shown after "Finish topic", or once every station has been seen. A
 * modal dialog, so focus stays in it and Escape (or "Revisit a station") goes back to the scene.
 */
export function TopicFinished({
  scene,
  locale,
  seen,
  total,
  onClose,
}: {
  scene: Scene;
  locale: Locale;
  seen: number;
  total: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const revisit = useRef<HTMLButtonElement>(null);
  const scenes = useScenes(locale);
  const list = scenes.status === 'ready' ? scenes.data : [];
  const index = list.findIndex((other) => other.slug === scene.slug);
  const next = index >= 0 ? list[index + 1] : undefined;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    // Hands focus back to where it was (the card's button, a pin) when it closes.
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    // The gentlest choice first: back to the scene, nothing lost.
    revisit.current?.focus();
    return () => {
      element.close();
      previous?.focus?.();
    };
  }, []);

  const allSeen = seen >= total;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="topic-finished-title"
      // Escape closes a modal dialog by itself; keep React's state in step.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(event) => event.target === dialog.current && onClose()}
      className="m-auto w-[min(36rem,calc(100vw-2rem))] max-w-none rounded-card panel p-0 text-foam backdrop:bg-abyss/70 backdrop:backdrop-blur-sm"
    >
      <div className="flex flex-col gap-6 p-6 md:p-8">
        <div>
          <p className="label text-signal">{scene.title}</p>
          <h2
            id="topic-finished-title"
            className="mt-2 display text-[1.75rem] leading-[1.15] font-light text-balance md:text-[2rem]"
          >
            {allSeen
              ? t('finished.allSeen', { count: total })
              : t('finished.end')}
          </h2>
          {!allSeen && (
            <p className="mt-2 text-sm text-mist">
              {t('finished.seen', { visited: seen, total })}
            </p>
          )}
          {/* The topic's one-line summary until the CMS has a key takeaway of its own. */}
          {scene.teaser && (
            <p className="mt-4 text-[0.9375rem] leading-relaxed text-mist">
              {scene.teaser}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap">
          {next ? (
            <Link
              to={`/${locale}/scenes/${next.slug}`}
              aria-label={t('finished.nextTopicLabel', { title: next.title })}
              className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-signal px-5 text-sm font-semibold text-abyss transition-colors hover:bg-foam"
            >
              {t('finished.nextTopic')}
              <ArrowRight />
            </Link>
          ) : null}
          <Link to={`/${locale}`} className={secondary}>
            {t('finished.allTopics')}
          </Link>
          <button
            type="button"
            ref={revisit}
            onClick={onClose}
            className={secondary}
          >
            {t('finished.revisit')}
          </button>
        </div>
        {scenes.status === 'ready' && !next && (
          <p className="-mt-2 text-sm text-mist">{t('finished.comingSoon')}</p>
        )}
      </div>
    </dialog>
  );
}
