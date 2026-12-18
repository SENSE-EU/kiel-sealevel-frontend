import { type RefObject, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'kiel-sealevel:hint-seen';

function alreadySeen() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * How to get around, for a first visit: gone after the first tap, drag or key press in the scene, or once a
 * station opens, and not shown again in this browser. Screen readers get the same from the scene's label.
 */
export function FirstVisitHint({
  sceneRef,
  dismissed,
  bottom,
}: {
  /** The 3D view, whose first touch counts as having got the idea. */
  sceneRef: RefObject<HTMLElement | null>;
  /** True once the visitor has done something themselves (opened a station). */
  dismissed: boolean;
  /** Pixels of controls under it, so it sits just above them. */
  bottom: number;
}) {
  const { t } = useTranslation();
  const [seen, setSeen] = useState(alreadySeen);
  const coarse =
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: coarse)').matches;

  const gone = seen || dismissed;
  useEffect(() => {
    if (!gone) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* Storage can be off; the hint then shows again next time. */
    }
  }, [gone]);
  useEffect(() => {
    const scene = sceneRef.current;
    if (gone || !scene) return;
    const done = () => setSeen(true);
    scene.addEventListener('pointerdown', done, { once: true });
    scene.addEventListener('keydown', done, { once: true });
    return () => {
      scene.removeEventListener('pointerdown', done);
      scene.removeEventListener('keydown', done);
    };
  }, [sceneRef, gone]);

  if (gone) return null;
  return (
    <p
      aria-hidden
      style={{ bottom: bottom + 16 }}
      className="pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 rounded-full panel px-4 py-2 text-center text-sm whitespace-nowrap text-foam"
    >
      {coarse ? t('scene.hintTouch') : t('scene.hintMouse')}
    </p>
  );
}
