import {
  type ReactNode,
  type Ref,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { RichText } from '@/components/RichText';
import { cardMedia } from '@/content/media';
import type { Hotspot } from '@/content/types';
import { Close, Collapse, Expand, Pause, Play } from './icons';
import { glide } from './layout/shared';
import { MediaGallery } from './MediaGallery';

function formatDuration(seconds: number) {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

const cardLook = 'panel no-scrollbar';
// Darker than the scene's round buttons: these stay pinned over the picture and the text as the card scrolls.
const roundButton =
  'pointer-events-auto flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-abyss/55 text-foam backdrop-blur-md transition-colors hover:border-signal/60 hover:text-signal';

/** Hands focus back to where it was when the card closes, and closes it on Escape. */
function useCardKeys(onClose: () => void) {
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    return () => previous?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

/** Moving on from a card: the station before, the one after, or (on the last one) finishing the topic. */
export interface StationSteps {
  onPrevious: (() => void) | null;
  onNext: (() => void) | null;
  onFinish: () => void;
}

/**
 * Previous and Next at the foot of every card, pinned there while the text scrolls. On the last station
 * Next becomes "Finish topic". The camera follows to the station picked.
 */
function CardSteps({
  steps,
  disabled = false,
}: {
  steps: StationSteps;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const next = steps.onNext ?? steps.onFinish;
  return (
    <div className="sticky bottom-0 z-10 flex items-center justify-between gap-3 border-t border-line bg-abyss/75 px-3.5 py-2 backdrop-blur-md md:px-4 md:py-3">
      <button
        type="button"
        disabled={disabled || !steps.onPrevious}
        onClick={() => steps.onPrevious?.()}
        className="min-h-10 rounded-full border border-line px-4 text-sm text-foam transition-colors enabled:hover:border-signal/60 enabled:hover:text-signal disabled:text-dim/70"
      >
        {t('scene.previous')}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={next}
        className="min-h-10 rounded-full bg-signal px-4 text-sm font-semibold text-abyss transition-colors enabled:hover:bg-foam"
      >
        {steps.onNext ? t('scene.nextStation') : t('scene.finishTopic')}
      </button>
    </div>
  );
}

/** What a card shows: its gallery if it has one, the number, title, text and the video button. */
function CardContent({
  hotspot,
  number,
  total,
  tint,
  headingRef,
  playable = true,
  expandButton,
  steps,
  onClose,
}: {
  hotspot: Hotspot;
  number: number;
  total: number;
  tint: string;
  headingRef?: Ref<HTMLHeadingElement>;
  /** False when the card is out of view: a playing video stops. */
  playable?: boolean;
  expandButton?: ReactNode;
  steps: StationSteps;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const media = cardMedia(hotspot);
  const [current, setCurrent] = useState(0);
  const videos = useRef(new Map<number, HTMLVideoElement>());
  const [playingIndex, setPlayingIndex] = useState<number | null>(null);
  const [durations, setDurations] = useState<Record<number, number>>({});

  const pauseAll = () => videos.current.forEach((video) => video.pause());
  useEffect(() => {
    if (!playable) pauseAll();
  }, [playable]);

  // Only the item on screen plays: moving on pauses the rest.
  const show = (index: number) => {
    if (index === current) return;
    pauseAll();
    setCurrent(index);
  };
  const toggleVideo = (index: number) => {
    const video = videos.current.get(index);
    if (!video) return;
    if (video.paused) {
      videos.current.forEach((other) => other !== video && other.pause());
      void video.play();
    } else video.pause();
  };

  // The button under the text plays the video on screen, or brings the first one in and plays it.
  const firstVideo = media.findIndex((item) => item.kind === 'video');
  const buttonVideo = media[current]?.kind === 'video' ? current : firstVideo;
  const buttonPlaying = playingIndex !== null && playingIndex === buttonVideo;
  const buttonDuration = durations[buttonVideo];
  const onPlayButton = () => {
    if (buttonVideo !== current) show(buttonVideo);
    toggleVideo(buttonVideo);
  };

  const hasMedia = media.length > 0;
  const titleId = `hotspot-title-${hotspot.id}`;
  const closeButton = (
    <button
      type="button"
      aria-label={t('scene.closePanel')}
      onClick={onClose}
      className={roundButton}
    >
      <Close />
    </button>
  );

  return (
    <>
      {/* Pinned to the top of the card while it scrolls, so closing is always one tap away. It takes no
          room: over the picture when there is one, beside the number when there isn't. */}
      <div className="pointer-events-none sticky top-0 z-10 h-0">
        <div className={`flex items-start ${hasMedia ? 'p-3' : 'px-3 pt-3'}`}>
          {expandButton}
          <span className="ml-auto">{closeButton}</span>
        </div>
      </div>
      {hasMedia && (
        <MediaGallery
          media={media}
          tint={tint}
          current={current}
          onCurrentChange={show}
          playingIndex={playingIndex}
          registerVideo={(index, element) => {
            if (element) videos.current.set(index, element);
            else videos.current.delete(index);
          }}
          onVideoEvent={(index, event) => {
            if (event === 'play') setPlayingIndex(index);
            else if (event === 'pause')
              setPlayingIndex((playing) =>
                playing === index ? null : playing,
              );
            else {
              const duration = videos.current.get(index)?.duration;
              if (duration !== undefined && Number.isFinite(duration))
                setDurations((known) => ({ ...known, [index]: duration }));
            }
          }}
          onToggleVideo={toggleVideo}
        />
      )}

      <div className={`px-5 pb-6 ${hasMedia ? 'pt-5' : 'pt-3'}`}>
        {/* Without media the buttons sit beside the number, so there's no empty block above it. */}
        <p
          className={`label text-signal ${hasMedia ? '' : `flex min-h-9 items-center pr-11 ${expandButton ? 'pl-11' : ''}`}`}
        >
          {t('scene.hotspotNumber', {
            number: String(number).padStart(2, '0'),
            total: String(total).padStart(2, '0'),
          })}
        </p>
        <h2
          ref={headingRef}
          id={titleId}
          tabIndex={-1}
          className="mt-2.5 mb-4 display text-[1.625rem] leading-[1.15] font-light text-balance outline-none"
        >
          {hotspot.title}
        </h2>
        <RichText value={hotspot.body} />
        {firstVideo !== -1 && (
          <button
            type="button"
            onClick={onPlayButton}
            className="mt-5 flex w-full items-center gap-3 rounded-full border border-line bg-white/8 p-1.5 pr-4 text-left text-sm transition-colors hover:border-signal/50"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-signal text-abyss">
              {buttonPlaying ? <Pause /> : <Play />}
            </span>
            <span>
              {`${buttonPlaying ? t('scene.pauseVideo') : t('scene.playVideo')}${
                buttonDuration !== undefined
                  ? ` · ${formatDuration(buttonDuration)}`
                  : ''
              }`}
            </span>
          </button>
        )}
      </div>
      {/* Out of reach on the cards at the side of the phone row: they aren't the open station. */}
      <CardSteps steps={steps} disabled={!playable} />
    </>
  );
}

/**
 * Bottom sheet on phones, a card down the right side on larger screens: under the slim header, it can run
 * almost to the bottom, so text and pictures get the room.
 */
export function HotspotPanel({
  hotspot,
  number,
  total,
  tint,
  steps,
  onClose,
}: {
  hotspot: Hotspot;
  number: number;
  total: number;
  tint: string;
  steps: StationSteps;
  onClose: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useCardKeys(onClose);
  // Move focus in so screen readers announce the card.
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <aside
      aria-labelledby={`hotspot-title-${hotspot.id}`}
      className={`absolute inset-x-0 bottom-0 max-h-[70dvh] overflow-y-auto overscroll-y-contain rounded-t-card md:inset-x-auto md:top-17 md:right-5 md:bottom-auto md:max-h-[calc(100dvh-5.5rem)] md:w-96 md:rounded-card ${cardLook}`}
    >
      <CardContent
        hotspot={hotspot}
        number={number}
        total={total}
        tint={tint}
        headingRef={headingRef}
        steps={steps}
        onClose={onClose}
      />
    </aside>
  );
}

/**
 * Phones: the open point as one card in a row of all of them. The cards either side peek in, so it's clear
 * the row slides; swiping (or dragging with a mouse, or tapping a neighbour) opens the next point. A card
 * opens at up to half the screen; when its text doesn't fit, the button at its top left makes it taller.
 */
export function HotspotCarousel({
  hotspots,
  activeId,
  tint,
  onOpen,
  onFinish,
  onClose,
}: {
  hotspots: Hotspot[];
  activeId: string;
  tint: string;
  onOpen: (id: string) => void;
  onFinish: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const row = useRef<HTMLOListElement>(null);
  const headingRefs = useRef(new Map<string, HTMLHeadingElement>());
  const active = hotspots.findIndex((h) => h.id === activeId);
  // The card nearest the middle while the row moves, so it lights up at once instead of when it settles.
  const [live, setLive] = useState<number | null>(null);
  const lit = live ?? active;

  useCardKeys(onClose);
  // Focus follows the open card, so screen readers announce each one. It mustn't scroll the row itself.
  useEffect(() => {
    headingRefs.current.get(activeId)?.focus({ preventScroll: true });
  }, [activeId]);

  const centreOf = (index: number) => {
    const list = row.current;
    const card = list?.children[index] as HTMLElement | undefined;
    if (!list || !card) return null;
    return card.offsetLeft + card.offsetWidth / 2 - list.clientWidth / 2;
  };
  const nearestCard = () => {
    const list = row.current;
    if (!list) return active;
    let nearest = active;
    let best = Infinity;
    Array.from(list.children).forEach((_, index) => {
      const distance = Math.abs((centreOf(index) ?? 0) - list.scrollLeft);
      if (distance < best) {
        best = distance;
        nearest = index;
      }
    });
    return nearest;
  };

  // The card that opened starts in the middle, without sliding there.
  const settledOn = useRef(activeId);
  useLayoutEffect(() => {
    const list = row.current;
    const left = centreOf(active);
    if (list && left !== null) list.scrollLeft = left;
    // Only on open; later changes slide (below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A point picked elsewhere (a pin) slides its card to the middle; a swipe has already put it there.
  const stopGlide = useRef<() => void>(() => {});
  useEffect(() => {
    if (activeId === settledOn.current) return;
    settledOn.current = activeId;
    const list = row.current;
    const left = centreOf(active);
    if (!list || left === null) return;
    stopGlide.current();
    stopGlide.current = glide(list, 'left', left);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);
  useEffect(() => () => stopGlide.current(), []);

  // When the row comes to rest on another card, that point opens (and the camera goes to it).
  const settle = useRef<number | undefined>(undefined);
  const dragging = useRef(false);
  const settleOnNearest = () => {
    const id = hotspots[nearestCard()]?.id;
    if (!id || id === settledOn.current) return;
    settledOn.current = id;
    onOpen(id);
  };
  // Every card in the row is as tall as the open one, so the row reads as one sheet. While it slides, the
  // height blends from one card's own height to the next card's, following the finger.
  const contents = useRef<(HTMLDivElement | null)[]>([]);
  // Cards whose text doesn't fit at half the screen; only they offer the button that makes them taller.
  const [tall, setTall] = useState<readonly boolean[]>([]);
  const fitHeights = (animate: boolean) => {
    const list = row.current;
    if (!list) return;
    const cards = Array.from(list.children) as HTMLElement[];
    const area = (list.offsetParent as HTMLElement | null)?.clientHeight;
    const screen = area ?? window.innerHeight;
    const half = screen * 0.5;
    const cap = expanded ? screen * 0.85 : half;
    // Content plus the card's 1px borders, up to the cap.
    const needed = cards.map(
      (_, index) => (contents.current[index]?.offsetHeight ?? half) + 2,
    );
    const own = needed.map((height) => Math.min(cap, height));
    const overflowing = needed.map((height) => height > half + 1);
    setTall((known) =>
      known.length === overflowing.length &&
      known.every((value, index) => value === overflowing[index])
        ? known
        : overflowing,
    );
    const first = centreOf(0) ?? 0;
    const step = (centreOf(1) ?? first + 1) - first || 1;
    const position = Math.max(
      0,
      Math.min(cards.length - 1, (list.scrollLeft - first) / step),
    );
    const from = Math.floor(position);
    const to = Math.min(from + 1, cards.length - 1);
    const height = own[from]! + (own[to]! - own[from]!) * (position - from);
    const motion =
      animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const card of cards) {
      card.style.transition = motion
        ? 'height 300ms ease, opacity 100ms ease-out'
        : 'opacity 100ms ease-out';
      card.style.height = `${height}px`;
    }
  };
  // Before the first paint, and again (animated) when the cards expand or shrink.
  const sized = useRef(false);
  useLayoutEffect(() => {
    fitHeights(sized.current);
    sized.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);
  // Content can change size after it loads (fonts, video), and so can the screen.
  useEffect(() => {
    const observer = new ResizeObserver(() => fitHeights(false));
    contents.current.forEach((content) => content && observer.observe(content));
    const list = row.current;
    if (list?.offsetParent) observer.observe(list.offsetParent);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, hotspots]);

  const onScroll = () => {
    fitHeights(false);
    setLive(nearestCard());
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      if (!dragging.current) settleOnNearest();
    }, 150);
  };
  useEffect(() => () => window.clearTimeout(settle.current), []);

  // A mouse can't swipe: let it drag the row.
  const drag = useRef({ x: 0, left: 0, moved: false });
  const suppressClickUntil = useRef(0);
  const onPointerDown = (event: React.PointerEvent<HTMLOListElement>) => {
    const list = row.current;
    if (event.pointerType !== 'mouse' || !list) return;
    dragging.current = true;
    drag.current = { x: event.clientX, left: list.scrollLeft, moved: false };
  };
  const onPointerMove = (event: React.PointerEvent<HTMLOListElement>) => {
    const list = row.current;
    if (!dragging.current || !list) return;
    const dx = event.clientX - drag.current.x;
    if (Math.abs(dx) > 4 && !drag.current.moved) {
      drag.current.moved = true;
      list.style.scrollSnapType = 'none';
      list.setPointerCapture(event.pointerId);
    }
    if (drag.current.moved) list.scrollLeft = drag.current.left - dx;
  };
  const endDrag = (event: React.PointerEvent) => {
    const list = row.current;
    if (!dragging.current || !list) return;
    dragging.current = false;
    if (!drag.current.moved) return;
    // The click that ends a drag isn't a tap on whatever is under the mouse.
    suppressClickUntil.current = event.timeStamp + 300;
    list.style.scrollSnapType = '';
    const index = nearestCard();
    const left = centreOf(index);
    if (left !== null) {
      stopGlide.current();
      stopGlide.current = glide(list, 'left', left);
    }
    settleOnNearest();
  };

  const expandButton = (
    <button
      type="button"
      aria-label={expanded ? t('scene.collapsePanel') : t('scene.expandPanel')}
      aria-expanded={expanded}
      onClick={() => setExpanded((value) => !value)}
      className={roundButton}
    >
      {expanded ? <Collapse /> : <Expand />}
    </button>
  );

  return (
    <ol
      ref={row}
      aria-label={t('scene.hotspots')}
      onScroll={onScroll}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      // The row spans the screen but only its cards take taps, so the scene above stays usable.
      className="pointer-events-none absolute inset-x-0 bottom-0 no-scrollbar flex snap-x snap-mandatory items-end gap-2 overflow-x-auto px-7 pb-[max(0.5rem,env(safe-area-inset-bottom))] mouse:cursor-grab"
    >
      {hotspots.map((hotspot, index) => {
        const isActive = index === active;
        return (
          <li
            key={hotspot.id}
            aria-current={isActive ? 'true' : undefined}
            aria-hidden={isActive ? undefined : true}
            onClickCapture={(event) => {
              const dragged = event.timeStamp < suppressClickUntil.current;
              // A tap on a card at the side brings it in instead of pressing what's on it.
              if (dragged || !isActive) {
                event.stopPropagation();
                event.preventDefault();
              }
              if (!dragged && !isActive) onOpen(hotspot.id);
            }}
            className={`pointer-events-auto w-full shrink-0 snap-center overflow-y-auto overscroll-y-contain rounded-card ${cardLook} ${index === lit ? '' : 'opacity-55'}`}
          >
            <div
              ref={(element) => {
                contents.current[index] = element;
              }}
            >
              <CardContent
                hotspot={hotspot}
                number={index + 1}
                total={hotspots.length}
                tint={tint}
                headingRef={(element: HTMLHeadingElement | null) => {
                  if (element) headingRefs.current.set(hotspot.id, element);
                  else headingRefs.current.delete(hotspot.id);
                }}
                playable={isActive}
                expandButton={tall[index] ? expandButton : undefined}
                steps={{
                  onPrevious:
                    index > 0 ? () => onOpen(hotspots[index - 1]!.id) : null,
                  onNext:
                    index < hotspots.length - 1
                      ? () => onOpen(hotspots[index + 1]!.id)
                      : null,
                  onFinish,
                }}
                onClose={onClose}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
