import {
  BufferAttribute,
  BufferGeometry,
  IcosahedronGeometry,
  MathUtils,
  Mesh,
  MeshLambertMaterial,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SceneModule } from '@/engine/underwater/definition';
import { seededRandom } from '@/engine/underwater/random';
import { shadeMap } from './shadeMap';

/** Faces per edge of the ball a boulder is shaped from, and the distance (m) from which each is used. */
const LEVELS = [
  { from: 0, detail: 7 },
  { from: 6, detail: 4 },
  { from: 9, detail: 2 },
];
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
export function splitStones(geometry: BufferGeometry): Stone[] {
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
    points.push(new Vector3().fromBufferAttribute(position, i));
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
function radiusOf(stone: Stone, direction: Vector3) {
  let sum = 0;
  let weights = 0;
  for (const { direction: other, radius } of stone.surface) {
    const weight = Math.exp(14 * (direction.dot(other) - 1));
    sum += weight * radius;
    weights += weight;
  }
  return sum / weights;
}

/** The sand around the boulders, darker the closer to one: a map over a square around the origin. */
const FLOOR = { cells: 256, metres: 24, reach: 0.16 };
function contactShade(stones: readonly Stone[]) {
  const { cells, metres, reach } = FLOOR;
  const shade = new Uint8Array(cells * cells);
  const from = new Vector3();
  for (const stone of stones) {
    const { centre, half } = stone;
    const wide = (half.x + half.z) / 2;
    for (let i = 0; i < shade.length; i++) {
      const x = (((i % cells) + 0.5) / cells - 0.5) * metres;
      const z = ((Math.floor(i / cells) + 0.5) / cells - 0.5) * metres;
      from.set((x - centre.x) / half.x, 0, (z - centre.z) / half.z);
      const far = from.length();
      if ((far - 1.2) * wide > reach * 4) continue;
      const outside =
        far > 0.5 ? (far - radiusOf(stone, from.normalize())) * wide : 0;
      const dark = Math.exp(-Math.max(0, outside) / reach);
      shade[i] = Math.max(shade[i]!, dark * 255);
    }
  }
  return shadeMap(shade, cells);
}
const FLOOR_GLSL = /* glsl */ `
  diffuseColor.rgb *= 1.0 - 0.6 * texture(uBoulderShade, vWPos.xz / ${FLOOR.metres.toFixed(1)} + 0.5).r;`;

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
 * A glacial boulder on the spot, and about the size, of one of the package's stones: worn round, with a few
 * broad faces broken off its sides and cracks between them. Its top stays where it was, because seaweed grows
 * there. The colour attribute isn't a colour: it holds how hollow the surface is, the height above the sand
 * (m) and a number per boulder.
 */
export function createBoulder(stone: Stone, seed: number, detail: number) {
  const random = seededRandom(seed);
  const noise = createNoise(random);
  const tint = random();
  const cuts = Array.from({ length: 9 }, () => {
    const angle = random() * 6.283;
    const up = random() * 1.1 - 0.35;
    return {
      normal: new Vector3(Math.cos(angle), up, Math.sin(angle)).normalize(),
      reach: 0.74 + random() * 0.2,
    };
  });
  const bottom = stone.centre.y - stone.half.y;
  const sand = bottom + SUNK;

  /** Radius in a direction, and how hollow it is there. */
  const shape = (direction: Vector3) => {
    const sides = 1 - MathUtils.smoothstep(direction.y, 0.55, 0.85);
    let radius = radiusOf(stone, direction);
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
    data.set([hollow, point.y - sand, tint], i * 3);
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
  geometry.computeBoundingSphere();
  return geometry;
}

const DECLARATIONS_GLSL = /* glsl */ `
float rockHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float rockNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(rockHash(i), rockHash(i + vec3(1, 0, 0)), f.x), mix(rockHash(i + vec3(0, 1, 0)), rockHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(rockHash(i + vec3(0, 0, 1)), rockHash(i + vec3(1, 0, 1)), f.x), mix(rockHash(i + vec3(0, 1, 1)), rockHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

// Granite, bare on the steep sides; brown algal turf where light falls; barnacles in patches; silt in the
// hollows and sand rubbed up from the sea floor.
const ALBEDO_GLSL = /* glsl */ `
  float rHollow = vColor.r, rHeight = vColor.g, rTint = vColor.b;
  vec3 rp = vWPos + rTint * 17.0;
  vec3 rUp = inverseTransformDirection(normalize(vNormal), viewMatrix);
  float rDist = distance(vWPos, cameraPosition);
  float rNear = 1.0 - smoothstep(1.8, 6.0, rDist);
  float rPatch = rockNoise(rp * 4.5), rMid = rockNoise(rp * 15.0);
  float rFine = rNear > 0.0 ? mix(0.5, rockNoise(rp * 90.0), rNear) : 0.5;
  vec3 rock = mix(vec3(0.135, 0.125, 0.11), vec3(0.18, 0.135, 0.11), step(0.55, rTint));
  rock *= 0.62 + 0.5 * rPatch + 0.35 * (rMid - 0.5) + 0.7 * (rFine - 0.5);
  float rTop = smoothstep(0.35, 0.85, abs(rUp.y) + 0.5 * (rPatch - 0.5) + 0.35 * (rMid - 0.5));
  vec3 turf = mix(vec3(0.045, 0.05, 0.016), vec3(0.085, 0.07, 0.022), rMid) * (0.65 + 0.7 * rFine);
  rock = mix(rock, turf, rTop * 0.85);
  if (rNear > 0.0) {
    vec3 a = abs(rUp);
    vec2 bp = (a.y > a.x && a.y > a.z ? vWPos.xz : a.x > a.z ? vWPos.zy : vWPos.xy) * 125.0;
    vec2 bn = floor(bp);
    float cone = 9.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = bn + vec2(float(i), float(j));
      if (h1(c + 5.3) > 0.55) continue;
      cone = min(cone, length(c + 0.5 + 0.7 * (vec2(h1(c + 1.3), h1(c + 7.1)) - 0.5) - bp) / (0.34 + 0.28 * h1(c + 2.9)));
    }
    float colony = smoothstep(0.58, 0.8, rockNoise(rp * 6.0 + 9.0) + 0.25 * (rMid - 0.5)) * (1.0 - 0.7 * rTop) * smoothstep(0.04, 0.1, rHeight);
    float shellK = (1.0 - smoothstep(0.75, 1.0, cone)) * colony * rNear;
    rock = mix(rock, vec3(0.21, 0.195, 0.15) * (0.6 + 0.4 * smoothstep(0.0, 0.25, cone)) * (1.0 - 0.35 * smoothstep(0.5, 0.9, cone)) * (0.7 + 0.5 * rMid), shellK);
  }
  rock *= 1.0 - 0.65 * rHollow;
  float rSand = 1.0 - smoothstep(0.0, 0.1, rHeight + 0.09 * (rPatch - 0.5) + 0.04 * (rMid - 0.5));
  rock = mix(rock, vec3(0.17, 0.155, 0.11) * (0.8 + 0.4 * rFine), rSand * 0.8);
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
 * The boulders: one shape for each of the package's plain stones, with less detail further away.
 * Made afresh for every visit, because it keeps the map of their shade.
 */
export function boulders(): SceneModule {
  const uBoulderShade = { value: shadeMap(new Uint8Array(1), 1) };
  return {
    name: 'boulders',
    shader: {
      uniforms: { uBoulderShade },
      ground: {
        declarations: 'uniform sampler2D uBoulderShade;',
        albedo: FLOOR_GLSL,
      },
    },
    setup({ camera, waterize }) {
      const shown: { mesh: Mesh; levels: BufferGeometry[]; centre: Vector3 }[] =
        [];
      const material = new MeshLambertMaterial({ vertexColors: true });
      waterize(material);
      const water = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        water.call(material, shader, renderer);
        for (const [chunk, code] of [
          ['void main() {', `${DECLARATIONS_GLSL}\nvoid main() {`],
          ['#include <color_fragment>', ALBEDO_GLSL],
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
          const stones = pack.getObjectByName('ENV_Stones') as Mesh | undefined;
          if (!stones?.isMesh) return;
          const all = splitStones(stones.geometry);
          uBoulderShade.value.dispose();
          uBoulderShade.value = contactShade(all);
          all.forEach((stone, i) => {
            const levels = LEVELS.map(({ detail }) =>
              createBoulder(stone, i + 1, detail),
            );
            const mesh = new Mesh(levels[0], material);
            mesh.name = `ENV_Boulder:${i}`;
            mesh.receiveShadow = mesh.castShadow = true;
            stones.parent!.add(mesh);
            shown.push({ mesh, levels, centre: stone.centre });
          });
          stones.removeFromParent();
          stones.geometry.dispose();
        },
        update() {
          for (const { mesh, levels, centre } of shown) {
            const distance = camera.position.distanceTo(centre);
            let level = 0;
            while (distance >= (LEVELS[level + 1]?.from ?? Infinity)) level++;
            mesh.geometry = levels[level]!;
          }
        },
        dispose() {
          for (const { levels } of shown)
            for (const geometry of levels) geometry.dispose();
          material.dispose();
          uBoulderShade.value.dispose();
        },
      };
    },
  };
}
