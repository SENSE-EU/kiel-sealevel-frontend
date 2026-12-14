import {
  BufferAttribute,
  DoubleSide,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type InstancedMesh,
  type MeshStandardMaterial,
} from 'three';
import type {
  SceneModule,
  VegetationRecipe,
} from '@/engine/underwater/definition';

/**
 * The gobies and the herring school of the S1 viewer (25 Nov 2026): instanced fish with a tail wiggle in the
 * vertex shader, a school circling the active chapter and gobies cruising slow loops round their home spot.
 */

const hash = (a: number, b: number) => {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

interface Fish {
  mesh: InstancedMesh;
  base: Matrix4[];
  school: boolean;
}

/** The background school loops round the site on an ellipse at the edge of visibility. */
const SCHOOL = { cx: 0.4, cz: 0.3, a: 3.7, b: 3.0, y: 1.35, speed: 0.38 };

/** Close the gap between the tail lobes on the shipped herring mesh. */
export function closeHerringTail(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!position || !index) return;
  const pick = (min: number, max: number, sign: number) => {
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      if (
        x > min &&
        x < max &&
        Math.abs(position.getZ(i)) < 1e-4 &&
        Math.sign(y) === sign &&
        Math.abs(y) < 0.003
      )
        return i;
    }
    return -1;
  };
  const stem = -0.32 * 0.09;
  const upper = pick(stem - 0.002, stem + 0.002, 1);
  const lower = pick(stem - 0.002, stem + 0.002, -1);
  const forkUpper = pick(stem - 0.0108, stem - 0.0072, 1);
  const forkLower = pick(stem - 0.0108, stem - 0.0072, -1);
  const corners = [upper, forkUpper, forkLower, lower];
  if (corners.includes(-1)) return;

  const xs = position.getX(upper);
  const xe = position.getX(forkUpper);
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    const b = index.getX(i + 1);
    const c = index.getX(i + 2);
    const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    const y = (position.getY(a) + position.getY(b) + position.getY(c)) / 3;
    const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
    if (x > xe && x < xs && Math.abs(y) < 0.0009 && Math.abs(z) < 1e-4) return;
  }

  // Keep separate vertices so the two lobes' opposing normals don't cancel at the join.
  const start = position.count;
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const count = attribute.count + corners.length;
    const ArrayType = attribute.array.constructor as typeof Float32Array;
    const extended = new BufferAttribute(
      new ArrayType(count * attribute.itemSize),
      attribute.itemSize,
      attribute.normalized,
    );
    for (let i = 0; i < count; i++) {
      for (let component = 0; component < attribute.itemSize; component++) {
        const value =
          i >= start && name === 'normal'
            ? Number(component === 2)
            : attribute.getComponent(
                i < start ? i : corners[i - start]!,
                component,
              );
        extended.setComponent(i, component, value);
      }
    }
    geometry.setAttribute(name, extended);
  }
  geometry.setIndex([
    ...index.array,
    start,
    start + 1,
    start + 2,
    start,
    start + 2,
    start + 3,
  ]);
}

/** A side-to-side bend toward the tail, along the fish's length (x). */
const WIGGLE_GLSL = /* glsl */ `
        if (uWiggle > 0.0) {
          float fph = 0.0;
          #ifdef USE_INSTANCING
            fph = float(gl_InstanceID) * 2.39;
          #endif
          float w = clamp((0.18 * uFishLen - position.x) / (0.64 * uFishLen), 0.0, 1.0);
          transformed.z += uWiggle * w * w * sin(uTime * 13.0 - position.x * (4.95 / uFishLen) + fph);
        }`;

const fishes: Fish[] = [];
const p = new Vector3();
const q = new Quaternion();
const s = new Vector3();
const m = new Matrix4();
const yaw = new Quaternion();
const up = new Vector3(0, 1, 0);
const forward = new Vector3();
const offset = new Vector3();

function animateSchool(f: Fish, t: number, school: { cx: number; cz: number }) {
  const w = SCHOOL.speed / ((SCHOOL.a + SCHOOL.b) * 0.5);
  const th = t * w;
  const cx = school.cx + Math.cos(th) * SCHOOL.a;
  const cz = school.cz + Math.sin(th) * SCHOOL.b;
  const heading = Math.atan2(
    -Math.cos(th) * SCHOOL.b,
    -Math.sin(th) * SCHOOL.a,
  );
  const cy = SCHOOL.y + 0.35 * Math.sin(t * 0.13) + 0.15 * Math.sin(t * 0.41);
  f.base.forEach((b, i) => {
    offset.setFromMatrixPosition(b);
    offset.x += 0.08 * Math.sin(t * 0.7 + i * 1.7);
    offset.y += 0.05 * Math.sin(t * 0.9 + i * 2.3);
    offset.z += 0.08 * Math.cos(t * 0.6 + i * 1.1);
    offset.applyAxisAngle(up, heading);
    p.set(cx + offset.x, cy + offset.y, cz + offset.z);
    q.setFromAxisAngle(up, heading + 0.12 * Math.sin(t * 1.3 + i));
    s.setScalar(1.0 + 0.35 * ((i * 0.618) % 1));
    f.mesh.setMatrixAt(i, m.compose(p, q, s));
  });
  f.mesh.instanceMatrix.needsUpdate = true;
}

// Gobies cruise slow loops (Lissajous, 1 : 1.3) round their home spot, 25-55 cm out, slowing now and
// then but never parked, a few cm above the bottom, always facing the way they swim.
function animateGobies(f: Fish, t: number) {
  f.base.forEach((b, i) => {
    b.decompose(p, q, s);
    const R = 0.25 + 0.3 * hash(i, 1);
    const Rz = R * (0.7 + 0.5 * hash(i, 2));
    const w = ((0.15 + 0.08 * hash(i, 3)) / R) * 0.25;
    const ph1 = 6.283 * hash(i, 4);
    const ph2 = 6.283 * hash(i, 5);
    const ph3 = 6.283 * hash(i, 6);
    const g = t * w + (0.85 * Math.sin(t * w * 0.6 + ph3)) / 0.6;
    p.x += R * Math.sin(g + ph1);
    p.z += Rz * Math.sin(1.3 * g + ph2);
    p.y +=
      0.03 + 0.02 * Math.sin(g * 0.9 + ph3) + 0.004 * Math.sin(t * 2.1 + i);
    const dx = R * Math.cos(g + ph1);
    const dz = 1.3 * Rz * Math.cos(1.3 * g + ph2);
    forward.set(1, 0, 0).applyQuaternion(q);
    const baseHeading = Math.atan2(-forward.z, forward.x);
    q.premultiply(yaw.setFromAxisAngle(up, Math.atan2(-dz, dx) - baseHeading));
    f.mesh.setMatrixAt(i, m.compose(p, q, s));
  });
  f.mesh.instanceMatrix.needsUpdate = true;
}

function animateFish(school: { cx: number; cz: number }, t: number) {
  for (const f of fishes)
    if (f.school) animateSchool(f, t, school);
    else if (f.mesh.visible) animateGobies(f, t);
}

/** Fish are neither plume-tinted nor sonar-mapped. */
const FISH_DATA = { plumeK: 0, scanK: 0 };

/** `oneBatch`: the school swims wherever the active chapter is, so it is never split by chapter. */
function fishRecipe(match: RegExp, oneBatch: boolean): VegetationRecipe {
  return {
    match,
    castShadow: false,
    oneBatch,
    material(prototype, sway, waterize, data) {
      const fauna = data.fauna?.[prototype.name];
      if (fauna?.school) closeHerringTail(prototype.geometry);
      const material = (prototype.material as MeshStandardMaterial).clone();
      material.side = DoubleSide;
      if (fauna?.school) {
        // Silver flanks glint as they turn.
        material.metalness = 0.7;
        material.roughness = 0.22;
        material.envMapIntensity = 2.6;
      }
      Object.assign(material.userData, FISH_DATA, {
        wiggle: fauna?.school ? 0.006 : 0.0035,
        fishLength: fauna?.length ?? 0.055,
      });
      waterize(material, { sway });
      return material;
    },
    instanced(mesh, { name, matrices, data }) {
      mesh.frustumCulled = false;
      fishes.push({
        mesh,
        base: matrices,
        school: !!data.fauna?.[name]?.school,
      });
    },
  };
}

export const fish: SceneModule = {
  name: 'fish',
  shader: {
    vertex: WIGGLE_GLSL,
    perMaterial: {
      uWiggle: (_options, data) => data.wiggle ?? 0,
      uFishLen: (_options, data) => data.fishLength ?? 0.055,
    },
  },
  vegetation: [
    fishRecipe(/^FAUNA_Herring/, true),
    fishRecipe(/^FAUNA_Goby/, false),
  ],
  setup() {
    fishes.length = 0;
    const school = { cx: SCHOOL.cx, cz: SCHOOL.cz };
    return {
      update: (seconds) => animateFish(school, seconds),
      setStage(centre) {
        school.cx = SCHOOL.cx + centre.x;
        school.cz = SCHOOL.cz + centre.z;
      },
      dispose() {
        fishes.length = 0;
      },
    };
  },
};
