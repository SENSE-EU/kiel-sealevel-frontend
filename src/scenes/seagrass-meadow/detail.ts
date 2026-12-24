/**
 * How much detail the seagrass gets at each distance, and how that shrinks to fit a triangle budget. Plain
 * arithmetic, so it can be tested without a GPU.
 */

export interface Detail {
  /** Blades per clump at each level, nearest first. */
  blades: readonly number[];
  /** Segments per blade at each level. Each level has half the one before, so it can morph into it. */
  segments: readonly number[];
  /** Where each next level starts, in metres from the camera. One fewer than there are levels. */
  switches: readonly number[];
}

/** The wild meadow, from the 3D team's clumps. */
export const MEADOW: { desktop: Detail; phone: Detail } = {
  desktop: {
    blades: [34, 28, 20, 13],
    segments: [8, 4, 2, 1],
    switches: [1.6, 3.4, 6.5],
  },
  phone: { blades: [26, 19, 12], segments: [4, 2, 1], switches: [2.6, 5.5] },
};

/** Young shoots in the planting frames: the same blades, fewer to a clump. */
export const PLANTED: { desktop: Detail; phone: Detail } = {
  desktop: {
    blades: [6, 6, 5, 4],
    segments: [8, 4, 2, 1],
    switches: [1.6, 3.4, 6.5],
  },
  phone: { blades: [6, 5, 4], segments: [4, 2, 1], switches: [2.6, 5.5] },
};

/** Most triangles in one frame, for the whole scene. A little under the agreed 120k and 100k. */
export const CAP = { desktop: 118_000, phone: 95_000 };

/** The furthest the switch distances may be pulled in to fit the cap. */
export const MIN_SCALE = 0.2;
/** Detail aims a little under the cap, so it can ease there instead of being cut off at it. */
const COMFORT = 0.95;
const EASE = 3;

/** A blade is a strip that ends in one triangle. */
export const trianglesPerClump = (blades: number, segments: number) =>
  blades * (2 * segments - 1);

/** The level for a clump `distance` away, with the switch distances scaled by `scale`. */
export function levelFor(
  distance: number,
  switches: readonly number[],
  scale: number,
): number {
  let level = 0;
  while (level < switches.length && distance >= switches[level]! * scale)
    level++;
  return level;
}

/**
 * The largest scale, from `most` down to `MIN_SCALE`, at which `trianglesAt` fits the budget. Pulling the switches
 * in never adds triangles, so halving the interval finds it.
 */
export function fitScale(
  budget: number,
  trianglesAt: (scale: number) => number,
  most = 1,
): number {
  if (trianglesAt(most) <= budget) return most;
  let fits = MIN_SCALE;
  let over = most;
  for (let i = 0; i < 8; i++) {
    const middle = (fits + over) / 2;
    if (trianglesAt(middle) <= budget) fits = middle;
    else over = middle;
  }
  return fits;
}

/**
 * Next frame's scale: eases to where it is comfortable, so detail never jumps, but is never above what the
 * cap allows. `most` is the ceiling on a device that can't keep up. With a frozen clock (zero delta) it goes straight there.
 */
export function nextScale(
  current: number,
  budget: number,
  trianglesAt: (scale: number) => number,
  delta: number,
  most = 1,
): number {
  const goal = fitScale(budget * COMFORT, trianglesAt, most);
  if (delta <= 0) return goal;
  const eased = current + (goal - current) * (1 - Math.exp(-EASE * delta));
  return trianglesAt(eased) <= budget ? eased : fitScale(budget, trianglesAt);
}
