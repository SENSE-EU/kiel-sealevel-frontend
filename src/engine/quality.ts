/**
 * Decides when a device can't keep up and the scene should be drawn more cheaply. Pure: the engine feeds it
 * frame times and applies the level it answers with.
 */

/** Slower than this (25 fps) counts as a slow frame. Phones idle at 30 fps, so that must pass. */
const SLOW_FRAME_MS = 40;
/**
 * Frames are judged together over this long (ms), so that the slowest devices don't wait longest for relief,
 * but never fewer than `MIN_FRAMES` of them; this share must be slow.
 */
const WINDOW_MS = 2500;
const MIN_FRAMES = 10;
const SLOW_SHARE = 0.6;
/** Ignored at the start and after each step (ms), while shaders compile and buffers resize. */
const SETTLE_MS = 1500;

export interface Quality {
  /** 0 is full quality. It only ever goes up: quality that came and went would be worse than either. */
  readonly level: number;
  /** Time still to ignore, and the time, frames and slow frames in the current window. */
  readonly settle: number;
  readonly elapsed: number;
  readonly frames: number;
  readonly slow: number;
}

export const startQuality = (level = 0): Quality => ({
  level,
  settle: SETTLE_MS,
  elapsed: 0,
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
  if (state.settle > 0) return { ...state, settle: state.settle - frameMs };
  const elapsed = state.elapsed + frameMs;
  const frames = state.frames + 1;
  const slow = state.slow + (frameMs > SLOW_FRAME_MS ? 1 : 0);
  if (elapsed < WINDOW_MS || frames < MIN_FRAMES)
    return { ...state, elapsed, frames, slow };
  return slow >= frames * SLOW_SHARE
    ? startQuality(state.level + 1)
    : { ...state, elapsed: 0, frames: 0, slow: 0 };
}
