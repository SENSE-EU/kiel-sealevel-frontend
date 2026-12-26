import { Vector3 } from 'three';
import type { VegetationRecipe } from '@/engine/underwater/definition';
import {
  patchGeometry,
  spine,
  tube,
  type Patch,
} from '@/engine/underwater/modules/patches';
import { seaweed } from '@/engine/underwater/modules/seaweed';
import { seededRandom } from '@/engine/underwater/random';

/** Where each simpler kelp starts, metres from the camera. */
export const KELP_SWITCHES = [2.6, 6];

/** Half the blade's width (m). */
const WIDTH = 0.078;

/** From the stalk up, over and down, the size of the 3D team's plant. */
const BLADE = spine(
  [
    new Vector3(0.035, 0.14, 0),
    new Vector3(0.1, 0.72, 0.03),
    new Vector3(0.46, 1.12, -0.05),
    new Vector3(0.95, 0.52, 0.02),
  ],
  new Vector3(0, 0, 1),
  0.7,
);
const STALK = spine(
  [
    new Vector3(0, -0.012, 0),
    new Vector3(-0.012, 0.05, 0),
    new Vector3(0.02, 0.09, 0),
    new Vector3(0.036, 0.155, 0),
  ],
  new Vector3(0, 0, 1),
);

const mix = (a: number, b: number, share: number) => a + (b - a) * share;
const step = (x: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** How much of a ripple (radians over the blade) this many rows can still show. */
const calm = (rows: number, ripple: number) =>
  step((rows * Math.PI * 2) / ripple, 3, 5.5);

const blade: Patch = {
  grid: [
    [40, 4],
    [20, 4],
    [10, 2],
  ],
  at(along, across, out, rows) {
    const t = Math.min(1, Math.max(0, along));
    // Wide soon after the stalk, a long even stretch, and a worn, rounded tip.
    const wide =
      WIDTH *
      mix(0.07, 1, step(t, 0, 0.2) ** 0.8) *
      Math.sqrt(Math.max(0, 1 - ((t - 0.72) / 0.28) ** 2 * Number(t > 0.72)));
    const { side, face } = BLADE.frame(t);
    const edge = Math.abs(across);
    const other = across < 0 ? 2.1 : 0;
    // The edge is longer than the middle, so it lies in ruffles.
    const ruffle =
      edge ** 2.6 *
      0.2 *
      wide *
      calm(rows, 27) *
      Math.sin(t * 27 + 1.2 * Math.sin(t * 7) + other);
    const cup = 0.12 * wide * across * across;
    return BLADE.point(along, out)
      .addScaledVector(side, across * wide * (1 - 0.06 * edge))
      .addScaledVector(
        face,
        ruffle - cup + 0.006 * Math.sin(t * 7) * step(t, 0.1, 0.4),
      );
  },
  colour(along, across) {
    const edge = Math.abs(across) ** 2;
    const old = step(along, 0.72, 1);
    const young = 1 - step(along, 0, 0.16);
    const patchy =
      0.9 +
      0.14 * Math.sin(along * 23 + across * 2) * Math.sin(along * 7.3 + 1);
    return [
      patchy * mix(mix(0.235, 0.36, edge), 0.12, young * 0.8) * (1 + 0.1 * old),
      patchy *
        mix(mix(0.122, 0.205, edge), 0.055, young * 0.8) *
        (1 + 0.28 * old),
      patchy *
        mix(mix(0.018, 0.034, edge), 0.014, young * 0.8) *
        (1 + 0.6 * old),
    ];
  },
};

/** The stalk, and the root-like fingers that hold on to the stone. */
function holdfast(): Patch[] {
  const random = seededRandom(5);
  const stalk: Patch = {
    grid: [
      [7, 6],
      [3, 3],
      [1, 2],
    ],
    at: tube(STALK, (t) => mix(0.0085, 0.0058, t)),
    colour: (along) => [mix(0.09, 0.14, along), mix(0.045, 0.07, along), 0.014],
  };
  const fingers = Array.from({ length: 8 }, (_, i): Patch => {
    const angle = (i / 8) * Math.PI * 2 + random() * 0.4;
    const reach = 0.024 + random() * 0.026;
    const out = (r: number, y: number, turn = 0) =>
      new Vector3(Math.cos(angle + turn) * r, y, Math.sin(angle + turn) * r);
    const bend = (random() - 0.5) * 0.7;
    const line = spine(
      [
        out(0.003, 0.014 + random() * 0.012),
        out(reach * 0.45, 0.02 + random() * 0.006),
        out(reach * 0.85, 0.006, bend * 0.5),
        out(reach, -0.02, bend),
      ],
      new Vector3(0, 1, 0),
    );
    return {
      grid: [[3, 3], [1, 3], null],
      at: tube(line, (t) => mix(0.005, 0.0028, t)),
      colour: (along) => [mix(0.1, 0.17, along), mix(0.05, 0.1, along), 0.022],
    };
  });
  return [stalk, ...fingers];
}

// The band down the middle of a sugar kelp is dimpled, in rows on both sides of the middle.
const DIMPLES_GLSL = /* glsl */ `{
  float u = (vLeaf.y - 0.5) * 2.0, near = 1.0 - smoothstep(0.9, 2.6, length(vViewPosition));
  float band = exp(-pow((abs(u) - 0.24) / 0.15, 2.0)) * smoothstep(0.04, 0.2, vLeaf.x) * (1.0 - smoothstep(0.75, 0.95, vLeaf.x));
  float turn = vLeaf.x * 236.0 + (u > 0.0 ? 1.7 : 0.0) + 1.2 * sin(vLeaf.x * 31.0);
  float across = (abs(u) - 0.24) / 0.15;
  vec2 slope = vec2(-sin(turn) * 236.0, -cos(turn) * 2.0 * across / 0.15 * 2.0 * sign(u)) * band * 0.0012 * near;
  normal = leafRelief(normal, slope);
  diffuseColor.rgb *= 1.0 + 0.09 * cos(turn) * band * near;
}`;

// A slow wave travels up the blade and out to its tip.
const WAVE_GLSL = /* glsl */ `
  float out01 = min(1.3, max(0.0, position.x + position.y) * 0.8), far01 = out01 * out01 * uMove;
  float start = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 1.3;
  transformed.z += 0.045 * far01 * sin(uTime * 0.75 + start - out01 * 3.4);
  transformed.y += 0.022 * far01 * sin(uTime * 0.6 + start * 1.3 - out01 * 2.8);`;

/** Sugar kelp: one long glossy blade with ruffled edges on a short stalk. */
export const kelp: VegetationRecipe = {
  match: /^VEG_SugarKelp/,
  geometry(_prototype, level) {
    const geometry = patchGeometry(
      [blade, ...holdfast()],
      level,
      KELP_SWITCHES,
    );
    // Only the blade is dimpled, not the stalk.
    const [rows, columns] = blade.grid[level]!;
    const uv = geometry.getAttribute('uv');
    for (let i = (rows + 1) * (columns + 1); i < uv.count; i++) uv.setX(i, 0);
    return geometry;
  },
  material: (_prototype, sway, waterize) =>
    seaweed(waterize, {
      sway: sway * 0.6,
      roughness: 0.36,
      through: 0.9,
      detail: { name: 'dimples', code: DIMPLES_GLSL },
      bend: { name: 'wave', code: WAVE_GLSL },
    }),
};
