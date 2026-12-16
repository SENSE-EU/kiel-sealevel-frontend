import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Hotspot } from '@/content/types';

/**
 * Where the visitor is ("Station 2 of 5", with a dot per station) and, behind it, the plain list of all
 * stations outside the 3D view: every station stays reachable by keyboard, with its visited state, and
 * the text version is one step away.
 */
export function HotspotList({
  hotspots,
  visited,
  currentId,
  onOpen,
  textHref,
  credits,
}: {
  hotspots: Hotspot[];
  visited: string[];
  /** The station open or picked right now; none before the first pick. */
  currentId: string | null;
  onOpen: (id: string) => void;
  /** The scene as plain text, for reading without the 3D view. */
  textHref: string;
  /** The scene's credits from the CMS, shown under the list when there are any. */
  credits?: string;
}) {
  const { t } = useTranslation();
  const details = useRef<HTMLDetailsElement>(null);
  const total = hotspots.length;
  const counter = {
    visited: hotspots.filter((h) => visited.includes(h.id)).length,
    total,
  };
  const current = hotspots.findIndex((h) => h.id === currentId);
  const position =
    current >= 0
      ? t('scene.stationProgress', { number: current + 1, total })
      : t('scene.pointsCount', { count: total });
  const close = () => {
    if (details.current) details.current.open = false;
  };

  return (
    <details
      ref={details}
      className="group relative text-sm"
      onKeyDown={(event) => {
        // Escape closes the list without closing an open card behind it.
        if (event.key === 'Escape' && details.current?.open) {
          event.stopPropagation();
          close();
          details.current.querySelector('summary')?.focus();
        }
      }}
    >
      <summary
        aria-label={`${t('scene.stationList')}: ${position}, ${t('scene.counterLabel', counter)}`}
        className="flex h-9 cursor-pointer list-none items-center gap-2.5 rounded-full panel px-3 text-[0.8125rem] text-mist transition-colors group-open:text-foam hover:text-foam [&::-webkit-details-marker]:hidden"
      >
        {/* Phones show the dots only; the words are in the label for screen readers. */}
        <span aria-hidden className="hidden whitespace-nowrap sm:inline">
          {position}
        </span>
        <span aria-hidden className="flex items-center gap-1.5">
          {hotspots.map((hotspot, index) => (
            <span
              key={hotspot.id}
              className={`rounded-full transition-[background-color,border-color] ${
                index === current
                  ? 'size-2.5 bg-signal'
                  : visited.includes(hotspot.id)
                    ? 'size-2 bg-signal/60'
                    : 'size-2 border border-foam/60'
              }`}
            />
          ))}
        </span>
      </summary>
      <div className="absolute top-full right-0 z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-card panel p-1.5">
        <p className="flex items-baseline justify-between gap-3 px-2.5 pt-1.5 pb-2">
          <span className="label text-signal">{t('scene.hotspots')}</span>
          <span className="text-xs text-mist">
            {t('scene.counterLabel', counter)}
          </span>
        </p>
        <ol className="max-h-[50dvh] space-y-0.5 overflow-y-auto">
          {hotspots.map((hotspot, index) => (
            <li key={hotspot.id}>
              <button
                type="button"
                aria-current={index === current ? 'true' : undefined}
                onClick={() => {
                  // Close the list so it doesn't cover what was just picked.
                  close();
                  onOpen(hotspot.id);
                }}
                className="flex min-h-10 w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-white/8 aria-[current=true]:bg-white/12"
              >
                <span className="label text-signal">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="flex-1 leading-snug">{hotspot.title}</span>
                {visited.includes(hotspot.id) && (
                  <span className="flex shrink-0 items-center">
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full bg-signal"
                    />
                    <span className="sr-only">{t('scene.visited')}</span>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
        <Link
          to={textHref}
          className="mx-1 mt-1.5 flex min-h-10 flex-col justify-center rounded-xl border-t border-line px-1.5 py-2 transition-colors hover:bg-white/8"
        >
          <span className="text-foam">{t('scene.textVersion')}</span>
          <span className="text-xs text-mist">
            {t('scene.textVersionHint')}
          </span>
        </Link>
        {credits && (
          <p className="mx-2.5 mt-1.5 border-t border-line pt-2 pb-1.5 text-xs leading-snug text-mist">
            {credits}
          </p>
        )}
      </div>
    </details>
  );
}
