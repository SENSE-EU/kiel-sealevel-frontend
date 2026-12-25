import {
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
  type Object3D,
} from 'three';
import type { SceneModule } from '@/engine/underwater/definition';
import { createDetailGroup } from '@/engine/underwater/modules/detailGroup';
import { editShader, extendMaterial } from '@/engine/underwater/modules/morph';
import { splitParts } from '@/engine/underwater/modules/splitParts';
import { SURFACE_NOISE_GLSL } from '@/engine/underwater/modules/surfaceNoise';
import { trianglesNear } from '@/engine/underwater/modules/trianglesNear';
import { seededRandom } from '@/engine/underwater/random';

/**
 * Common starfish (Asterias rubens) in place of the package's: five uneven, tapering arms that lie on whatever
 * is below them, bumpy skin with pale spines, orange to violet-brown.
 */

/** What a starfish can lie on. */
const SUPPORT = /^(PROP_|ENV_(Seabed_c|PileMound|Boulders))/;

/** Rows along an arm and columns across it, and how many metres away each is used. */
const LEVELS = [
  { from: 0, rows: 14, columns: 8 },
  { from: 1.7, rows: 11, columns: 6 },
  { from: 3, rows: 5, columns: 4 },
];

type Rgb = readonly [number, number, number];
/** Linear. */
const SKIN: readonly Rgb[] = [
  [0.34, 0.085, 0.018],
  [0.25, 0.044, 0.018],
  [0.13, 0.034, 0.046],
  [0.29, 0.105, 0.028],
  [0.18, 0.036, 0.03],
];

/** The middle line of an arm on the surface, with the way up at each point. */
interface Line {
  points: Vector3[];
  ups: Vector3[];
}
const STEPS = 12;

/** Lays an arm down step by step, so that it bends over edges and into hollows. */
function layArm(
  look: (
    from: Vector3,
    down: Vector3,
  ) => { point: Vector3; up: Vector3 } | null,
  start: Vector3,
  up: Vector3,
  direction: Vector3,
  length: number,
  curl: number,
): Line {
  const points = [start.clone()];
  const ups = [up.clone()];
  const step = length / STEPS;
  let way = direction.clone();
  let over = up.clone();
  for (let i = 0; i < STEPS; i++) {
    const last = points.at(-1)!;
    way.addScaledVector(over, -way.dot(over)).normalize();
    way.applyAxisAngle(over, curl / STEPS);
    const next = last.clone().addScaledVector(way, step);
    const found = look(
      next.clone().addScaledVector(over, step * 1.6),
      over.clone().negate(),
    );
    // Where the ground falls away the arm hangs over the edge, and finds the surface again further down.
    const target =
      found && found.point.distanceTo(next) < step * 1.5
        ? found
        : { point: next.addScaledVector(over, -step * 0.45), up: over.clone() };
    const tangent = target.point.clone().sub(last).normalize();
    points.push(last.clone().addScaledVector(tangent, step));
    over = over
      .clone()
      .lerp(target.up, found ? 0.5 : 0)
      .addScaledVector(tangent, -tangent.dot(over))
      .normalize();
    way = tangent;
    ups.push(over);
  }
  // Arms are stiff: they pass over what is smaller than themselves.
  for (let pass = 0; pass < 2; pass++)
    for (let i = 1; i < STEPS; i++) {
      points[i]!.multiplyScalar(2)
        .add(points[i - 1]!)
        .add(points[i + 1]!)
        .multiplyScalar(0.25);
      ups[i]!.add(ups[i - 1]!)
        .add(ups[i + 1]!)
        .normalize();
    }
  return { points, ups };
}

/** Across the edge of an arm, on what it lies on: from under the arm to where its shade ends. */
interface Shade {
  under: Vector3;
  end: Vector3;
}

interface Star {
  centre: Vector3;
  up: Vector3;
  /** Radius of the disc in the middle (m). */
  disc: number;
  arms: { angle: number; length: number; line: Line; shade: Shade[] }[];
  forward: Vector3;
  aside: Vector3;
  tint: Rgb;
  seed: number;
}

/** Half the width of an arm, by how far along it (0-1). */
const widthAt = (disc: number, share: number) =>
  MathUtils.lerp(disc * 1.16, disc * 0.3, share ** 0.9);

/** The point `share` along an arm, with the ways up, along and to its side. */
function onArm({ points, ups }: Line, share: number) {
  const k = Math.min(STEPS - 1e-6, share * STEPS);
  const low = Math.floor(k);
  const up = ups[low]!.clone()
    .lerp(ups[low + 1]!, k - low)
    .normalize();
  const along = points[low + 1]!.clone().sub(points[low]!).normalize();
  return {
    at: points[low]!.clone().lerp(points[low + 1]!, k - low),
    up,
    along,
    side: new Vector3().crossVectors(up, along).normalize(),
  };
}

/** The soft shade round an arm, down one side, round the tip and back. Without it a starfish seems to float. */
function shadeOf(
  line: Line,
  length: number,
  disc: number,
  look: (from: Vector3, down: Vector3) => { point: Vector3 } | null,
): Shade[] {
  const soft = disc * 1.1;
  const lay = (point: Vector3, up: Vector3) => {
    const hit = look(
      point.clone().addScaledVector(up, disc * 2),
      up.clone().negate(),
    );
    return hit && hit.point.distanceTo(point) < disc * 1.5
      ? hit.point.addScaledVector(up, 0.0012)
      : null;
  };
  const sides = [0.12, 0.3, 0.5, 0.7, 0.88];
  return [
    ...sides.map((share) => ({ share, turn: Math.PI / 2 })),
    ...[Math.PI / 4, 0, -Math.PI / 4].map((turn) => ({ share: 0.94, turn })),
    ...[...sides].reverse().map((share) => ({ share, turn: -Math.PI / 2 })),
  ].map(({ share, turn }) => {
    const { at, up, along, side } = onArm(line, share);
    const wide = widthAt(disc, share);
    const way = along
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(side, Math.sin(turn));
    // Between two arms it stops halfway to the next one.
    const far = Math.min(wide + soft, Math.max(wide, share * length * 0.66));
    const under = at.clone().addScaledVector(way, wide * 0.5);
    const end = lay(at.clone().addScaledVector(way, far), up);
    return { under: lay(under, up) ?? under, end: end ?? under };
  });
}

function plan(
  star: { centre: Vector3; up: Vector3; size: number },
  support: Mesh,
  seed: number,
): Star {
  const random = seededRandom(seed * 31 + 7);
  const ray = new Raycaster();
  const look = (from: Vector3, down: Vector3) => {
    ray.set(from, down);
    const [hit] = ray.intersectObject(support, false);
    return hit
      ? { point: hit.point.clone(), up: hit.face!.normal.clone() }
      : null;
  };
  const { size } = star;
  const up = star.up.clone().normalize();
  const under = look(
    star.centre.clone().addScaledVector(up, size * 0.6),
    up.clone().negate(),
  );
  const centre = under?.point ?? star.centre.clone();
  const forward = new Vector3(random() - 0.5, random() - 0.5, random() - 0.5);
  forward.addScaledVector(up, -forward.dot(up)).normalize();
  const aside = new Vector3().crossVectors(up, forward);
  const disc = size * 0.125;
  const arms = Array.from({ length: 5 }, (_, i) => {
    const angle = ((i + (random() - 0.5) * 0.24) / 5) * Math.PI * 2;
    const length = size * (0.46 + 0.14 * random());
    const direction = forward
      .clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(aside, Math.sin(angle));
    const curl = (random() - 0.5) * 0.9;
    const line = layArm(look, centre, up, direction, length, curl);
    return { angle, length, line, shade: shadeOf(line, length, disc, look) };
  });
  return {
    centre,
    up,
    disc,
    arms,
    forward,
    aside,
    tint: SKIN[seed % SKIN.length]!,
    seed,
  };
}

/** How dark the ground is where a starfish touches it (0-1). */
const SHADE = 0.8;

/** One starfish and its shade, which is black and see-through. The uv is metres along and across the arm; `skin` is (0 the ridge, 1 the foot; 0-1 along; seed). */
function starGeometry(star: Star, rows: number, columns: number) {
  const { centre, up, disc, arms, forward, aside, tint, seed } = star;
  const position: number[] = [];
  const colour: number[] = [];
  const uv: number[] = [];
  const skin: number[] = [];
  const index: number[] = [];
  const place = new Vector3();
  arms.forEach(({ angle, length, line }, i) => {
    const before = arms[(i + 4) % 5]!.angle - (i === 0 ? Math.PI * 2 : 0);
    const after = arms[(i + 1) % 5]!.angle + (i === 4 ? Math.PI * 2 : 0);
    const edges = [(before + angle) / 2, (angle + after) / 2] as const;
    const first = position.length / 3;
    for (let row = 0; row <= rows; row++) {
      // Closer rows on the disc and at the tip, where the shape changes most.
      const t = row / rows;
      const reach = length * (0.6 * t + 0.4 * t * t * (3 - 2 * t));
      const share = reach / length;
      const { at, up: upAt, side } = onArm(line, share);
      const round = Math.sqrt(Math.max(0, 1 - ((share - 0.9) / 0.1) ** 2));
      const taper = widthAt(disc, share);
      const wide = share > 0.9 ? taper * round : taper;
      const high =
        MathUtils.lerp(disc * 0.95, disc * 0.34, share ** 0.7) *
        (share > 0.9 ? round : 1);
      const onDisc = 1 - MathUtils.smoothstep(reach, disc * 0.7, disc * 2);
      for (let column = 0; column <= columns; column++) {
        const u = (column / columns) * 2 - 1;
        const dome = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 2.4));
        place
          .copy(at)
          .addScaledVector(side, u * wide)
          .addScaledVector(upAt, high * dome - 0.0012);
        if (onDisc > 0) {
          const turn = MathUtils.lerp(edges[0], edges[1], (u + 1) / 2);
          // Between two arms the skin dips to the ground at the edge of the disc.
          const dip =
            disc *
            0.95 *
            Math.sqrt(Math.max(0, 1 - Math.min(1, reach / (disc * 1.15)) ** 2));
          const height = MathUtils.lerp(dip, high, dome);
          const flat = centre
            .clone()
            .addScaledVector(forward, Math.cos(turn) * reach)
            .addScaledVector(aside, Math.sin(turn) * reach)
            .addScaledVector(up, height - 0.0012);
          place.lerp(flat, onDisc);
        }
        position.push(...place);
        const edge = Math.abs(u) ** 3;
        const tip = MathUtils.smoothstep(share, 0.55, 1);
        colour.push(
          ...tint.map((value, c) =>
            MathUtils.lerp(
              value,
              [0.33, 0.17, 0.085][c]!,
              0.38 * edge + 0.22 * tip,
            ),
          ),
          1,
        );
        uv.push(reach, u * Math.max(wide, reach * 0.6 * onDisc));
        skin.push(Math.abs(u), share, seed + i * 0.17);
      }
    }
    for (let row = 0; row < rows; row++)
      for (let column = 0; column < columns; column++) {
        const a = first + row * (columns + 1) + column;
        const [b, c, d] = [a + 1, a + columns + 1, a + columns + 2];
        if (row > 0) index.push(a, c, b);
        if (row < rows - 1) index.push(b, c, d);
      }
  });
  for (const { shade } of arms) {
    const first = position.length / 3;
    for (const { under, end } of shade)
      for (const [point, dark] of [
        [under, SHADE],
        [end, 0],
      ] as const) {
        position.push(...point);
        colour.push(0, 0, 0, dark);
        uv.push(0, 0);
        skin.push(1, 1, seed);
      }
    for (let i = 0; i + 1 < shade.length; i++) {
      const [a, b, c, d] = [0, 1, 2, 3].map((k) => first + i * 2 + k) as [
        number,
        number,
        number,
        number,
      ];
      index.push(a, c, b, c, d, b);
    }
  }
  const geometry = new BufferGeometry();
  for (const [name, values, size] of [
    ['position', position, 3],
    ['color', colour, 4],
    ['uv', uv, 2],
    ['skin', skin, 3],
  ] as const)
    geometry.setAttribute(
      name,
      new BufferAttribute(new Float32Array(values), size),
    );
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  smoothSeams(geometry);
  return geometry;
}

/** The arms share the corners where they meet, so they share the way those face. */
function smoothSeams(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const sums = new Map<string, Vector3>();
  const keyOf = (i: number) =>
    [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => Math.round(value * 5000))
      .join();
  for (let i = 0; i < position.count; i++) {
    const sum = sums.get(keyOf(i)) ?? new Vector3();
    sum.add(new Vector3().fromBufferAttribute(normal, i));
    sums.set(keyOf(i), sum);
  }
  for (let i = 0; i < position.count; i++) {
    const { x, y, z } = sums.get(keyOf(i))!.clone().normalize();
    normal.setXYZ(i, x, y, z);
  }
}

// Rows of pale spines, thickest along the ridge of each arm and along its edges, on mottled, grainy skin.
const SKIN_GLSL = /* glsl */ `
float starHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
/** x: how much of a spine is here, yz: its slope, w: which one. */
vec4 starSpines(vec2 p, float size) {
  vec2 cell = floor(p / size), at = p / size - cell; vec4 best = vec4(0.0);
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 o = vec2(i, j); float h = starHash(cell + o), k = starHash(cell + o + 7.3);
    vec2 d = at - o - 0.5 - 0.42 * (vec2(h, k) - 0.5); float r = 0.24 + 0.2 * k, l = length(d);
    float s = 1.0 - smoothstep(r * 0.25, r, l);
    if (s > best.x) best = vec4(s, d / max(l, 1e-3) * -step(r * 0.25, l), h);
  }
  return best;
}`;
const COLOUR_GLSL = /* glsl */ `
  float starNear = 1.0 - smoothstep(0.8, 2.4, length(vViewPosition));
  vec4 mottle = surfaceNoise(vWPos * 95.0 + vSkin.z), grain = surfaceNoise(vWPos * 420.0);
  vec4 spine = starSpines(vMetres + vSkin.z * 0.13, 0.0036);
  float rows = max(1.0 - smoothstep(0.05, 0.3, vSkin.x), smoothstep(0.55, 0.85, vSkin.x));
  float shown = spine.x * step(0.75 - 0.5 * rows, spine.w);
  diffuseColor.rgb *= 0.59 + 0.28 * mottle.x + 0.12 * (grain.x - 0.5) * starNear;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.2, 0.11), shown * mix(0.12, 0.42, starNear));
  diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.75, 1.0, vSkin.x);
  float starSolid = step(0.99, vColor.a);
  diffuseColor.rgb *= starSolid;
  diffuseColor.a = starSolid > 0.0 ? 1.0 : vColor.a * vColor.a / ${SHADE.toFixed(2)};`;
const NORMAL_GLSL = /* glsl */ `
  normal = tiltNormal(normal, (mottle.yzw * 95.0 * 0.001 + grain.yzw * 420.0 * 0.0001) * starNear * starSolid);
  if (shown * starSolid > 0.0) {
    vec2 slope = spine.yz * 0.5 * starNear * step(0.02, spine.x) * (1.0 - spine.x);
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), rx = cross(sy, normal), ry = cross(normal, sx);
    float area = dot(sx, rx);
    normal = normalize(abs(area) * normal - sign(area) * (dot(slope, dFdx(vMetres)) * rx + dot(slope, dFdy(vMetres)) * ry));
  }`;

export function starfish(): SceneModule {
  return {
    name: 'starfish',
    setup({ camera, waterize }) {
      const packs: Object3D[] = [];
      const groups: ReturnType<typeof createDetailGroup>[] = [];
      const material = new MeshStandardMaterial({
        vertexColors: true,
        transparent: true,
        roughness: 0.72,
        metalness: 0,
      });
      waterize(material);
      extendMaterial(material, 'starfish', (shader) => {
        shader.vertexShader = editShader(shader.vertexShader, [
          [
            'void main() {',
            'attribute vec3 skin; varying vec3 vSkin; varying vec2 vMetres; void main() { vSkin = skin; vMetres = uv;',
          ],
        ]);
        shader.fragmentShader = editShader(shader.fragmentShader, [
          [
            'void main() {',
            `varying vec3 vSkin; varying vec2 vMetres; ${SURFACE_NOISE_GLSL}\n${SKIN_GLSL}\nvoid main() {`,
          ],
          [
            '#include <color_fragment>',
            `#include <color_fragment>\n${COLOUR_GLSL}`,
          ],
          [
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>\n${NORMAL_GLSL}`,
          ],
        ]);
      });
      return {
        prepare(pack, kind) {
          if (kind === 'pack') packs.push(pack);
        },
        // Once everything a starfish can lie on is there.
        ready() {
          const supports: Mesh[] = [];
          const stars: Mesh[] = [];
          for (const pack of packs)
            pack.traverse((object) => {
              const mesh = object as Mesh;
              if (!mesh.isMesh) return;
              if (mesh.name.startsWith('VEG_Starfish')) stars.push(mesh);
              else if (SUPPORT.test(mesh.name)) supports.push(mesh);
            });
          let seed = 0;
          for (const mesh of stars) {
            mesh.updateWorldMatrix(true, false);
            const home = mesh.matrixWorld.clone().invert();
            const parts = splitParts(mesh).map(({ points, normals }) => {
              seed++;
              const centre = new Vector3();
              const up = new Vector3();
              for (const point of points) centre.add(point);
              for (const normal of normals) up.add(normal);
              centre.divideScalar(points.length);
              const size =
                2 *
                Math.max(...points.map((point) => point.distanceTo(centre)));
              const support = trianglesNear(supports, centre, size * 0.9);
              const star = plan({ centre, up, size }, support, seed);
              support.geometry.dispose();
              return {
                centre: star.centre,
                levels: LEVELS.map(({ from, rows, columns }) => ({
                  from,
                  geometry: starGeometry(star, rows, columns).applyMatrix4(
                    home,
                  ),
                })),
              };
            });
            const group = createDetailGroup(parts);
            groups.push(group);
            mesh.geometry.dispose();
            mesh.geometry = group.geometry;
            mesh.material = material;
          }
          packs.length = 0;
        },
        update() {
          for (const group of groups) group.update(camera.position);
        },
        dispose() {
          for (const { geometry } of groups) geometry.dispose();
          material.dispose();
        },
      };
    },
  };
}
