/**
 * Decides when a device can't keep up and the scene should be drawn more cheaply. Pure: the engine feeds it
 * frame times and applies the level it answers with.
 */

/** Slower than this (25 fps) counts as a slow frame. Phones idle at 30 fps, so that must pass. */
const SLOW_FRAME_MS = 40;
/** Frames judged together, about two seconds on a slow phone, and the share of them that must be slow. */
const WINDOW = 45;
const SLOW_SHARE = 0.6;
/** Frames ignored at the start and after each step, while shaders compile and buffers resize. */
const SETTLE = 30;

export interface Quality {
  /** 0 is full quality. It only ever goes up: quality that came and went would be worse than either. */
  readonly level: number;
  readonly settle: number;
  readonly frames: number;
  readonly slow: number;
}

export const startQuality = (level = 0): Quality => ({
  level,
  settle: SETTLE,
  frames: 0,
  slow: 0,
});

/** `frameMs` is null when the time since the last frame says nothing: a frozen clock, or a tab just back. */
export function watchFrame(
  state: Quality,
  frameMs: number | null,
  levels: number,
): Quality {
  if (frameMs === null || state.level >= levels - 1) return state;
  if (state.settle > 0) return { ...state, settle: state.settle - 1 };
  const frames = state.frames + 1;
  const slow = state.slow + (frameMs > SLOW_FRAME_MS ? 1 : 0);
  if (frames < WINDOW) return { ...state, frames, slow };
  return slow >= WINDOW * SLOW_SHARE
    ? startQuality(state.level + 1)
    : { ...state, frames: 0, slow: 0 };
}
