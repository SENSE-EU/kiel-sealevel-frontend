import {
  BufferAttribute,
  DynamicDrawUsage,
  IcosahedronGeometry,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  Raycaster,
  Vector3,
  type BufferGeometry,
  type Matrix4,
} from 'three';
import {
  mergeGeometries,
  mergeVertices,
} from 'three/addons/utils/BufferGeometryUtils.js';
import type { SceneModule } from '@/engine/underwater/definition';
import { seededRandom } from '@/engine/underwater/random';
import { shadeMap } from './shadeMap';

type Rgb = readonly [number, number, number];

export interface BoulderOptions {
  /** The package's meshes with the stones. Each may hold any number. */
  stones: RegExp;
  /**
   * Faces per edge of the ball a boulder is shaped from, and the distance (m) from which each is used, for a
   * boulder of this size (half its width, m).
   */
  levels: (size: number) => { from: number; detail: number }[];
  /** Draws the boulders of a mesh in one go. Better for many small ones. */
  together: boolean;
  /** The meshes the boulders lie on. Without it, they are taken to lie as deep as the 3D team's usually do. */
  ground?: RegExp;
  /** Plants that stood on the package's stones move onto the boulders. */
  settle: boolean;
  /** The part of the sea floor (m) that gets the boulders' shade, and the map's size. */
  floor: {
    centre: readonly [x: number, z: number];
    metres: readonly [x: number, z: number];
    cells: readonly [x: number, z: number];
  };
  /**
   * How far they go from the shape of the package's stones, which are low mounds, to a block with steep sides
   * (0-1), and how far up (0-1) broken faces and cracks go:
   * they fade out between the two.
   */
  round: number;
  broken: readonly [from: number, to: number];
  /** Linear. */
  colours: {
    rock: Rgb;
    film: Rgb;
    sand: Rgb;
    /** How much stronger the rock's light and dark patches are. Murky water needs more of it. */
    contrast?: number;
  };
}

/** The seagrass meadow's. */
const DEFAULTS: BoulderOptions = {
  stones: /^ENV_Stones$/,
  levels: () => [
    { from: 0, detail: 7 },
    { from: 6, detail: 4 },
    { from: 9, detail: 2 },
  ],
  together: false,
  settle: false,
  floor: { centre: [0, 0], metres: [24, 24], cells: [256, 256] },
  round: 0,
  broken: [0.55, 0.85],
  colours: {
    rock: [0.135, 0.125, 0.11],
    film: [0.066, 0.062, 0.021],
    sand: [0.17, 0.155, 0.11],
  },
};
/** How far below its lowest point a boulder goes on into the sand (m), so that it never seems to hover. */
const BURIED = 0.12;
/** The 3D team's stones reach about this far into the sand (m). */
const SUNK = 0.07;

/** A stone of the package: its middle, half its size, and its surface as directions and radii on a unit ball. */
export interface Stone {
  centre: Vector3;
  half: Vector3;
  surface: { direction: Vector3; radius: number }[];
}

/** The package holds all stones in one mesh. This takes them apart, by which triangles share corners. */
function splitStones({ geometry, matrixWorld }: Mesh): Stone[] {
  const position = geometry.getAttribute('position');
  const parent = Array.from({ length: position.count }, (_, i) => i);
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i]!));
  const seen = new Map<string, number>();
  const corner = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const key = corner
      .fromBufferAttribute(position, i)
      .toArray()
      .map((value) => value.toFixed(4))
      .join();
    const twin = seen.get(key);
    if (twin === undefined) seen.set(key, i);
    else parent[find(i)] = find(twin);
  }
  const { index } = geometry;
  const at = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i < (index ?? position).count; i += 3) {
    parent[find(at(i))] = find(at(i + 1));
    parent[find(at(i))] = find(at(i + 2));
  }
  const groups = new Map<number, Vector3[]>();
  for (let i = 0; i < position.count; i++) {
    const points = groups.get(find(i)) ?? [];
    points.push(
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld),
    );
    groups.set(find(i), points);
  }
  return [...groups.values()].map((points) => {
    const low = points.reduce((a, b) => a.clone().min(b));
    const high = points.reduce((a, b) => a.clone().max(b));
    const centre = low.clone().add(high).multiplyScalar(0.5);
    const half = high.sub(low).multiplyScalar(0.5);
    const surface = points.map((point) => {
      const direction = point.clone().sub(centre).divide(half);
      const radius = direction.length();
      return { direction: direction.divideScalar(radius), radius };
    });
    return { centre, half, surface };
  });
}

/** The stone's own radius in a direction, on its unit ball, without the package's facets. */
function radiusOf(stone: Pick<Stone, 'surface'>, direction: Vector3) {
  let sum = 0;
  let weights = 0;
  for (const { direction: other, radius } of stone.surface) {
    const weight = Math.exp(14 * (direction.dot(other) - 1));
    sum += weight * radius;
    weights += weight;
  }
  return sum / weights;
}

/** How far the sand around a boulder is darker (m). */
const REACH = 0.16;
/** The sand around the boulders, darker the closer to one. */
function contactShade(
  stones: readonly Stone[],
  { centre: middle, metres, cells }: BoulderOptions['floor'],
) {
  const [columns, rows] = cells;
  const shade = new Uint8Array(columns * rows);
  const from = new Vector3();
  for (const { centre, half, surface } of stones) {
    const wide = (half.x + half.z) / 2;
    const reach = Math.min(REACH, wide * 0.7);
    const far = 1.2 + (reach * 4) / wide;
    /** The cells that a stretch around the stone covers, along one axis. */
    const cover = (axis: 0 | 1, at: number, size: number) =>
      [-1, 1].map((way) =>
        MathUtils.clamp(
          Math.round(
            ((at + way * size * far - middle[axis]) / metres[axis] + 0.5) *
              cells[axis],
          ),
          0,
          cells[axis],
        ),
      ) as [number, number];
    const [left, right] = cover(0, centre.x, half.x);
    const [back, front] = cover(1, centre.z, half.z);
    for (let row = back; row < front; row++)
      for (let column = left; column < right; column++) {
        const x = ((column + 0.5) / columns - 0.5) * metres[0] + middle[0];
        const z = ((row + 0.5) / rows - 0.5) * metres[1] + middle[1];
        from.set((x - centre.x) / half.x, 0, (z - centre.z) / half.z);
        const away = from.length();
        if (away > far) continue;
        const outside =
          away > 0.5
            ? (away - radiusOf({ surface }, from.normalize())) * wide
            : 0;
        const dark = Math.exp(-Math.max(0, outside) / reach);
        const i = row * columns + column;
        shade[i] = Math.max(shade[i]!, dark * 255);
      }
  }
  return shadeMap(shade, columns, rows);
}
const vec = (values: readonly number[]) =>
  `vec${values.length}(${values.map((value) => value.toFixed(4)).join(', ')})`;
const floorGlsl = ({ centre, metres }: BoulderOptions['floor']) => /* glsl */ `
  diffuseColor.rgb *= 1.0 - 0.6 * texture(uBoulderShade, (vWPos.xz - ${vec(centre)}) / ${vec(metres)} + 0.5).r;`;

/** How high the ground is around each stone, as a plane fitted through the ground's corners nearby. */
function groundUnder(stones: readonly Stone[], grounds: readonly Mesh[]) {
  const corners = grounds.flatMap(({ geometry, matrixWorld }) => {
    const position = geometry.getAttribute('position');
    return Array.from({ length: position.count }, (_, i) =>
      new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld),
    );
  });
  return stones.map(({ centre, half }) => {
    const reach = Math.max(half.x, half.z) + 0.5;
    let weights = 0;
    let [height, xx, xz, zz, xh, zh] = [0, 1e-3, 0, 1e-3, 0, 0];
    const near = corners.flatMap((corner) => {
      const x = corner.x - centre.x;
      const z = corner.z - centre.z;
      const weight = 1 - (x * x + z * z) / (reach * reach);
      return weight > 0 ? [{ x, z, y: corner.y, weight }] : [];
    });
    for (const { y, weight } of near) {
      height += y * weight;
      weights += weight;
    }
    if (!weights) return () => centre.y - half.y + SUNK;
    height /= weights;
    for (const { x, z, y, weight } of near) {
      xx += weight * x * x;
      xz += weight * x * z;
      zz += weight * z * z;
      xh += weight * x * (y - height);
      zh += weight * z * (y - height);
    }
    const area = xx * zz - xz * xz;
    const alongX = (xh * zz - zh * xz) / area;
    const alongZ = (zh * xx - xh * xz) / area;
    return (x: number, z: number) =>
      height + alongX * (x - centre.x) + alongZ * (z - centre.z);
  });
}

/** Smooth noise in space, from -1 to 1. */
function createNoise(random: () => number) {
  const waves = Array.from({ length: 5 }, () => ({
    along: new Vector3(random() - 0.5, random() - 0.5, random() - 0.5)
      .normalize()
      .multiplyScalar(0.8 + random() * 0.5),
    phase: random() * 6.283,
  }));
  return (point: Vector3, frequency: number) => {
    let sum = 0;
    for (const { along, phase } of waves)
      sum += Math.sin(
        point.dot(along) * frequency +
          phase +
          1.7 * Math.sin(point.dot(along) * frequency * 0.37 + phase * 3),
      );
    return sum / waves.length;
  };
}

/**
 * The faces broken off a boulder: the way each points (angle round the boulder, and up), and how far out it
 * lies, as a share of the radius. Every boulder has these, turned by `TURN` (radians) from one to the next, starting from the third.
 */
const FACES = [
  [5.89, 0.5, 0.824],
  [4.49, -0.18, 0.814],
  [4.54, -0.35, 0.742],
  [3.01, 0.6, 0.861],
  [4.29, 0.51, 0.857],
  [3.66, -0.27, 0.814],
  [3.34, 0.57, 0.823],
  [2.92, 0.2, 0.854],
  [4.88, 0.59, 0.873],
] as const;
const TURN = 2.63;
/** The radius of a ball pressed towards a block: steep sides and a broad, flat top. */
const squat = (up: number) =>
  (Math.abs(up) ** 3 + (1 - up * up) ** 1.5) ** (-1 / 3);

/**
 * A glacial boulder on the spot, and about the size, of one of the package's stones: worn round, with a few
 * broad faces broken off its sides and cracks between them. Its top stays where it was, because seaweed grows
 * there. The colour attribute isn't a colour: it holds how hollow the surface is, the height above the sand
 * (m) and a number per boulder.
 */
function createBoulder(
  stone: Stone,
  seed: number,
  detail: number,
  sandAt: (x: number, z: number) => number,
  { round: roundness, broken }: Pick<BoulderOptions, 'round' | 'broken'>,
) {
  const random = seededRandom(seed);
  const noise = createNoise(random);
  const tint = random();
  const cuts = FACES.map(([angle, up, reach]) => ({
    normal: new Vector3(
      Math.cos(angle + (seed - 3) * TURN),
      up,
      Math.sin(angle + (seed - 3) * TURN),
    ).normalize(),
    reach,
  }));

  /** Radius in a direction, and how hollow it is there. */
  const shape = (direction: Vector3) => {
    const sides = 1 - MathUtils.smoothstep(direction.y, ...broken);
    let radius = MathUtils.lerp(
      radiusOf(stone, direction),
      0.97 * squat(direction.y),
      roundness,
    );
    const round = radius;
    for (const { normal, reach } of cuts) {
      const facing = direction.dot(normal);
      if (facing <= 0.2) continue;
      const cut = (reach * round) / facing;
      // A soft minimum, so the edges of the faces are worn too.
      const mix = MathUtils.clamp(0.5 + (0.5 * (radius - cut)) / 0.05, 0, 1);
      const worn =
        MathUtils.lerp(radius, cut, mix) - 0.05 * mix * (1 - mix) * 0.5;
      radius = MathUtils.lerp(radius, worn, sides);
    }
    const crack = Math.exp(-((noise(direction, 3.1) / 0.05) ** 2)) * sides;
    const bumps =
      0.05 * noise(direction, 4.5) +
      0.022 * noise(direction, 11) * (0.3 + 0.7 * sides);
    return {
      radius: radius + bumps * (0.35 + 0.65 * sides) - 0.045 * crack,
      hollow: MathUtils.clamp(
        crack * 0.8 - noise(direction, 11) * 0.35 - noise(direction, 4.5) * 0.3,
        0,
        1,
      ),
    };
  };

  const ball = new IcosahedronGeometry(1, detail);
  ball.deleteAttribute('normal');
  ball.deleteAttribute('uv');
  const geometry = mergeVertices(ball, 1e-4);
  const position = geometry.getAttribute('position');
  const data = new Float32Array(position.count * 3);
  const direction = new Vector3();
  const point = new Vector3();
  const keep: boolean[] = [];
  // Below its widest line the boulder goes straight down into the sand.
  const FOOT = 0.4;
  for (let i = 0; i < position.count; i++) {
    direction.fromBufferAttribute(position, i).normalize();
    const below = Math.min(1, Math.max(0, -direction.y / FOOT));
    keep.push(direction.y > -0.75);
    if (below > 0) direction.setY(0).normalize();
    const { radius, hollow } = shape(direction);
    const flare = 0.07 + 0.06 * noise(direction, 5.3);
    point.copy(direction).multiplyScalar(radius * (1 + flare * below));
    point.multiply(stone.half).add(stone.centre);
    point.y -= below * (stone.half.y + BURIED);
    position.setXYZ(i, ...point.toArray());
    data.set([hollow, point.y - sandAt(point.x, point.z), tint], i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(data, 3));
  // What lies deep in the sand is never seen.
  const index = geometry.index!.array;
  const kept: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const face = [index[i]!, index[i + 1]!, index[i + 2]!];
    if (face.some((corner) => keep[corner])) kept.push(...face);
  }
  geometry.setIndex(kept);
  geometry.computeVertexNormals();
  return geometry;
}

/** Boulders in one mesh, each with the detail its own distance asks for: only the triangles in use are listed. */
function createGroup(
  boulders: {
    centre: Vector3;
    levels: { from: number; geometry: BufferGeometry }[];
  }[],
) {
  const geometry = mergeGeometries(
    boulders.flatMap(({ levels }) => levels.map((level) => level.geometry)),
  );
  geometry.computeBoundingSphere();
  const triangles = geometry.index!.array.slice();
  let start = 0;
  const parts = boulders.map(({ centre, levels }) => ({
    centre,
    level: 0,
    levels: levels.map(({ from, geometry: { index } }) => {
      start += index!.count;
      return { from, start: start - index!.count, end: start };
    }),
  }));
  const list = () => {
    const index = geometry.index!;
    let count = 0;
    for (const { level, levels } of parts) {
      const part = triangles.subarray(levels[level]!.start, levels[level]!.end);
      (index.array as Uint32Array).set(part, count);
      count += part.length;
    }
    index.needsUpdate = true;
    geometry.setDrawRange(0, count);
  };
  (geometry.index as BufferAttribute).setUsage(DynamicDrawUsage);
  list();
  return {
    geometry,
    update(camera: Vector3) {
      let changed = false;
      for (const part of parts) {
        const distance = camera.distanceTo(part.centre);
        let level = 0;
        while (distance >= (part.levels[level + 1]?.from ?? Infinity)) level++;
        if (level !== part.level) changed = true;
        part.level = level;
      }
      if (changed) list();
    },
  };
}

/** Plants stand this near to the surface of their stone (m), and at least this far above the sand. */
const ON_STONE = 0.05;

/** Moves plants from the package's stones onto the boulders, along the line from the middle of the stone. */
function createSettler(sets: { stones: Stone[]; before: Mesh; after: Mesh }[]) {
  const ray = new Raycaster();
  const at = new Vector3();
  return (placement: Matrix4) => {
    at.setFromMatrixPosition(placement);
    for (const { stones, before, after } of sets)
      for (const { centre, half } of stones) {
        const out = at.clone().sub(centre);
        const away = Math.hypot(out.x / half.x, out.y / half.y, out.z / half.z);
        if (away > 1.4 || out.y < 0) continue;
        const reach = half.length() * 2;
        ray.set(
          out.clone().setLength(reach).add(centre),
          out.clone().normalize().negate(),
        );
        const surface = (mesh: Mesh) =>
          ray
            .intersectObject(mesh, false)
            .map(({ distance }) => reach - distance)
            .filter((radius) => radius > 0)
            .sort(
              (a, b) => Math.abs(a - out.length()) - Math.abs(b - out.length()),
            )[0];
        const was = surface(before);
        const now = surface(after);
        if (was === undefined || now === undefined) continue;
        if (Math.abs(was - out.length()) > ON_STONE) continue;
        placement.setPosition(at.addScaledVector(out.normalize(), now - was));
        return;
      }
  };
}

const DECLARATIONS_GLSL = /* glsl */ `
float rockHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rockNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rockHash(i), rockHash(i + vec3(1, 0, 0)), f.x), mix(rockHash(i + vec3(0, 1, 0)), rockHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(rockHash(i + vec3(0, 0, 1)), rockHash(i + vec3(1, 0, 1)), f.x), mix(rockHash(i + vec3(0, 1, 1)), rockHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

// Grey granite, bare on the steep sides; a soft olive film of algae where light falls; silt in the hollows
// and sand rubbed up from the sea floor. The grain gets finer closer by, so the patches never grow into blotches.
const albedoGlsl = ({
  rock,
  film,
  sand,
  contrast,
}: BoulderOptions['colours']) => /* glsl */ `
  float rHollow = vColor.r, rHeight = vColor.g, rTint = vColor.b;
  vec3 rp = vWPos + rTint * 17.0;
  vec3 rUp = inverseTransformDirection(normalize(vNormal), viewMatrix);
  float rDist = distance(vWPos, cameraPosition);
  float rNear = 1.0 - smoothstep(1.8, 6.0, rDist);
  float rPatch = rockNoise(rp * 4.5), rGrain = rockNoise(rp * 19.0);
  if (rNear > 0.0) rGrain = mix(rGrain, 0.3 * rGrain + 0.35 * rockNoise(rp * 47.0) + 0.35 * rockNoise(rp * 118.0), rNear);
  vec3 rock = ${vec(rock)} * (0.92 + 0.16 * rTint);
  rock *= 0.6 + 0.5 * rPatch + mix(0.5, 0.85, rNear) * (rGrain - 0.5);
  ${contrast ? `rock *= pow(0.45 + rPatch, ${contrast.toFixed(2)}) * (1.0 - 0.5 * rHollow);` : ''}
  float rTop = smoothstep(0.3, 0.95, abs(rUp.y) + 0.45 * (rPatch - 0.5) + 0.25 * (rGrain - 0.5));
  vec3 film = ${vec(film)} * (0.75 + 0.5 * rGrain);
  rock = mix(rock, film, rTop * 0.55);
  rock *= 1.0 - 0.65 * rHollow;
  float rSand = 1.0 - smoothstep(0.0, 0.1, rHeight + 0.09 * (rPatch - 0.5) + 0.05 * (rGrain - 0.5));
  rock = mix(rock, ${vec(sand)} * (0.8 + 0.4 * rGrain), rSand * 0.8);
  rock *= 0.5 + 0.5 * smoothstep(-0.02, 0.09, rHeight);   // little light where rock meets sand
  diffuseColor.rgb = rock;`;

const NORMAL_GLSL = /* glsl */ `
  if (rNear > 0.0) {
    const float e = 0.004;
    vec3 q = rp * 45.0;
    float n0 = rockNoise(q);
    vec3 slope = vec3(rockNoise(q + vec3(45.0 * e, 0, 0)), rockNoise(q + vec3(0, 45.0 * e, 0)), rockNoise(q + vec3(0, 0, 45.0 * e))) - n0;
    normal = normalize(normal - (viewMatrix * vec4(slope, 0.0)).xyz * 1.6 * rNear);
  }`;

/**
 * The boulders: a new shape for each of the package's plain stones, with less detail further away.
 * Made afresh for every visit, because it keeps the map of their shade.
 */
export function boulders(options: Partial<BoulderOptions> = {}): SceneModule {
  const {
    stones,
    levels,
    together,
    ground,
    settle,
    floor,
    round,
    broken,
    colours,
  } = {
    ...DEFAULTS,
    ...options,
  };
  const uBoulderShade = { value: shadeMap(new Uint8Array(1), 1) };
  return {
    name: 'boulders',
    shader: {
      uniforms: { uBoulderShade },
      ground: {
        declarations: 'uniform sampler2D uBoulderShade;',
        albedo: floorGlsl(floor),
      },
    },
    setup({ camera, waterize }) {
      const shown: ReturnType<typeof createGroup>[] = [];
      let settler: ReturnType<typeof createSettler> | null = null;
      const material = new MeshLambertMaterial({ vertexColors: true });
      waterize(material);
      const water = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        water.call(material, shader, renderer);
        for (const [chunk, code] of [
          ['void main() {', `${DECLARATIONS_GLSL}\nvoid main() {`],
          ['#include <color_fragment>', albedoGlsl(colours)],
          [
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>\n${NORMAL_GLSL}`,
          ],
        ] as const) {
          if (!shader.fragmentShader.includes(chunk))
            console.warn(`[scene] Boulders: ${chunk} was not found`);
          shader.fragmentShader = shader.fragmentShader.replace(chunk, code);
        }
      };
      const waterKey = material.customProgramCacheKey;
      material.customProgramCacheKey = () =>
        `${waterKey.call(material)}|boulders`;

      return {
        prepare(pack) {
          const meshes: Mesh[] = [];
          const grounds: Mesh[] = [];
          pack.updateMatrixWorld(true);
          pack.traverse((object) => {
            if (!(object as Mesh).isMesh) return;
            if (stones.test(object.name)) meshes.push(object as Mesh);
            if (ground?.test(object.name)) grounds.push(object as Mesh);
          });
          if (!meshes.length) return;
          let seed = 0;
          const sets = meshes.map((before) => {
            const all = splitStones(before);
            const sand = groundUnder(all, grounds);
            const made = all.map((stone, i) => {
              seed++;
              return {
                centre: stone.centre,
                levels: levels((stone.half.x + stone.half.z) / 2).map(
                  ({ from, detail }) => ({
                    from,
                    geometry: createBoulder(stone, seed, detail, sand[i]!, {
                      round,
                      broken,
                    }),
                  }),
                ),
              };
            });
            const after = (together ? [made] : made.map((one) => [one])).map(
              (group, i) => {
                const drawn = createGroup(group);
                shown.push(drawn);
                const mesh = new Mesh(drawn.geometry, material);
                mesh.name = `${before.name.replace('Stones', 'Boulders')}:${i}`;
                mesh.receiveShadow = mesh.castShadow = true;
                before.parent!.add(mesh);
                return mesh;
              },
            );
            before.removeFromParent();
            before.geometry.dispose();
            return { stones: all, before, after: after[0]! };
          });
          uBoulderShade.value.dispose();
          uBoulderShade.value = contactShade(
            sets.flatMap((set) => set.stones),
            floor,
          );
          if (settle) settler = createSettler(sets);
        },
        settle(placement) {
          settler?.(placement);
        },
        ready() {
          settler = null;
        },
        update() {
          for (const group of shown) group.update(camera.position);
        },
        dispose() {
          for (const { geometry } of shown) geometry.dispose();
          material.dispose();
          uBoulderShade.value.dispose();
        },
      };
    },
  };
}
