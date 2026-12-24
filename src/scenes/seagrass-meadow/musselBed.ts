import {
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Matrix4,
  Vector3,
  type Material,
} from 'three';
import type { SceneModule } from '@/engine/underwater/definition';
import { mussels } from '@/engine/underwater/modules/mussels';
import { seededRandom } from '@/engine/underwater/random';
import { shadeMap } from './shadeMap';

/** Mussels in one clump, and how far from its centre they sit (m, before the placement's scale). */
const SHELLS = 17;
const RADIUS = 0.1;
/** Shell length (m), before the placement's scale. */
const LENGTH = [0.034, 0.052] as const;

/** Where each next level of a clump starts, metres from the camera. */
export const MUSSEL_SWITCHES = [0.9, 2.3, 4.2];

/** The share of the way to a switch at which a clump starts turning into the next level. */
const TURNS = 0.65;

/** A cross-section: half height and half thickness, as shares of the length, `at` a share of the length. */
interface Ring {
  at: number;
  height: number;
  thickness: number;
}
interface Level {
  /** From the pointed beak past the fattest part to the broad rounded end. */
  rings: Ring[];
  /** Draws one shell in so many, larger ones. */
  every: number;
  /**
   * Which place on the next level each ring turns into: the row (0 the beak, then the rings), and how far
   * from it to the row after. Rows that meet close up, so the switch itself changes nothing.
   */
  into: { row: number; toNext: number }[];
}
const CLOSE: Ring[] = [
  { at: 0.22, height: 0.15, thickness: 0.15 },
  { at: 0.58, height: 0.26, thickness: 0.2 },
  { at: 0.88, height: 0.21, thickness: 0.12 },
];
const MIDDLE: Ring[] = [
  { at: 0.45, height: 0.24, thickness: 0.2 },
  { at: 0.86, height: 0.22, thickness: 0.13 },
];
const FAR: Ring[] = [{ at: 0.7, height: 0.27, thickness: 0.19 }];
const LEVELS: Level[] = [
  {
    rings: CLOSE,
    every: 1,
    into: [
      { row: 0, toNext: 0.5 },
      { row: 1, toNext: 0 },
      { row: 2, toNext: 0 },
    ],
  },
  // Fewer shells before simpler ones: these still look round where flat ones would look like splinters.
  {
    rings: MIDDLE,
    every: 1,
    into: [
      { row: 1, toNext: 0 },
      { row: 2, toNext: 0 },
    ],
  },
  {
    rings: MIDDLE,
    every: 2,
    into: [
      { row: 0, toNext: 0.64 },
      { row: 1, toNext: 0 },
    ],
  },
  { rings: FAR, every: 2, into: [] },
];

/** Linear colours: blue-black shells, some brown young ones, a worn beak and a pale growing edge. */
const SHELL = [
  [0.036, 0.045, 0.08],
  [0.026, 0.032, 0.055],
  [0.05, 0.052, 0.075],
  [0.085, 0.06, 0.033],
] as const;
const BEAK = [0.2, 0.18, 0.18] as const;
const EDGE = [0.2, 0.17, 0.11] as const;

/**
 * One mussel, beak at the origin and growing up +y: two valves that meet in a sharp seam. Each valve is a beak,
 * three vertices per ring (hinge, ridge, belly) and an end.
 */
function shell(rings: readonly Ring[]) {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    const beak = position.length / 3;
    position.push(0, 0, 0);
    uv.push(0, 0.5);
    for (const { at, height, thickness } of rings) {
      // The hinge side is straighter than the belly.
      position.push(-height * 0.8, at, 0);
      position.push(0, at, side * thickness);
      position.push(height * 1.1, at, 0);
      uv.push(at, 0, at, 0.5, at, 1);
    }
    const end = position.length / 3;
    position.push(0.03, 1, 0);
    uv.push(1, 0.5);
    const face = (a: number, b: number, c: number) =>
      side > 0 ? index.push(a, b, c) : index.push(a, c, b);
    for (const i of [0, 1]) {
      face(beak, beak + 2 + i, beak + 1 + i);
      for (let row = beak + 1; row + 3 < end; row += 3) {
        face(row + i, row + i + 1, row + i + 4);
        face(row + i, row + i + 4, row + i + 3);
      }
      face(end - 3 + i, end - 2 + i, end);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(position), 3),
  );
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Position, normal, uv and colour, in that order. */
const VERTEX = 3 + 3 + 2 + 3;

/** The mussels of a clump, one list of vertices each. The same places, sizes and colours at every level. */
function shells(seed: number, { rings, every }: Level): number[][] {
  const random = seededRandom(seed);
  const between = (low: number, high: number) => low + (high - low) * random();
  const one = shell(rings);
  const { position, normal, uv } = one.attributes;
  const up = new Vector3();
  const flat = new Vector3();
  const across = new Vector3();
  const v = new Vector3();
  const turn = new Matrix4();
  return Array.from({ length: SHELLS }, (_, i) => {
    // A sunflower layout spreads them evenly; the jitter hides it.
    const share = Math.sqrt((i + 0.5) / SHELLS);
    const angle = i * 2.39996 + between(-0.35, 0.35);
    const out = share * RADIUS * between(0.85, 1.1);
    const length = between(...LENGTH) * (1.1 - 0.25 * share);
    const lean = between(0.2, 0.8) + share * between(0.2, 0.75);
    const heading = angle + between(-0.9, 0.9);
    up.set(
      Math.cos(heading) * Math.sin(lean),
      Math.cos(lean),
      Math.sin(heading) * Math.sin(lean),
    );
    const roll = between(0, Math.PI * 2);
    flat.set(Math.cos(roll), 0, Math.sin(roll)).cross(up).normalize();
    across.crossVectors(up, flat);
    turn.makeBasis(across, up, flat);
    const x = Math.cos(angle) * out;
    const z = Math.sin(angle) * out;
    // The middle of the clump sits on older shells. The rim is lower, in the sand or round the curve of a pile.
    const y = 0.012 - 0.032 * share * share - length * between(0.08, 0.22);
    const tint = SHELL[Math.floor(random() ** 1.3 * SHELL.length)]!;
    const light = between(0.75, 1.25);
    // Those a level leaves out shrink into the middle of their place.
    const size = length * (every === 1 ? 1 : i % every ? 0 : 1.3);
    const vertices: number[] = [];
    for (let k = 0; k < position!.count; k++) {
      v.fromBufferAttribute(position!, k).multiplyScalar(size);
      v.applyMatrix4(turn);
      const height = v.y + y;
      vertices.push(v.x + x, height, v.z + z);
      v.fromBufferAttribute(normal!, k).applyMatrix4(turn);
      const along = uv!.getX(k);
      vertices.push(...v.toArray(), along, uv!.getY(k));
      const seam = Math.abs(uv!.getY(k) - 0.5) * 2;
      // Little light gets down between the shells.
      const shade =
        light * (0.3 + 0.7 * Math.min(1, Math.max(0, height / 0.03)));
      const beak = Math.max(0, 1 - along / 0.25) * 0.5;
      const edge = Math.max(seam * 0.35, along > 0.95 ? 1 : 0) * along;
      for (const c of [0, 1, 2])
        vertices.push(
          shade *
            (tint[c]! * (1 - beak) * (1 - edge) +
              BEAK[c]! * beak * (1 - edge) +
              EDGE[c]! * edge),
        );
    }
    return vertices;
  });
}

/** For each vertex of a level's mussel, the two on the next level's it ends up between, and how far along. */
function targets({ rings, into }: Level, next: Level) {
  const valve = (rows: number) => rows * 3 + 2;
  /** The vertex in a row and column of a valve; the beak and the end have one for every column. */
  const vertex = (row: number, column: number) =>
    row === 0
      ? 0
      : row > next.rings.length
        ? valve(next.rings.length) - 1
        : row * 3 - 2 + column;
  return [0, 1].flatMap((side) => {
    const first = side * valve(next.rings.length);
    const on = (row: number, column: number, toNext: number) => ({
      from: first + vertex(row, column),
      to: first + vertex(row + (toNext ? 1 : 0), column),
      share: toNext,
    });
    return [
      on(0, 0, 0),
      ...rings.flatMap((_, ring) =>
        [0, 1, 2].map((column) =>
          on(into[ring]!.row, column, into[ring]!.toNext),
        ),
      ),
      on(next.rings.length + 1, 0, 0),
    ];
  });
}

/**
 * A clump of blue mussels, packed the way they grow: beaks down in the sand and the broad ends up, those at the
 * rim leaning outward. Clumps placed as densely as the 3D team's join into one bed. Level 0 is the closest. The
 * `next*` attributes hold what each vertex turns into before the next level takes over.
 */
export function musselClump(seed: number, level: number): BufferGeometry {
  const detail = LEVELS[level]!;
  const next = LEVELS[level + 1];
  const near = shells(seed, detail);
  const far = next && shells(seed, next);
  const places = next && targets(detail, next);
  const now: number[] = [];
  const then: number[] = [];
  const index: number[] = [];
  const one = shell(detail.rings);
  near.forEach((vertices, i) => {
    if (i % detail.every) return;
    const first = now.length / VERTEX;
    for (const corner of one.index!.array) index.push(first + corner);
    now.push(...vertices);
    if (!far || !places) then.push(...vertices);
    else
      for (const { from, to, share } of places)
        for (let k = 0; k < VERTEX; k++)
          then.push(
            far[i]![from * VERTEX + k]! * (1 - share) +
              far[i]![to * VERTEX + k]! * share,
          );
  });
  const geometry = new BufferGeometry();
  const pick = (from: number[], start: number, size: number) =>
    new BufferAttribute(
      Float32Array.from(
        { length: (from.length / VERTEX) * size },
        (_, i) => from[Math.floor(i / size) * VERTEX + start + (i % size)] ?? 0,
      ),
      size,
    );
  geometry.setAttribute('position', pick(now, 0, 3));
  geometry.setAttribute('normal', pick(now, 3, 3));
  geometry.setAttribute('uv', pick(now, 6, 2));
  geometry.setAttribute('color', pick(now, 8, 3));
  geometry.setAttribute('nextPosition', pick(then, 0, 3));
  geometry.setAttribute('nextNormal', pick(then, 3, 3));
  // uv, and where the next level starts: 0 for the last.
  const uv = pick(then, 6, 3);
  for (let i = 0; i < uv.count; i++) uv.setZ(i, MUSSEL_SWITCHES[level] ?? 0);
  geometry.setAttribute('nextUv', uv);
  geometry.setAttribute('nextColour', pick(then, 8, 3));
  geometry.setIndex(index);
  // For scripts/scene-triangles.ts.
  geometry.userData.turnsFrom = (MUSSEL_SWITCHES[level] ?? Infinity) * TURNS;
  return geometry;
}

/** Turns each clump into its next level over the last third of the way there. */
function morph(material: Material) {
  const water = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    water.call(material, shader, renderer);
    for (const [chunk, code] of [
      [
        'void main() {',
        `attribute vec3 nextPosition, nextNormal, nextUv, nextColour;
        void main() {
          float turned = nextUv.z > 0.0 ? smoothstep(nextUv.z * ${TURNS}, nextUv.z, distance(cameraPosition, instanceMatrix[3].xyz)) : 0.0;`,
      ],
      [
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vMapUv = vNormalMapUv = mix(uv, nextUv.xy, turned);`,
      ],
      [
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = mix(color.rgb, nextColour, turned);`,
      ],
      [
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        objectNormal = mix(objectNormal, nextNormal, turned);`,
      ],
      [
        '#include <begin_vertex>',
        `#include <begin_vertex>
        transformed = mix(transformed, nextPosition, turned);`,
      ],
    ] as const) {
      if (!shader.vertexShader.includes(chunk))
        console.warn(`[scene] Mussels: ${chunk} was not found`);
      shader.vertexShader = shader.vertexShader.replace(chunk, code);
    }
  };
  const waterKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${waterKey.call(material)}|morph`;
}

/** Where the bed is: its centre in glTF xz and its radius, metres. */
export interface Bed {
  centre: readonly [x: number, z: number];
  radius: number;
}

/** Clumps higher than this (m) grow on the piles of the pier, not on the sea floor. */
const ON_PILES = 0.3;
/** The share of the clumps left in the middle of the bed and outside it, and between which radii it falls. */
const DENSITY = { middle: 1, outside: 0.25, from: 0.55, to: 0.95 };

/** Whether a clump of the 3D team is drawn: the bed thins out towards its rim, with only a few beyond it. */
export function keepsClump(placement: Matrix4, { centre, radius }: Bed) {
  const [x, y, z] = placement.elements.slice(12) as [number, number, number];
  if (y > ON_PILES) return true;
  const out = Math.hypot(x - centre[0], z - centre[1]) / radius;
  const share = MathUtils.lerp(
    DENSITY.middle,
    DENSITY.outside,
    MathUtils.smoothstep(out, DENSITY.from, DENSITY.to),
  );
  // A fixed number from the place, so the same ones stay on every visit.
  const pick = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return pick - Math.floor(pick) < share;
}

/**
 * The shadow of the whole bed on the sand: a map over a square around the origin. Every clump darkens a soft
 * spot (`reach`, m), a little away from the sun, and together they are one shadow.
 */
const SHADE = {
  cells: 256,
  metres: 24,
  reach: 0.17,
  offset: [0.05, -0.025] as const,
};
function bedShade(clumps: readonly Vector3[]) {
  const { cells, metres, reach, offset } = SHADE;
  const light = new Float32Array(cells * cells).fill(1);
  const wide = Math.ceil((reach * 3 * cells) / metres);
  for (const { x, z } of clumps) {
    const u = ((x + offset[0]) / metres + 0.5) * cells - 0.5;
    const v = ((z + offset[1]) / metres + 0.5) * cells - 0.5;
    for (let j = Math.round(v) - wide; j <= Math.round(v) + wide; j++)
      for (let i = Math.round(u) - wide; i <= Math.round(u) + wide; i++) {
        if (i < 0 || j < 0 || i >= cells || j >= cells) continue;
        const away = (Math.hypot(i - u, j - v) * metres) / cells / reach;
        light[j * cells + i]! *= 1 - 0.75 * Math.exp(-away * away);
      }
  }
  return shadeMap(
    Uint8Array.from(light, (value) => (1 - value) * 255),
    cells,
  );
}
const SHADE_GLSL = /* glsl */ `
  diffuseColor.rgb *= 1.0 - 0.7 * texture(uMusselShade, vWPos.xz / ${SHADE.metres.toFixed(1)} + 0.5).r;`;

/**
 * The mussel bed: the shared mussels, with a clump of separate shells at the 3D team's placements in place of
 * the package's mesh, fewer towards the rim, and one soft shadow under them all instead of one per shell.
 * Made afresh for every visit, because it keeps the clumps it is given.
 */
export function musselBed(bed: Bed): SceneModule {
  const shared = mussels();
  const clumps: Vector3[] = [];
  const uMusselShade = { value: shadeMap(new Uint8Array(1), 1) };
  return {
    ...shared,
    shader: {
      uniforms: { uMusselShade },
      ground: {
        declarations: 'uniform sampler2D uMusselShade;',
        albedo: SHADE_GLSL,
      },
    },
    vegetation: shared.vegetation!.map((recipe) => ({
      ...recipe,
      castShadow: false,
      keep: (placement) => keepsClump(placement, bed),
      geometry: ({ name }, level) =>
        musselClump(Number(/\d+$/.exec(name)?.[0] ?? 1), level),
      material: (...source) => {
        const material = recipe.material!(...source);
        if (material) morph(material);
        return material;
      },
      instanced: (_mesh, { matrices }) => {
        for (const matrix of matrices) {
          const place = new Vector3().setFromMatrixPosition(matrix);
          if (place.y <= ON_PILES) clumps.push(place);
        }
      },
    })),
    setup(context) {
      const instance = shared.setup!(context);
      return {
        ...instance,
        ready() {
          uMusselShade.value.dispose();
          uMusselShade.value = bedShade(clumps);
        },
        dispose() {
          instance.dispose();
          uMusselShade.value.dispose();
        },
      };
    },
  };
}
