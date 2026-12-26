import { MathUtils, Vector3 } from 'three';
import type { VegetationRecipe } from '@/engine/underwater/definition';
import {
  patchGeometry,
  spine,
  tube,
  type Patch,
  type Rgb,
  type Spine,
} from '@/engine/underwater/modules/patches';
import { seaweed } from '@/engine/underwater/modules/seaweed';
import { seededRandom } from '@/engine/underwater/random';

/**
 * The four kinds of bush in the munitions scene, at the 3D team's placements and in their sizes: branching red
 * algae in the turf and on the mine, leafy red algae and bladderwrack on the stones.
 */

/** Where each simpler copy starts, metres from the camera. */
export const TWIG_SWITCHES = [0.8, 1.9];
export const RED_BUSH_SWITCHES = [1.5, 4];
export const LEAF_SWITCHES = [1.4, 3.6];
export const WRACK_SWITCHES = [2.2, 5];

const step = MathUtils.smoothstep;
const blend = (a: Rgb, b: Rgb, share: number): Rgb => [
  MathUtils.lerp(a[0], b[0], share),
  MathUtils.lerp(a[1], b[1], share),
  MathUtils.lerp(a[2], b[2], share),
];
/** The number at the end of a prototype's name. */
const variantOf = (name: string) => Number(/_[A-Z]?(\d+)/.exec(name)?.[1] ?? 1);

interface TwigStyle {
  stems: number;
  /** Length of a stem (m), and how much it rises: 0 creeps, 1 stands up. */
  length: number;
  rise: number;
  radius: number;
  branches: [first: number, second: number];
  root: Rgb;
  tip: Rgb;
  grid: [stem: Patch['grid'], first: Patch['grid'], second: Patch['grid']];
}

const CREEPING: TwigStyle = {
  stems: 4,
  length: 0.046,
  rise: 0.62,
  radius: 0.0023,
  branches: [2, 1],
  root: [0.05, 0.0095, 0.0085],
  tip: [0.13, 0.026, 0.019],
  grid: [
    [
      [5, 3],
      [3, 3],
      [2, 2],
    ],
    [
      [3, 3],
      [2, 2],
      [1, 2],
    ],
    [[2, 3], [1, 2], null],
  ],
};
const STANDING: TwigStyle = {
  stems: 4,
  length: 0.098,
  rise: 0.85,
  radius: 0.0034,
  branches: [3, 1],
  root: [0.062, 0.011, 0.011],
  tip: [0.2, 0.034, 0.03],
  // Each level's corners are among the ones before, or a twig loses width when it changes over.
  grid: [
    [
      [8, 3],
      [4, 3],
      [2, 3],
    ],
    [
      [4, 3],
      [2, 3],
      [1, 3],
    ],
    [[2, 3], [1, 3], null],
  ],
};

/** Fine twigs that fork and fork again, each one bent and running out to a point. */
function twigs(seed: number, style: TwigStyle): Patch[] {
  const random = seededRandom(seed);
  const patches: Patch[] = [];
  const grow = (
    from: Vector3,
    direction: Vector3,
    length: number,
    radius: number,
    age: number,
    order: 0 | 1 | 2,
  ) => {
    const wander = (amount: number) =>
      new Vector3(
        random() - 0.5,
        random() - 0.5,
        random() - 0.5,
      ).multiplyScalar(amount * length);
    // A twig sets out its own way and then turns up to the light.
    const line = spine(
      [
        from,
        // Stems leave the ground together, and spread further up.
        order === 0
          ? from.clone().add(new Vector3(0, length * 0.4, 0))
          : from.clone().addScaledVector(direction, length * 0.35),
        from
          .clone()
          .addScaledVector(direction, length * 0.7)
          .add(wander(0.4)),
        from
          .clone()
          .addScaledVector(direction, length)
          .add(wander(0.45))
          .add(new Vector3(0, length * 0.2 * style.rise, 0)),
      ],
      Math.abs(direction.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0),
    );
    const reach = order === 0 ? 0.75 : 0.45;
    patches.push({
      grid: style.grid[order],
      // A little thinner all the way, then to a point.
      at: tube(line, (along) => {
        const t = MathUtils.clamp(along, 0, 1);
        return radius * (1 - 0.5 * t - 0.5 * t ** 4);
      }),
      colour: (along) =>
        blend(style.root, style.tip, Math.min(1, age + along * reach)),
    });
    if (order === 2) return;
    const count = style.branches[order];
    for (let i = 0; i < count; i++) {
      const t = 0.22 + (0.68 * (i + 0.6 * random())) / count;
      const { along, side, face } = line.frame(t);
      const way = (i % 2 ? 1 : -1) * (0.55 + 0.3 * random());
      grow(
        line.point(t, new Vector3()),
        along
          .clone()
          .addScaledVector(side, way)
          .addScaledVector(face, (random() - 0.5) * 1.1)
          .normalize(),
        length * (0.62 - 0.32 * t) * (0.8 + 0.4 * random()),
        radius * (1 - 0.7 * t) * 0.85,
        Math.min(0.9, age + t * reach),
        (order + 1) as 1 | 2,
      );
    }
  };
  for (let i = 0; i < style.stems; i++) {
    const angle = ((i + random() * 0.7) / style.stems) * Math.PI * 2;
    const rise = style.rise * (0.7 + 0.6 * random());
    const root = new Vector3(
      Math.cos(angle) * style.radius * 0.4,
      -style.radius * 2,
      Math.sin(angle) * style.radius * 0.4,
    );
    const direction = new Vector3(
      Math.cos(angle) * (1.15 - rise),
      rise,
      Math.sin(angle) * (1.15 - rise),
    ).normalize();
    grow(
      root,
      direction,
      style.length * (0.75 + 0.45 * random()),
      style.radius,
      0,
      0,
    );
  }
  return patches;
}

/** Thin red leaves on short stalks, with a midrib and a ruffled edge. */
function leaves(seed: number, count: number, height: number): Patch[] {
  const random = seededRandom(seed);
  return Array.from({ length: count }, (_, i): Patch => {
    const angle = i * 2.4 + random() * 0.8;
    // The first ones stand up, the later ones are smaller and lie lower.
    const share = i / count;
    const length = height * (1.02 - 0.5 * share) * (0.9 + 0.2 * random());
    const lean = 0.18 + 0.75 * share + 0.2 * random();
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const point = (reach: number, tilt: number) =>
      out
        .clone()
        .multiplyScalar(Math.sin(tilt) * reach * length)
        .add(new Vector3(0, Math.cos(tilt) * reach * length + 0.002, 0));
    const line = spine(
      [
        new Vector3(out.x * 0.002, -0.003, out.z * 0.002),
        point(0.35, lean * 0.6),
        point(0.7, lean),
        point(1.02, lean + 0.35 * random()),
      ],
      new Vector3(-out.z, 0, out.x),
      (random() - 0.5) * 1.3,
    );
    const widest = length * (0.115 + 0.035 * random());
    const phase = random() * 6;
    return {
      grid: [
        [12, 6],
        [6, 4],
        [3, 2],
      ],
      at(along, across, place) {
        const t = MathUtils.clamp(along, 0, 1);
        const blade = MathUtils.clamp((t - 0.1) / 0.9, 0, 1);
        const wide =
          0.0009 + widest * Math.sin(Math.PI * blade ** 0.78) ** 0.85 * 1.05;
        const { side, face } = line.frame(t);
        const edge = Math.abs(across);
        const ruffle =
          edge ** 2 *
          wide *
          0.16 *
          Math.sin(t * 15 + phase + (across < 0 ? 1.9 : 0));
        return line
          .point(along, place)
          .addScaledVector(side, across * wide * (t > 0.995 ? 0 : 1))
          .addScaledVector(face, ruffle + 0.22 * wide * across * across);
      },
      colour(along, across) {
        const edge = Math.abs(across);
        const rib = 1 - 0.45 * Math.exp(-((edge / 0.12) ** 2));
        const light = blend(
          [0.062, 0.007, 0.011],
          [0.175, 0.021, 0.028],
          step(along, 0.02, 0.75) * 0.75 + 0.25 * edge,
        );
        return [light[0] * rib, light[1] * rib, light[2] * rib];
      },
    };
  });
}

const WRACK_ROOT: Rgb = [0.05, 0.034, 0.011];
const WRACK_BLADE: Rgb = [0.105, 0.074, 0.019];
const WRACK_TIP: Rgb = [0.215, 0.158, 0.038];
/** The colour runs on from one piece to the next: it only depends on how far from the root (0-1) it is. */
const wrackColour = (from: number, across: number): Rgb => {
  const blade = blend(WRACK_ROOT, WRACK_BLADE, step(from, 0, 0.5));
  const lit = blend(blade, WRACK_TIP, step(from, 0.5, 1) ** 1.4);
  return blend(
    lit,
    WRACK_ROOT,
    0.35 * Math.exp(-((across / 0.2) ** 2)) * (1 - from),
  );
};

/** Flat fronds that fork in two again and again, with pairs of air bladders and swollen tips. */
function wrack(seed: number, stems: number, height: number): Patch[] {
  const random = seededRandom(seed);
  const patches: Patch[] = [];
  const FORKS = 4;
  const total = FORKS + 1.25;
  const bladder = (
    line: Spine,
    t: number,
    way: number,
    width: number,
    from: number,
  ) => {
    const { along, side, face } = line.frame(t);
    const centre = line
      .point(t, new Vector3())
      .addScaledVector(side, way * width * 0.52);
    const long = width * 0.62;
    const wide = width * 0.46;
    patches.push({
      grid: [[4, 6], [2, 4], null],
      at(up, across, out) {
        const lift = Math.PI * MathUtils.clamp(up, 0, 1);
        const angle = across * Math.PI;
        return out
          .copy(centre)
          .addScaledVector(along, -Math.cos(lift) * long)
          .addScaledVector(side, Math.sin(lift) * Math.sin(angle) * wide)
          .addScaledVector(face, Math.sin(lift) * Math.cos(angle) * wide);
      },
      colour: (up) =>
        blend(
          wrackColour(from, 1),
          [0.2, 0.155, 0.04],
          0.6 * Math.sin(Math.PI * up),
        ),
    });
  };
  const grow = (
    start: Vector3,
    along: Vector3,
    side: Vector3,
    width: number,
    order: number,
    turn: number,
  ) => {
    const last = order === FORKS;
    const length =
      (height / total) * (last ? 0.8 : 1.12) * (0.8 + 0.4 * random());
    const face = new Vector3().crossVectors(side, along);
    const end = along
      .clone()
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(side, Math.sin(turn))
      .addScaledVector(face, (random() - 0.5) * 0.7)
      // The bladders hold it up, its own weight pulls the outer parts down again.
      .add(new Vector3(0, 0.22 - 0.09 * order, 0))
      .normalize();
    const tip = start
      .clone()
      .addScaledVector(along, length * 0.45)
      .addScaledVector(end, length * 0.55);
    const line = spine(
      [
        start,
        start.clone().addScaledVector(along, length * 0.35),
        tip.clone().addScaledVector(end, -length * 0.35),
        tip,
      ],
      side,
      (random() - 0.5) * 0.9,
    );
    const full = order === 0 ? width : width * 0.86;
    // A branch leaves the fork half as wide as the frond, so the two halves meet its edges.
    const first = order === 0 ? width * 0.32 : width * 0.5;
    const phase = random() * 6;
    const widthAt = (t: number) => {
      const w = MathUtils.lerp(
        first,
        full,
        step(t, 0, order === 0 ? 0.9 : 0.6),
      );
      return last ? w * (1 - 0.45 * step(t, 0.55, 1)) : w;
    };
    patches.push({
      grid: [
        [4, 4],
        [2, 2],
        [1, 2],
      ],
      at(t, across, out) {
        const at = MathUtils.clamp(t, 0, 1);
        const frame = line.frame(at);
        const w = widthAt(at);
        const free = Math.sin(Math.PI * at);
        return line
          .point(t, out)
          .addScaledVector(frame.side, across * w)
          .addScaledVector(
            frame.face,
            free *
              w *
              (0.3 * Math.abs(across) ** 2 * Math.sin(at * 7 + phase + across) -
                0.12 * (1 - across * across)),
          );
      },
      colour: (t, across) => wrackColour((order + t) / total, across),
    });
    if (order >= 1 && order <= 3 && random() < 0.5) {
      const t = 0.42 + random() * 0.2;
      for (const way of [-1, 1])
        bladder(line, t, way, widthAt(t), (order + t) / total);
    }
    const { along: onward, side: across } = line.frame(1);
    if (last) {
      // The swollen, warty, yellowish end of a fertile frond.
      const long = length * (0.5 + 0.35 * random());
      const wide = widthAt(1);
      const flat = new Vector3().crossVectors(across, onward);
      patches.push({
        grid: [
          [5, 6],
          [2, 4],
          [2, 2],
        ],
        at(t, round, out) {
          const at = MathUtils.clamp(t, 0, 1);
          const swell =
            wide *
            (1 + 0.55 * Math.sin(Math.PI * Math.min(1, at * 1.1))) *
            Math.sqrt(Math.max(0, 1 - Math.max(0, (at - 0.35) / 0.65) ** 2.4));
          const thick = swell * 0.5 * step(at, 0, 0.35);
          const angle = round * Math.PI;
          return out
            .copy(tip)
            .addScaledVector(onward, t * long)
            .addScaledVector(across, Math.sin(angle) * swell)
            .addScaledVector(flat, Math.cos(angle) * thick);
        },
        colour: (t, round) =>
          wrackColour(
            Math.min(1, (order + 1 + t * 0.25) / total),
            Math.sin(round * Math.PI),
          ),
      });
      return;
    }
    const spread = 0.42 + 0.22 * random();
    for (const way of [-1, 1])
      grow(
        tip.clone().addScaledVector(across, (way * full) / 2),
        onward,
        across,
        full,
        order + 1,
        way * spread * (0.75 + 0.5 * random()),
      );
  };
  for (let i = 0; i < stems; i++) {
    const angle = ((i + 0.5 * random()) / stems) * Math.PI * 2;
    const lean = 0.35 + 0.35 * random();
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const along = out
      .clone()
      .multiplyScalar(Math.sin(lean))
      .add(new Vector3(0, Math.cos(lean), 0));
    const side = new Vector3(-out.z, 0, out.x)
      .applyAxisAngle(along, (random() - 0.5) * 1.4)
      .normalize();
    grow(
      out.multiplyScalar(0.004).setY(-0.006),
      along,
      side,
      height * 0.043,
      0,
      (random() - 0.5) * 0.3,
    );
  }
  return patches;
}

/** The rib down the middle of a leaf stands proud, and `veins` side veins run out from it. */
const ribs = (name: string, width: string, height: string, veins: number) => ({
  name,
  code: /* glsl */ `{
    float u = (vLeaf.y - 0.5) * 2.0, near = 1.0 - smoothstep(0.6, 2.2, length(vViewPosition));
    float ends = smoothstep(0.0, 0.25, vLeaf.x) * (1.0 - smoothstep(0.7, 1.0, vLeaf.x));
    float rib = exp(-pow(u / ${width}, 2.0)) * ends * near;
    vec2 slope = vec2(0.0, -4.0 * u / (${width} * ${width}) * rib) * ${height};
    float vein = vLeaf.x * ${veins.toFixed(1)} - abs(u) * 5.0;
    slope.x += cos(vein) * ${veins.toFixed(1)} * 0.18 * ${height} * near * ends * (1.0 - u * u);
    normal = leafRelief(normal, slope);
    diffuseColor.rgb *= 1.0 - 0.2 * near * ends * smoothstep(0.5, 1.0, sin(vein)) * ${veins ? '1.0' : '0.0'};
  }`,
});

export const bushes: VegetationRecipe[] = [
  {
    match: /^VEG_MunBush/,
    castShadow: false,
    geometry: ({ name }, level) =>
      patchGeometry(twigs(variantOf(name) * 7, CREEPING), level, TWIG_SWITCHES),
    material: (_prototype, sway, waterize) =>
      seaweed(waterize, { sway, roughness: 0.6, closed: true, through: 0.5 }),
  },
  {
    match: /^VEG_RedBush/,
    castShadow: false,
    geometry: ({ name }, level) =>
      patchGeometry(
        twigs(variantOf(name) * 11, STANDING),
        level,
        RED_BUSH_SWITCHES,
      ),
    material: (_prototype, sway, waterize) =>
      seaweed(waterize, { sway, roughness: 0.55, closed: true, through: 0.5 }),
  },
  {
    match: /^VEG_RedAlgae/,
    castShadow: false,
    geometry: ({ name }, level) => {
      const variant = variantOf(name);
      return patchGeometry(
        name.includes('_S')
          ? leaves(variant * 5, 7, 0.078)
          : leaves(variant * 13, 6, 0.058),
        level,
        LEAF_SWITCHES,
      );
    },
    material: (_prototype, sway, waterize) =>
      seaweed(waterize, {
        sway,
        roughness: 0.55,
        through: 0.9,
        detail: ribs('leaf-ribs', '0.16', '0.0006', 60),
      }),
  },
  {
    match: /^VEG_Bladderwrack/,
    geometry: ({ name }, level) => {
      const variant = variantOf(name);
      return patchGeometry(
        wrack(variant * 3, 2 + Number(variant > 1), 0.11 + 0.04 * variant),
        level,
        WRACK_SWITCHES,
      );
    },
    material: (_prototype, sway, waterize) =>
      seaweed(waterize, {
        sway,
        roughness: 0.42,
        through: 0.55,
        detail: ribs('midrib', '0.2', '0.0011', 0),
      }),
  },
];
