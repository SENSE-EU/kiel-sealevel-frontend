import { useEffect, useRef, useState } from 'react';
import { preloadScene } from './preloadScene';
import type { ModelSource, SceneEngine } from './SceneEngine';

declare global {
  interface Window {
    /** Development only: for the snapshot script (scripts/scene-snapshots.ts). */
    __sceneEngine?: SceneEngine;
    __sceneAnchors?: string[];
  }
}

/** Development only: `?clock=<seconds>` freezes the scene's clock so captures repeat exactly. */
function frozenClock() {
  if (!import.meta.env.DEV) return undefined;
  const value = new URLSearchParams(window.location.search).get('clock');
  const seconds = value === null ? NaN : Number(value);
  return Number.isFinite(seconds) ? seconds : undefined;
}

type Loaded =
  | { key: string; engine: SceneEngine; anchors: ReadonlySet<string> }
  | { key: string; unsupported: true };

export type EngineState =
  | { status: 'loading'; progress: number }
  | { status: 'ready'; engine: SceneEngine; anchors: ReadonlySet<string> }
  | { status: 'unsupported' };

/** How long to wait for the browser to give a lost context back before asking for a new one. */
const RESTORE_WAIT_MS = 5000;
/**
 * Losing the context this often in a short while means the device can't hold the scene: show the list. Losses
 * further apart (a phone that sleeps now and then over a long visit) don't add up.
 */
const MAX_CONTEXT_LOSSES = 3;
const LOSS_WINDOW_MS = 10 * 60_000;

/**
 * Creates the engine and (re)loads the model when its URL changes, not when texts change. When the GPU
 * drops the WebGL context the engine is built again, which reloads the model from the browser cache.
 */
export function useSceneEngine(
  slug: string,
  modelUrl: string | null,
  sizeBytes: number | undefined,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [progress, setProgress] = useState(0);
  // Bumped to build the engine again after a context loss.
  const [generation, setGeneration] = useState(0);
  const losses = useRef<number[]>([]);
  const key = `${modelUrl ?? 'fallback'}#${generation}`;

  // Each scene gets its own allowance of losses.
  useEffect(() => {
    losses.current = [];
  }, [slug, modelUrl]);

  useEffect(() => {
    let active = true;
    let engine: SceneEngine | null = null;
    let stopWatching: (() => void) | null = null;
    let restoreTimer: ReturnType<typeof setTimeout> | undefined;

    function rebuild() {
      clearTimeout(restoreTimer);
      if (active) setGeneration((value) => value + 1);
    }

    function contextLost() {
      if (!active) return;
      const now = performance.now();
      losses.current = [
        ...losses.current.filter((time) => now - time < LOSS_WINDOW_MS),
        now,
      ];
      console.warn('[scene] WebGL context lost', losses.current.length);
      if (losses.current.length >= MAX_CONTEXT_LOSSES) {
        setLoaded({ key, unsupported: true });
        return;
      }
      // Shows the loading state again until the new engine is ready.
      setLoaded(null);
      setProgress(0);
      restoreTimer = setTimeout(rebuild, RESTORE_WAIT_MS);
    }

    async function start() {
      try {
        preloadScene(slug);
        // Three.js is most of the scene page's code; the page around it shows while it arrives.
        const { SceneEngine } = await import('./SceneEngine');
        if (!active) return;
        const frozenSeconds = frozenClock();
        engine = new SceneEngine(
          containerRef.current!,
          slug,
          frozenSeconds === undefined ? {} : { frozenSeconds },
        );
        stopWatching = engine.onContextLoss(contextLost, rebuild);
        const source: ModelSource | null = modelUrl
          ? { url: modelUrl, ...(sizeBytes !== undefined && { sizeBytes }) }
          : null;
        const anchors = await engine.load(source, (fraction) => {
          if (active) setProgress(Math.round(fraction * 100));
        });
        if (import.meta.env.DEV && active) {
          window.__sceneEngine = engine;
          window.__sceneAnchors = [...anchors];
        }
        if (active) setLoaded({ key, engine, anchors });
      } catch (error) {
        console.error('[scene] WebGL is unavailable', error);
        if (active) setLoaded({ key, unsupported: true });
      }
    }
    void start();

    return () => {
      active = false;
      clearTimeout(restoreTimer);
      stopWatching?.();
      engine?.dispose();
      setProgress(0);
    };
  }, [slug, key, modelUrl, sizeBytes]);

  let state: EngineState = { status: 'loading', progress };
  if (loaded?.key === key) {
    state =
      'unsupported' in loaded
        ? { status: 'unsupported' }
        : { status: 'ready', engine: loaded.engine, anchors: loaded.anchors };
  }
  return { containerRef, state };
}
