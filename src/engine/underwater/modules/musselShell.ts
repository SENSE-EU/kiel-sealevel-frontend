/** The shape and colours of one blue mussel, shared by the scenes that draw their own. */

/** A cross-section: half height and half thickness, as shares of the length, `at` a share of the length. */
export interface Ring {
  at: number;
  height: number;
  thickness: number;
}
export const CLOSE: Ring[] = [
  { at: 0.22, height: 0.15, thickness: 0.15 },
  { at: 0.58, height: 0.26, thickness: 0.2 },
  { at: 0.88, height: 0.21, thickness: 0.12 },
];

/** Linear colours: blue-black shells, some brown young ones, a worn beak and a pale growing edge. */
export const SHELL = [
  [0.036, 0.045, 0.08],
  [0.026, 0.032, 0.055],
  [0.05, 0.052, 0.075],
  [0.085, 0.06, 0.033],
] as const;
const BEAK = [0.2, 0.18, 0.18] as const;
const EDGE = [0.2, 0.17, 0.11] as const;

/**
 * The colour of a mussel shell at `along` (0 the beak, 1 the broad end) and `seam` (0 the ridge, 1 where the
 * valves meet). `shade` is how light it is.
 */
export function shellColour(
  tint: readonly [number, number, number],
  shade: number,
  along: number,
  seam: number,
): [number, number, number] {
  const beak = Math.max(0, 1 - along / 0.25) * 0.5;
  const edge = Math.max(seam * 0.35, along > 0.95 ? 1 : 0) * along;
  const at = (c: 0 | 1 | 2) =>
    shade *
    (tint[c] * (1 - beak) * (1 - edge) +
      BEAK[c] * beak * (1 - edge) +
      EDGE[c] * edge);
  return [at(0), at(1), at(2)];
}
