import {
  BufferAttribute,
  BufferGeometry,
  IcosahedronGeometry,
  MathUtils,
  Vector3,
} from 'three';
import { seededRandom } from '@/engine/underwater/random';

/**
 * The burst casing: a heavy steel tube, its front half torn into petals by the blast, with what is left of the
 * explosive filling inside. In the space of the 3D team's model: +y out of the mouth, -z up, the tube 0.41 in
 * radius and lying from y = -1 to about 1.
 */

/** What a vertex belongs to, for the shader. */
export const PART = {
  steel: 0,
  inside: 1,
  band: 2,
  barnacle: 3,
  filling: 4,
  /** Pieces of filling on the sea floor. */
  rubble: 5,
} as const;

/** How finely it is drawn: the one visitors look into, and the ones lying in the pile. */
export interface CasingDetail {
  /** Columns round the tube for a full turn, and rows from the base to where it tears. */
  around: number;
  body: number;
  /** Rows along a petal, and across the thickness of its edge. */
  petal: number;
  edge: number;
  /** Rings and columns of the filling. */
  filling: readonly [number, number];
  barnacles: { count: number; sides: number };
  rubble: number;
}
export const NEAR: CasingDetail = {
  around: 60,
  body: 12,
  petal: 12,
  edge: 4,
  filling: [14, 42],
  barnacles: { count: 74, sides: 7 },
  rubble: 11,
};
export const MIDDLE: CasingDetail = {
  around: 40,
  body: 8,
  petal: 8,
  edge: 3,
  filling: [10, 28],
  barnacles: { count: 74, sides: 4 },
  rubble: 11,
};
export const FAR: CasingDetail = {
  around: 26,
  body: 6,
  petal: 5,
  edge: 2,
  filling: [4, 14],
  barnacles: { count: 16, sides: 5 },
  rubble: 0,
};

const RADIUS = 0.41;
/** The steel is this thick where it is whole. */
const THICK = 0.08;
/** Where the tears start, and how wide the blast has pushed the tube there. */
const TEAR = 0.3;
const BULGE = 0.025;

/** Angles round the axis, in degrees: 0 is to the right looking into the mouth from above, -90 is up. */
interface Petal {
  from: number;
  to: number;
  length: number;
  /** How far it has bent outwards at the tip (radians), and how far it has twisted. */
  bend: number;
  twist: number;
  /** Where along it the tears at its two edges begin, as a share of its length. */
  tears: readonly [number, number];
}
const PETALS: readonly Petal[] = [
  {
    from: -46,
    to: 20,
    length: 0.5,
    bend: 0.7,
    twist: 0.03,
    tears: [0.16, 0.45],
  },
  {
    from: -82,
    to: -46,
    length: 0.5,
    bend: 1.15,
    twist: -0.16,
    tears: [0.36, 0.16],
  },
  // Left straight by the blast, like the one two further on.
  {
    from: -135,
    to: -82,
    length: 0.58,
    bend: 0,
    twist: 0.02,
    tears: [0.5, 0.36],
  },
  {
    from: -170,
    to: -135,
    length: 0.46,
    bend: 0.95,
    twist: 0.12,
    tears: [0.25, 0.5],
  },
  {
    from: -200,
    to: -170,
    length: 0.42,
    bend: 0.03,
    twist: -0.03,
    tears: [0.3, 0.25],
  },
  {
    from: -262,
    to: -200,
    length: 0.5,
    bend: 0.1,
    twist: 0,
    tears: [0.4, 0.3],
  },
  {
    from: -340,
    to: -262,
    length: 0.5,
    bend: 0.05,
    twist: 0,
    tears: [0.45, 0.4],
  },
];

const wave = (x: number, seed: number) =>
  0.5 * Math.sin(x * 1.7 + seed * 2.3) +
  0.3 * Math.sin(x * 4.1 + seed * 5.1) +
  0.2 * Math.sin(x * 9.3 + seed * 1.7);

/** Straight-edged raggedness, the way steel tears: a zigzag of uneven teeth, -1 to 1. */
const teeth = (x: number, seed: number) => {
  const saw = (at: number) => Math.abs(((((at % 2) + 2) % 2) - 1) * 2) - 1;
  return (
    0.6 * saw(x + seed * 0.37 + 0.35 * Math.sin(x * 2.1 + seed)) +
    0.4 * saw(x * 2.3 + seed * 0.71)
  );
};

/** Outer radius along the tube, base to tear, with the band that sealed it in the barrel. */
const PROFILE: readonly (readonly [y: number, radius: number])[] = [
  [-1, 0],
  [-1, 0.2],
  [-1, 0.34],
  [-0.99, 0.372],
  [-0.965, 0.388],
  [-0.92, 0.396],
  [-0.8, 0.408],
  [-0.792, 0.422],
  [-0.77, 0.426],
  [-0.7, 0.426],
  [-0.678, 0.422],
  [-0.67, 0.409],
  [-0.5, RADIUS],
  [-0.2, RADIUS],
  [0.05, RADIUS + 0.004],
  [TEAR, RADIUS + BULGE],
];
const BAND = [-0.795, -0.675] as const;

/** Vertices with everything the shader needs. */
class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  /** Occlusion 0-1, torn edge 0-1, part. */
  readonly casing: number[] = [];
  readonly index: number[] = [];

  add(at: Vector3, normal: Vector3, dark: number, edge: number, part: number) {
    this.position.push(at.x, at.y, at.z);
    this.normal.push(normal.x, normal.y, normal.z);
    this.casing.push(MathUtils.clamp(dark, 0, 1), edge, part);
    return this.position.length / 3 - 1;
  }

  /** Quads between rows of `columns` vertices added one row after the other, facing out along their normals. */
  grid(first: number, rows: number, columns: number, loop = false) {
    const wrap = loop ? columns : columns - 1;
    for (let row = 0; row + 1 < rows; row++)
      for (let i = 0; i < wrap; i++) {
        const a = first + row * columns + i;
        const b = first + row * columns + ((i + 1) % columns);
        this.face(a, b, a + columns);
        this.face(b, b + columns, a + columns);
      }
  }

  /** One triangle, turned to agree with its normals, unless it has no area. */
  face(a: number, b: number, c: number) {
    const at = (i: number) => new Vector3().fromArray(this.position, i * 3);
    const origin = at(a);
    const flat = at(b).sub(origin).cross(at(c).sub(origin));
    if (flat.lengthSq() < 1e-16) return;
    const out = [a, b, c].reduce(
      (sum, i) => sum.add(new Vector3().fromArray(this.normal, i * 3)),
      new Vector3(),
    );
    if (flat.dot(out) >= 0) this.index.push(a, b, c);
    else this.index.push(a, c, b);
  }
}

const radial = (angle: number) =>
  new Vector3(Math.cos(angle), 0, Math.sin(angle));

/** The body from its base to where it tears: rings whose columns line up with the petals'. */
function addBody(to: Builder, angles: readonly number[], rows: number) {
  // Few rows: keep the ends, the edges of the base and the band.
  const profile =
    rows >= PROFILE.length - 1
      ? PROFILE
      : PROFILE.filter((_, i) => [0, 2, 4, 6, 8, 9, 11, 13, 15].includes(i));
  const first = to.position.length / 3;
  profile.forEach(([y, radius], row) => {
    const [y0, r0] = profile[Math.max(0, row - 1)]!;
    const [y1, r1] = profile[Math.min(profile.length - 1, row + 1)]!;
    const tilt = Math.atan2(r1 - r0, Math.max(1e-6, y1 - y0));
    for (const angle of angles) {
      const out = radial(angle);
      // Not quite round any more, and dented on one side.
      const dent =
        0.02 *
        Math.exp(
          -((y + 0.25) ** 2) / 0.03 - (Math.cos(angle + 0.9) - 1) ** 2 / 0.06,
        );
      const share =
        MathUtils.smoothstep(y, -0.95, -0.6) *
        (1 - MathUtils.smoothstep(y, 0, TEAR));
      const r = radius + share * (0.006 * wave(angle * 2 + y * 3, 1) - dent);
      const normal = out
        .clone()
        .multiplyScalar(Math.cos(tilt))
        .add(new Vector3(0, -Math.sin(tilt), 0));
      if (row === 0) normal.set(0, -1, 0);
      const band = y > BAND[0] && y < BAND[1];
      to.add(
        out.multiplyScalar(r).setY(y),
        normal.normalize(),
        0,
        0,
        band ? PART.band : PART.steel,
      );
    }
  });
  to.grid(first, profile.length, angles.length, true);
}

/** One torn strip of the tube: outer face, rounded edges, inner face and a ragged, rounded tip. */
function addPetal(
  to: Builder,
  petal: Petal,
  seed: number,
  columns: number,
  detail: CasingDetail,
) {
  const { length, bend, twist, tears } = petal;
  const from = MathUtils.degToRad(petal.from);
  const half = MathUtils.degToRad(petal.to - petal.from) / 2;
  const middle = from + half;
  const R = RADIUS + BULGE;
  const out = radial(middle);
  const tangent = new Vector3(-Math.sin(middle), 0, Math.cos(middle));
  const forward = new Vector3(0, 1, 0);
  const start = Math.atan2(BULGE, 0.3);

  /** The middle line of the strip and its frame, `at` along it. */
  const STEPS = 40;
  const centre = out.clone().multiplyScalar(R).setY(TEAR);
  const line = [centre.clone()];
  const lean = (at: number) => start + bend * Math.max(0, at / length) ** 1.35;
  for (let i = 0; i < STEPS; i++) {
    const angle = lean(((i + 0.5) / STEPS) * length * 1.1);
    centre
      .addScaledVector(forward, (Math.cos(angle) * length * 1.1) / STEPS)
      .addScaledVector(out, (Math.sin(angle) * length * 1.1) / STEPS);
    line.push(centre.clone());
  }
  const lineAt = (at: number) => {
    const x = MathUtils.clamp(at / (length * 1.1), 0, 1) * STEPS;
    const i = Math.min(STEPS - 1, Math.floor(x));
    return line[i]!.clone().lerp(line[i + 1]!, x - i);
  };

  /** Where the strip ends: ragged, and drawn out to a point off its middle. */
  const point = 0.35 * Math.sin(seed * 2.4);
  const reach = (v: number) =>
    length *
    (1 -
      0.2 * Math.abs(v - point) ** 1.4 +
      0.15 * teeth(v * 2.4, seed) +
      0.05 * teeth(v * 7.3, seed + 3));

  /**
   * A place on the strip: `v` across (-1 to 1), `at` along, `depth` through the steel (0 outside, 1 inside) and
   * `beyond` past the torn side edge (as a share of the half thickness).
   */
  const place = (
    v: number,
    at: number,
    thick: number,
    depth: number,
    beyond: number,
  ) => {
    const share = at / length;
    const angle = lean(at);
    const along = forward
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(out, Math.sin(angle));
    const face = out
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(forward, -Math.sin(angle));
    const turn = twist * share * share;
    const side = tangent
      .clone()
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(face, Math.sin(turn));
    face
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(tangent, -Math.sin(turn));
    // The tear opens from its start; its edge wanders.
    const tear = v < 0 ? tears[0] : tears[1];
    const open = MathUtils.smoothstep(share, tear, tear + 0.75);
    const jag = MathUtils.smoothstep(share, tear, tear + 0.12);
    const gap =
      0.065 * open +
      jag * (0.045 + 0.05 * teeth(share * 5 + (v < 0 ? 4 : 0), seed));
    // Steel bent outwards flattens.
    const curve = 1 - 0.45 * MathUtils.clamp(angle / 1.5, 0, 1) * share;
    const width = half * (1 - gap * Math.abs(v) ** 1.5);
    const a = v * width * curve;
    const round = (thick / 2) * Math.min(1, jag * 1.2);
    const lateral =
      Math.sign(v) * (beyond - (Math.abs(v) > 0.999 ? 1 : 0)) * round;
    const position = lineAt(at)
      .addScaledVector(face, (R / curve) * (Math.cos(a) - 1))
      .addScaledVector(side, (R / curve) * Math.sin(a));
    const normal = face
      .clone()
      .multiplyScalar(Math.cos(a))
      .addScaledVector(side, Math.sin(a));
    const sideways = side
      .clone()
      .multiplyScalar(Math.cos(a))
      .addScaledVector(face, -Math.sin(a));
    position
      .addScaledVector(sideways, lateral)
      .addScaledVector(normal, -depth * thick);
    return { position, normal, sideways, along, jag };
  };

  // Round the strip: over the outer face, round one edge, back over the inner face, round the other.
  const loop: { v: number; round: number; inner: boolean }[] = [];
  for (let i = 0; i <= columns; i++)
    loop.push({ v: (i / columns) * 2 - 1, round: 0, inner: false });
  for (let i = 1; i < detail.edge; i++)
    loop.push({ v: 1, round: i / detail.edge, inner: false });
  for (let i = columns; i >= 0; i--)
    loop.push({ v: (i / columns) * 2 - 1, round: 0, inner: true });
  for (let i = 1; i < detail.edge; i++)
    loop.push({ v: -1, round: 1 - i / detail.edge, inner: false });

  const first = to.position.length / 3;
  const TIP = Math.max(2, detail.edge);
  const rows = detail.petal + TIP + 1;
  for (let row = 0; row < rows; row++) {
    const tip = Math.max(0, row - detail.petal) / TIP;
    const shut = tip * (Math.PI / 2);
    for (const { v, round, inner } of loop) {
      const share = Math.min(1, row / detail.petal);
      const end = reach(v);
      const steel =
        THICK *
        (1 - 0.3 * share) *
        (1 +
          0.14 *
            wave(share * 5 + v * 3, seed + 7) *
            MathUtils.smoothstep(share, 0, 0.3));
      const at = share * end + Math.sin(shut) * steel * 0.5;
      const turned = round * Math.PI;
      const depth = inner ? 1 : round > 0 ? 0.5 - 0.5 * Math.cos(turned) : 0;
      // The tip closes from both faces.
      const closed = 0.5 + (depth - 0.5) * Math.cos(shut);
      const { position, normal, sideways, along, jag } = place(
        v,
        at,
        steel,
        closed,
        Math.sin(turned),
      );
      const facing = inner ? -1 : Math.cos(turned);
      const n = normal
        .multiplyScalar(facing)
        .addScaledVector(sideways, Math.sign(v) * Math.sin(turned))
        .multiplyScalar(Math.cos(shut))
        .addScaledVector(along, Math.sin(shut))
        .normalize();
      const torn = Math.max(
        MathUtils.smoothstep(share, 0.8, 1) * 0.6 + tip * 0.4,
        MathUtils.smoothstep(Math.abs(v), 0.72, 1) * jag,
      );
      const inside = inner || round > 0.5;
      to.add(
        position,
        n,
        inside
          ? 0.9 * (1 - share) ** 1.1 + 0.1
          : round > 0
            ? 0.35 * (1 - share)
            : 0,
        torn,
        inside ? PART.inside : PART.steel,
      );
    }
  }
  to.grid(first, rows, loop.length, true);
}

const BLOCKS = 23;

/** The stump of the filling: cast explosive, broken into blocks where the blast tore the steel away. */
function addFilling(to: Builder, [rings, columns]: readonly [number, number]) {
  const random = seededRandom(8);
  const blocks = Array.from({ length: BLOCKS }, (_, i) => {
    const r = Math.sqrt((i + 0.4) / BLOCKS) * 0.33;
    const angle = i * 2.39996 + random() * 0.7;
    return {
      x: Math.cos(angle) * r,
      z: Math.sin(angle) * r,
      up: (random() - 0.45) * 0.13,
      tx: (random() - 0.5) * 1.1,
      tz: (random() - 0.5) * 1.1,
    };
  });
  const surface = (r: number, angle: number) => {
    const wide = 0.345 + 0.012 * wave(angle * 2, 5);
    // Down the side of the stump, then over its broken face.
    const face = Math.min(1, r / 0.8);
    const x = Math.cos(angle) * wide * (r > 0.8 ? 1 : face ** 0.9);
    const z = Math.sin(angle) * wide * (r > 0.8 ? 1 : face ** 0.9);
    let near = 9;
    let second = 9;
    let block = blocks[0]!;
    for (const other of blocks) {
      const away = Math.hypot(x - other.x, z - other.z);
      if (away < near) {
        second = near;
        near = away;
        block = other;
      } else second = Math.min(second, away);
    }
    const crack = 1 - MathUtils.smoothstep(second - near, 0.004, 0.028);
    const relief =
      block.up + (x - block.x) * block.tx + (z - block.z) * block.tz;
    const y =
      0.385 - 0.07 * face ** 3 + relief * (1 - 0.4 * face) - 0.05 * crack;
    return {
      at: new Vector3(
        x,
        r > 0.8 ? MathUtils.lerp(y, 0.2, (r - 0.8) / 0.2) : y,
        z,
      ),
      crack,
      flat: new Vector3(-block.tx, 1 / (1 - 0.4 * face), -block.tz).normalize(),
    };
  };
  const first = to.position.length / 3;
  for (let ring = 0; ring <= rings; ring++)
    for (let i = 0; i < columns; i++) {
      const r = ring / rings;
      const angle = (i / columns) * Math.PI * 2;
      const { at, crack, flat } = surface(r, angle);
      const e = 0.02;
      const inward = surface(Math.max(0, r - e), angle).at;
      const outward = surface(Math.min(1, r + e), angle).at;
      const normal = surface(Math.max(r, 0.02), angle + 0.08)
        .at.sub(surface(Math.max(r, 0.02), angle - 0.08).at)
        .cross(outward.sub(inward))
        .normalize();
      if (normal.y < 0 && r < 0.8) normal.negate();
      // Broken blocks have flat faces.
      if (r < 0.78) normal.lerp(flat, 0.75 * (1 - crack)).normalize();
      if (normal.dot(at.clone().setY(0)) < 0 && r >= 0.8) normal.negate();
      to.add(at, normal, 0.16 + 0.5 * r * r + 0.4 * crack, crack, PART.filling);
    }
  to.grid(first, rings + 1, columns, true);
}

/** An angular piece of broken filling, sunk a little into what it lies on. */
function addPiece(
  to: Builder,
  at: Vector3,
  size: number,
  seed: number,
  part: number,
  dark: number,
) {
  const random = seededRandom(seed);
  const cuts = Array.from({ length: 9 }, () => ({
    normal: new Vector3(
      random() - 0.5,
      random() - 0.5,
      random() - 0.5,
    ).normalize(),
    reach: 0.55 + random() * 0.3,
  }));
  const ball = new IcosahedronGeometry(1, size > 0.05 ? 2 : 1);
  const position = ball.getAttribute('position');
  const stretch = new Vector3(
    0.8 + random() * 0.5,
    0.8 + random() * 0.5,
    0.6 + random() * 0.25,
  );
  const corner = (i: number) => {
    const direction = new Vector3()
      .fromBufferAttribute(position, i)
      .normalize();
    let radius = 1;
    for (const { normal, reach } of cuts) {
      const facing = direction.dot(normal);
      if (facing > 0.05) radius = Math.min(radius, reach / facing);
    }
    return direction
      .multiplyScalar(radius * size)
      .multiply(stretch)
      .add(at);
  };
  for (let i = 0; i < position.count; i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const face = [a, b, c].map((p) => to.add(p, normal, dark, 0, part));
    to.index.push(...face);
  }
  ball.dispose();
}

/** Bay barnacles: small pale cones with a dark mouth, in patches on the upper side. */
function addBarnacles(
  to: Builder,
  { count, sides }: CasingDetail['barnacles'],
) {
  const random = seededRandom(21);
  const patches = [
    [-0.55, -1.0],
    [-0.1, -2.0],
    [0.12, -0.55],
    [-0.35, -0.35],
    [0.22, -2.6],
  ] as const;
  for (let i = 0; i < count; i++) {
    const [py, pa] = patches[i % patches.length]!;
    const spread = Math.sqrt(random()) * 0.2;
    const turn = random() * Math.PI * 2;
    const y = py + Math.cos(turn) * spread;
    const angle = pa + (Math.sin(turn) * spread) / RADIUS;
    const out = radial(angle);
    const size = 0.013 + 0.02 * random() ** 2;
    const base = out
      .clone()
      .multiplyScalar(RADIUS - 0.004)
      .setY(y);
    const side = new Vector3(-out.z, 0, out.x);
    const lean = out
      .clone()
      .addScaledVector(side, (random() - 0.5) * 0.5)
      .addScaledVector(new Vector3(0, 1, 0), (random() - 0.5) * 0.5)
      .normalize();
    const start = random() * 6;
    const first = to.position.length / 3;
    // Foot, lip, and the mouth inside it.
    for (const [r, h, slope, dark] of [
      [1, 0, 0.6, 0.35],
      [0.52, 0.85, 0.8, 0],
      [0.36, 0.6, -0.4, 0.95],
    ] as const)
      for (let k = 0; k < sides; k++) {
        const a = start + (k / sides) * Math.PI * 2;
        const ridge = r * (1 + 0.1 * Math.sin(k * 2.7 + i));
        const spoke = side
          .clone()
          .multiplyScalar(Math.cos(a))
          .setY(Math.sin(a));
        to.add(
          base
            .clone()
            .addScaledVector(spoke, size * ridge)
            .addScaledVector(lean, size * h),
          spoke
            .multiplyScalar(slope < 0 ? 0.2 : 1)
            .addScaledVector(lean, Math.abs(slope))
            .normalize(),
          dark,
          0,
          PART.barnacle,
        );
      }
    to.grid(first, 3, sides, true);
  }
}

/** The angles of the columns round the tube: each petal's own, so that body and petals share their corners. */
const columnsOf = (petal: Petal, around: number) => {
  const buried = petal.from < -250;
  return Math.max(
    2,
    Math.round((((petal.to - petal.from) / 360) * around) / (buried ? 3 : 1)),
  );
};

/**
 * The whole casing as one geometry. `casing` holds, for the shader, how little light gets there, how torn the
 * steel is, and the part. `rubbleAt` gives the height (up) of the sea floor at a place beside the casing.
 */
export function casingGeometry(
  detail: CasingDetail,
  floorAt: (x: number, y: number) => number = () => 0,
): BufferGeometry {
  const to = new Builder();
  const angles: number[] = [];
  for (const petal of [...PETALS].reverse()) {
    const columns = columnsOf(petal, detail.around);
    for (let i = 0; i < columns; i++)
      angles.push(
        MathUtils.degToRad(
          petal.from + ((petal.to - petal.from) * i) / columns,
        ),
      );
  }
  addBody(to, angles, detail.body);
  PETALS.forEach((petal, i) =>
    addPetal(to, petal, i + 1, columnsOf(petal, detail.around), detail),
  );
  addFilling(to, detail.filling);
  if (detail.rubble) {
    // Blocks that have come loose but still lie in the mouth.
    for (const [x, y, z, size] of [
      [0.16, 0.46, -0.1, 0.085],
      [-0.08, 0.47, -0.05, 0.1],
      [0.04, 0.6, -0.01, 0.07],
      [-0.2, 0.55, -0.02, 0.05],
    ] as const)
      addPiece(
        to,
        new Vector3(x, y, z),
        size,
        Math.round(x * 100 + y * 77),
        PART.filling,
        0.08,
      );
    const random = seededRandom(4);
    for (let i = 0; i < detail.rubble; i++) {
      // Spilled out of the mouth, the smaller pieces further.
      const out = random() ** 1.5;
      const x = 0.04 + (random() - 0.5) * (0.45 + out);
      const y = 0.82 + out * 0.9;
      const size = 0.024 + 0.04 * random() * (1 - 0.6 * out);
      addPiece(
        to,
        new Vector3(x, y, -floorAt(x, y) - size * 0.12),
        size,
        40 + i,
        PART.rubble,
        0,
      );
    }
  }
  addBarnacles(to, detail.barnacles);

  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(to.position), 3),
  );
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array(to.normal), 3),
  );
  // The fourth number: height above the sea floor.
  const casing = new Float32Array((to.casing.length / 3) * 4);
  for (let i = 0; i < casing.length / 4; i++) {
    const [x, y, z] = to.position.slice(i * 3, i * 3 + 3) as [
      number,
      number,
      number,
    ];
    casing.set(
      [...to.casing.slice(i * 3, i * 3 + 3), -z - floorAt(x, y)],
      i * 4,
    );
  }
  geometry.setAttribute('casing', new BufferAttribute(casing, 4));
  geometry.setIndex(to.index);
  return geometry;
}
