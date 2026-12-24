import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshLambertMaterial,
  Sphere,
  Vector3,
  Vector4,
  type Frustum,
  type Material,
} from 'three';
import type { ModuleContext } from '@/engine/underwater/definition';
import { levelFor, trianglesPerClump, type Detail } from './detail';

/**
 * Seagrass drawn blade by blade. Every clump shares one small geometry per detail level, and the vertex shader
 * gives each blade its own length, lean and tint, so no two clumps look alike.
 *
 * Detail never pops. Before a clump reaches a switch, blades the next level lacks have shrunk to nothing (the
 * rest widen to make up for them) and vertices it lacks have moved onto its straighter edges, so the two
 * levels draw the same picture at the moment they change over.
 */

/** Numbers per clump: root position and height, all in metres. */
export const CLUMP_STRIDE = 4;
const MAX_LEVELS = 4;
/** Stands in for the switches a set with fewer levels doesn't have. */
const NEVER = 99;
/** Crowds a blade's rows toward its tip: it is straight at the base, and ends as a ribbon, not a spike. */
const TIP = 1.6;
const share = (row: number, segments: number) =>
  1 - (1 - row / segments) ** TIP;

/**
 * The blades of one clump at one level. Attributes carry what the shader needs instead of a shape: `position`
 * is (side, share of the blade's length, blade number). `normal` tells a vertex the next level lacks which two
 * it sits between, and the distance by which it must have moved onto the line joining them; zero for the rest.
 * (Three.js shades geometry without a `normal` attribute flat, so the neighbours travel under that name.)
 */
export function createTuft(
  blades: number,
  segments: number,
  nextSwitch: number,
): BufferGeometry {
  const position: number[] = [];
  const neighbours: number[] = [];
  const index: number[] = [];
  for (let blade = 0; blade < blades; blade++) {
    const first = position.length / 3;
    for (let s = 0; s < segments; s++) {
      const t = share(s, segments);
      position.push(-1, t, blade, 1, t, blade);
      const between =
        nextSwitch > 0 && s % 2 === 1
          ? [share(s - 1, segments), share(s + 1, segments), nextSwitch]
          : [0, 0, 0];
      neighbours.push(...between, ...between);
    }
    position.push(0, 1, blade);
    neighbours.push(0, 0, 0);
    for (let s = 0; s < segments - 1; s++) {
      const a = first + s * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const last = first + (segments - 1) * 2;
    index.push(last, last + 1, last + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(position), 3),
  );
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array(neighbours), 3),
  );
  geometry.setIndex(index);
  return geometry;
}

export const BLADE_VERTEX_GLSL = /* glsl */ `
attribute vec4 clump;            // root position, height
uniform vec4 uBlades;            // blades per clump at each level
uniform vec3 uSwitches;          // where each next level starts, metres
uniform float uScale;            // pulls the switches in when a view is heavy
uniform float uPixel;            // height of one pixel, one metre away
uniform float uSpread, uMotion;
varying vec3 vBlade;             // side, share of the length, height above the root
varying vec3 vTint;

vec3 bPosition, bNormal, bRoot;
float bLength, bLean;
vec2 bHeading;

vec3 bladeHash(float n) {
  return fract(sin(vec3(n, n + 1.7, n + 4.1)) * vec3(43758.5453, 22578.1459, 19642.3490));
}

// Centre line (xyz) and half width (w) at a share of the blade's length.
vec4 bladeCurve(float t, float width) {
  float reach = bLength * bLean * t * t * (0.85 + 0.35 * t);
  vec3 p = bRoot + vec3(bHeading.x * reach, bLength * (t - 0.42 * bLean * bLean * t * t * t), bHeading.y * reach);
  return vec4(p, t >= 0.999 ? 0.0 : width * (1.0 - 0.45 * t * t));
}

vec3 bladeNormal(vec3 side, float t) {
  vec3 along = normalize(vec3(bHeading.x * bLean * 2.0 * t, 1.0, bHeading.y * bLean * 2.0 * t));
  vec3 n = normalize(cross(side, along));
  // Upward, passing through straight up: a swaying blade would flash if its normal flipped over.
  n *= clamp(n.y * 6.0, -1.0, 1.0);
  return normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.45));
}

void growBlade() {
  float t = position.y, id = position.z;
  float dh = distance(cameraPosition.xz, clump.xz);
  float far = dh / uScale;
  float keep = uBlades.x;
  keep = mix(keep, uBlades.y, smoothstep(uSwitches.x * 0.65, uSwitches.x, far));
  keep = mix(keep, uBlades.z, smoothstep(uSwitches.y * 0.65, uSwitches.y, far));
  keep = mix(keep, uBlades.w, smoothstep(uSwitches.z * 0.65, uSwitches.z, far));
  float alive = clamp(keep - id, 0.0, 1.0);
  vBlade = vec3(position.x, t, 0.0);
  vTint = vec3(0.0);
  bPosition = clump.xyz;
  bNormal = vec3(0.0, 1.0, 0.0);
  if (alive <= 0.0) return;

  float seed = fract(sin(dot(clump.xz, vec2(12.9898, 78.233))) * 4375.85453) * 91.0;
  vec3 r = bladeHash(seed + id * 3.17), q = bladeHash(seed * 1.3 + id * 7.91 + 5.0);
  bLength = clump.w * mix(0.4, 1.2, pow(r.x, 0.8));

  // Each blade leans its own way, all of them a little down-current, and slow waves cross the meadow.
  vec2 current = vec2(0.93, -0.36);
  float angle = 6.2831 * r.y;
  float along = dot(clump.xz, current), across = dot(clump.xz, vec2(0.36, 0.93));
  float wave = 0.36 * sin(uTime * 0.7 - along * 0.95 + 0.6 * sin(across * 0.55 + uTime * 0.11))
             + 0.14 * sin(uTime * 0.43 - along * 0.4 + across * 0.5);
  vec2 lean = vec2(cos(angle), sin(angle)) * mix(0.08, 0.34, r.z * r.z);
  lean += current * (0.2 + 0.16 * wave * uMotion + 0.10 * q.x);
  lean += 0.035 * uMotion * vec2(sin(uTime * 1.3 + seed + id), cos(uTime * 1.0 + seed * 2.0 + id));
  bLean = length(lean);
  bHeading = lean / max(bLean, 1e-3);
  float spin = angle * 3.0 + q.y;
  bRoot = clump.xyz + vec3(cos(spin) * sqrt(q.z) * uSpread, -0.01, sin(spin) * sqrt(q.z) * uSpread);

  // A blade thins to nothing as it comes near the lens: how close does the line it leans along pass?
  vec2 toCamera = cameraPosition.xz - bRoot.xz;
  float reach = 1.2 * bLength * bLean;
  float aside = distance(toCamera, bHeading * clamp(dot(toCamera, bHeading), 0.0, reach));
  float above = max(cameraPosition.y - bRoot.y - bLength, 0.0);
  alive *= smoothstep(0.45, 1.0, length(vec2(aside, above)));

  vec3 middle = bRoot + vec3(0.0, bLength * 0.5, 0.0);
  float d = distance(cameraPosition, middle);
  // Fewer blades further out are wider ones, and none is thinner than a pixel, so far grass doesn't sparkle.
  // Young, short plants have narrow blades.
  float width = mix(0.0026, 0.0046, q.y) * mix(0.45, 1.0, smoothstep(0.15, 0.5, clump.w)) * mix(1.0, sqrt(uBlades.x / keep), 0.8);
  width = max(width, 0.55 * uPixel * d) * alive;

  vec4 c = bladeCurve(t, width);
  float morph = normal.z > 0.0 ? smoothstep(normal.z * 0.65, normal.z, far) : 0.0;
  if (morph > 0.0) c = mix(c, 0.5 * (bladeCurve(normal.x, width) + bladeCurve(normal.y, width)), morph);

  // Near blades are twisted ribbons; further away they turn to face the camera, and so does one seen edge-on,
  // where the way it turns changes over.
  vec3 up = normalize(vec3(bHeading.x * bLean, 1.0, bHeading.y * bLean));
  float twist = 6.2831 * q.x;
  vec3 own = normalize(cross(up, vec3(cos(twist), 0.15, sin(twist))));
  vec3 facing = normalize(cross(up, normalize(cameraPosition - middle)));
  float open = dot(own, facing);
  own *= sign(open + 1e-4);
  float turn = mix(1.0, 0.15 + 0.85 * smoothstep(1.5, 6.0, d), smoothstep(0.0, 0.5, abs(open)));
  vec3 side = normalize(mix(own, facing, turn));

  bPosition = c.xyz + side * position.x * c.w;
  bNormal = bladeNormal(side, t);
  if (morph > 0.0) bNormal = mix(bNormal, 0.5 * (bladeNormal(side, normal.x) + bladeNormal(side, normal.y)), morph);
  float height = c.y - bRoot.y;
  vBlade = vec3(position.x, height / max(bLength, 1e-3), height);
  vTint = vec3(q.z, fract(seed), r.z);
}`;

// Dark at the sediment, yellow-green toward the light, some tips browned by epiphytes; the midrib and specks
// only show close up. Far clumps darken into one soft mass.
const BLADE_COLOUR_GLSL = /* glsl */ `{
  float high = vBlade.z / 0.68;
  vec3 c = mix(vec3(0.012, 0.026, 0.008), vec3(0.034, 0.074, 0.015), smoothstep(0.0, 0.45, high));
  c = mix(c, vec3(0.092, 0.150, 0.034), smoothstep(0.4, 1.0, high) * (0.45 + 0.55 * vTint.z));
  c = mix(c, vec3(0.12, 0.088, 0.028), smoothstep(0.72, 1.0, vBlade.y) * step(0.6, vTint.x) * 0.8);
  c *= (0.75 + 0.5 * vTint.y) * (0.8 + 0.5 * vnoise(vWPos.xz * 0.8));
  float away = distance(cameraPosition, vWPos);
  float close = 1.0 - smoothstep(0.9, 2.6, away);
  if (close > 0.0) {
    c *= 1.0 + close * (0.16 * abs(vBlade.x) - 0.24 * exp(-22.0 * vBlade.x * vBlade.x));
    float specks = vnoise(vec2(vBlade.x * 1.6 + vTint.x * 57.0, vBlade.z * 190.0));
    c = mix(c, vec3(0.11, 0.10, 0.05), close * 0.45 * smoothstep(0.66, 0.86, specks) * smoothstep(0.35, 0.9, vBlade.y));
  }
  c *= mix(1.0, 0.5, smoothstep(5.0, 10.0, away));
  diffuseColor.rgb = c;
}`;

export interface BladeUniforms {
  /** Height of one pixel, one metre away. */
  uPixel: { value: number };
  uScale: { value: number };
  /** 1, or close to 0 to hold the grass nearly still. */
  uMotion: { value: number };
}

/** The shared material of one set of clumps. Lambert: wet blades this thin show no highlight worth its cost. */
export function createBladeMaterial(
  waterize: ModuleContext['waterize'],
  shared: BladeUniforms,
  detail: Detail,
  spread: number,
): MeshLambertMaterial {
  const { blades, switches } = detail;
  const uniforms = {
    ...shared,
    uSpread: { value: spread },
    uBlades: {
      value: new Vector4(
        ...Array.from(
          { length: MAX_LEVELS },
          (_, i) => blades[i] ?? blades.at(-1)!,
        ),
      ),
    },
    uSwitches: {
      value: new Vector3(
        ...Array.from(
          { length: MAX_LEVELS - 1 },
          (_, i) => switches[i] ?? NEVER,
        ),
      ),
    },
  };
  const material = new MeshLambertMaterial({ side: DoubleSide });
  waterize(material);
  const water = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    water.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    const patch = (
      stage: 'vertexShader' | 'fragmentShader',
      chunk: string,
      code: string,
    ) => {
      if (!shader[stage].includes(chunk))
        console.warn(`[scene] Seagrass: ${chunk} was not found`);
      shader[stage] = shader[stage].replace(chunk, code);
    };
    patch(
      'vertexShader',
      'void main() {',
      `${BLADE_VERTEX_GLSL}\nvoid main() {\n  growBlade();`,
    );
    patch(
      'vertexShader',
      '#include <beginnormal_vertex>',
      'vec3 objectNormal = bNormal;',
    );
    patch(
      'vertexShader',
      '#include <begin_vertex>',
      'vec3 transformed = bPosition;',
    );
    patch(
      'fragmentShader',
      'void main() {',
      'varying vec3 vBlade, vTint;\nvoid main() {',
    );
    patch('fragmentShader', '#include <color_fragment>', BLADE_COLOUR_GLSL);
    // Both sides are lit from above, so blades seen from behind don't turn black.
    patch(
      'fragmentShader',
      '#include <normal_fragment_begin>',
      'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;',
    );
  };
  const waterKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () =>
    `${waterKey.call(material)}|seagrass-blades`;
  return material;
}

/**
 * A set of clumps and the meshes that draw them, one per detail level. Every frame each clump in view goes to
 * the level its own distance asks for, so no triangle is spent on grass behind the camera or detailed for a
 * neighbour's sake, and the whole meadow is a handful of draw calls.
 */
export function createBladeField(
  name: string,
  clumps: Float32Array,
  detail: Detail,
  material: Material,
) {
  const count = clumps.length / CLUMP_STRIDE;
  const { switches } = detail;
  const cost = detail.blades.map((blades, i) =>
    trianglesPerClump(blades, detail.segments[i]!),
  );
  const meshes = detail.blades.map((blades, level) => {
    const tuft = createTuft(
      blades,
      detail.segments[level]!,
      switches[level] ?? 0,
    );
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(tuft.index);
    geometry.setAttribute('position', tuft.getAttribute('position'));
    geometry.setAttribute('normal', tuft.getAttribute('normal'));
    const drawn = new InstancedBufferAttribute(
      new Float32Array(clumps.length),
      CLUMP_STRIDE,
    );
    drawn.setUsage(DynamicDrawUsage);
    geometry.setAttribute('clump', drawn);
    geometry.instanceCount = 0;
    const mesh = new Mesh(geometry, material);
    mesh.name = `${name}:${level}`;
    mesh.receiveShadow = true;
    // Clumps are culled one by one below, and the vertices hold no positions to pick against.
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    // Nearest first and before the sea floor, whose costly shader then skips every pixel the grass covers.
    mesh.renderOrder = level - MAX_LEVELS;
    // Read by scripts/scene-triangles.ts, which checks that switching level can't be seen.
    mesh.userData = {
      from: switches[level - 1] ?? 0,
      next: switches[level] ?? NEVER,
      scale: 1,
    };
    return mesh;
  });

  const sphere = new Sphere();
  const seen = new Uint32Array(count);
  const distances = new Float32Array(count);
  let inView = 0;

  return {
    meshes,
    /** Finds the clumps in view and how far away they are. */
    look(frustum: Frustum, eye: Vector3) {
      inView = 0;
      for (let i = 0; i < count; i++) {
        const at = i * CLUMP_STRIDE;
        const height = clumps[at + 3]!;
        sphere.center.set(
          clumps[at]! + 0.25 * height,
          clumps[at + 1]! + 0.5 * height,
          clumps[at + 2]! - 0.1 * height,
        );
        sphere.radius = 0.9 * height + 0.25;
        if (!frustum.intersectsSphere(sphere)) continue;
        seen[inView] = i;
        distances[inView++] = Math.hypot(
          clumps[at]! - eye.x,
          clumps[at + 2]! - eye.z,
        );
      }
    },
    /** What the clumps in view would cost with the switches scaled by `scale`. */
    trianglesAt(scale: number) {
      let triangles = 0;
      for (let i = 0; i < inView; i++)
        triangles += cost[levelFor(distances[i]!, switches, scale)]!;
      return triangles;
    },
    /** Hands every clump in view to the mesh of its level. */
    draw(scale: number) {
      const filled = meshes.map(() => 0);
      for (let i = 0; i < inView; i++) {
        const level = levelFor(distances[i]!, switches, scale);
        const from = seen[i]! * CLUMP_STRIDE;
        const target = meshes[level]!.geometry.getAttribute('clump').array;
        const to = filled[level]!++ * CLUMP_STRIDE;
        for (let k = 0; k < CLUMP_STRIDE; k++)
          target[to + k] = clumps[from + k]!;
      }
      meshes.forEach((mesh, level) => {
        const drawn = mesh.geometry.getAttribute(
          'clump',
        ) as InstancedBufferAttribute;
        mesh.geometry.instanceCount = filled[level]!;
        mesh.userData.scale = scale;
        if (!filled[level]) return;
        drawn.clearUpdateRanges();
        drawn.addUpdateRange(0, filled[level]! * CLUMP_STRIDE);
        drawn.needsUpdate = true;
      });
    },
    dispose() {
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
      }
    },
  };
}

export type BladeField = ReturnType<typeof createBladeField>;
