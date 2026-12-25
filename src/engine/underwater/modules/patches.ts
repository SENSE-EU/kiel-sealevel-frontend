import {
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Quaternion,
  Vector3,
} from 'three';
import { TURNS } from './morph';

export type Rgb = readonly [number, number, number];

/**
 * A piece of smooth surface that a plant or an animal is made of: a blade, a twig, half a mussel. It is given as
 * a function, so it can be drawn with as many or as few triangles as the distance asks for.
 */
export interface Patch {
  /**
   * The place for `along` 0-1 (root to tip) and `across` -1 to 1. Must also work a little past the edges.
   * `rows` is how many rows of quads will draw it: ripples too fine for them have to be left out.
   */
  at(along: number, across: number, out: Vector3, rows: number): Vector3;
  /** Linear. */
  colour(along: number, across: number): Rgb;
  /** Rows and columns of quads at each level, nearest first. Without an entry it has shrunk away. */
  grid: readonly (readonly [rows: number, columns: number] | null)[];
}

interface Corner {
  position: Vector3;
  normal: Vector3;
  colour: Rgb;
}

const STEP = 0.004;
function normalAt(patch: Patch, along: number, across: number, rows: number) {
  const a = new Vector3();
  const b = new Vector3();
  // At a tip every `across` is one point: look just before it instead.
  for (const inset of [0, 0.02, 0.06]) {
    const t = MathUtils.clamp(along, inset, 1 - inset);
    const side = patch
      .at(t, across + STEP, new Vector3(), rows)
      .sub(patch.at(t, across - STEP, a, rows));
    const up = patch
      .at(t + STEP, across, new Vector3(), rows)
      .sub(patch.at(t - STEP, across, b, rows));
    const normal = side.cross(up);
    if (normal.lengthSq() > 1e-20) return normal.normalize();
  }
  return new Vector3(0, 1, 0);
}

const cornerAt = (
  patch: Patch,
  along: number,
  across: number,
  rows: number,
): Corner => ({
  position: patch.at(along, across, new Vector3(), rows),
  normal: normalAt(patch, along, across, rows),
  colour: patch.colour(along, across),
});

/** A corner between the ones of the next level's quads. */
function between(
  corners: readonly Corner[],
  [rows, columns]: readonly [number, number],
  along: number,
  across: number,
): Corner {
  const row = Math.min(rows - 1, Math.floor(along * rows + 1e-6));
  const column = Math.min(
    columns - 1,
    Math.floor(((across + 1) / 2) * columns + 1e-6),
  );
  const v = along * rows - row;
  const u = ((across + 1) / 2) * columns - column;
  const position = new Vector3();
  const normal = new Vector3();
  const colour = [0, 0, 0] as [number, number, number];
  for (const [r, c, weight] of [
    [row, column, (1 - v) * (1 - u)],
    [row, column + 1, (1 - v) * u],
    [row + 1, column, v * (1 - u)],
    [row + 1, column + 1, v * u],
  ] as const) {
    const corner = corners[r * (columns + 1) + c]!;
    position.addScaledVector(corner.position, weight);
    normal.addScaledVector(corner.normal, weight);
    for (const k of [0, 1, 2]) colour[k]! += corner.colour[k]! * weight;
  }
  return { position, normal: normal.normalize(), colour };
}

function gridOf(patch: Patch, [rows, columns]: readonly [number, number]) {
  const corners: Corner[] = [];
  for (let row = 0; row <= rows; row++)
    for (let column = 0; column <= columns; column++)
      corners.push(
        cornerAt(patch, row / rows, (column / columns) * 2 - 1, rows),
      );
  return corners;
}

/**
 * One level of a set of patches as a geometry for `morph`: `next*` hold what each vertex turns into before the
 * next level takes over. `switches` are the distances (m) from which each next level is drawn. The uv is
 * `along` and `across` (0-1).
 */
export function patchGeometry(
  patches: readonly Patch[],
  level: number,
  switches: readonly number[],
): BufferGeometry {
  const from = switches[level] ?? 0;
  const names = {
    position: [] as number[],
    normal: [] as number[],
    color: [] as number[],
    uv: [] as number[],
    nextPosition: [] as number[],
    nextNormal: [] as number[],
    nextColour: [] as number[],
    nextUv: [] as number[],
  };
  const index: number[] = [];
  for (const patch of patches) {
    const size = patch.grid[level];
    if (!size) continue;
    const [rows, columns] = size;
    const first = names.position.length / 3;
    const now = gridOf(patch, size);
    const nextSize = patch.grid[level + 1];
    const next = nextSize ? gridOf(patch, nextSize) : null;
    now.forEach((corner, i) => {
      const along = Math.floor(i / (columns + 1)) / rows;
      const across = ((i % (columns + 1)) / columns) * 2 - 1;
      let then = corner;
      if (next) then = between(next, nextSize!, along, across);
      else if (from > 0)
        // Gone on the next level: it shrinks into its root.
        then = { ...corner, position: patch.at(0, 0, new Vector3(), rows) };
      const uv = [along, (across + 1) / 2];
      names.position.push(...corner.position.toArray());
      names.normal.push(...corner.normal.toArray());
      names.color.push(...corner.colour);
      names.uv.push(...uv);
      names.nextPosition.push(...then.position.toArray());
      names.nextNormal.push(...then.normal.toArray());
      names.nextColour.push(...then.colour);
      names.nextUv.push(...uv, from);
    });
    const same = (a: number, b: number) =>
      now[a]!.position.distanceToSquared(now[b]!.position) < 1e-14;
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const a = row * (columns + 1) + column;
        const [b, c, d] = [a + 1, a + columns + 1, a + columns + 2];
        if (!same(a, b)) index.push(first + a, first + b, first + c);
        if (!same(c, d)) index.push(first + b, first + d, first + c);
      }
  }
  const geometry = new BufferGeometry();
  for (const [name, values] of Object.entries(names))
    geometry.setAttribute(
      name,
      new BufferAttribute(new Float32Array(values), name === 'uv' ? 2 : 3),
    );
  geometry.setIndex(index);
  // For scripts/scene-triangles.ts.
  geometry.userData.turnsFrom = (switches[level] ?? Infinity) * TURNS;
  return geometry;
}

/** A curved line that a stem or a blade follows, with the way its flat side faces. */
export interface Spine {
  point(t: number, out: Vector3): Vector3;
  /** Unit vectors: along the line, to its side, and out of its flat face. */
  frame(t: number): { along: Vector3; side: Vector3; face: Vector3 };
}

/** A spine through a cubic Bézier curve. `side` is turned square to the line, and then by `twist` radians in all. */
export function spine(
  [a, b, c, d]: readonly [Vector3, Vector3, Vector3, Vector3],
  side: Vector3,
  twist = 0,
): Spine {
  const turn = new Quaternion();
  return {
    point(t, out) {
      const s = 1 - t;
      return out
        .set(0, 0, 0)
        .addScaledVector(a, s * s * s)
        .addScaledVector(b, 3 * s * s * t)
        .addScaledVector(c, 3 * s * t * t)
        .addScaledVector(d, t * t * t);
    },
    frame(t) {
      const s = 1 - t;
      const along = new Vector3()
        .addScaledVector(a, -s * s)
        .addScaledVector(b, s * s - 2 * s * t)
        .addScaledVector(c, 2 * s * t - t * t)
        .addScaledVector(d, t * t)
        .normalize();
      const flat = side
        .clone()
        .addScaledVector(along, -side.dot(along))
        .normalize()
        .applyQuaternion(turn.setFromAxisAngle(along, twist * t));
      return {
        along,
        side: flat,
        face: new Vector3().crossVectors(flat, along),
      };
    },
  };
}

/** A round stem along a spine, `radius` by how far along. */
export function tube(line: Spine, radius: (t: number) => number): Patch['at'] {
  return (along, across, out) => {
    const { side, face } = line.frame(along);
    const angle = across * Math.PI;
    const r = radius(along);
    return line
      .point(along, out)
      .addScaledVector(side, Math.sin(angle) * r)
      .addScaledVector(face, Math.cos(angle) * r);
  };
}
