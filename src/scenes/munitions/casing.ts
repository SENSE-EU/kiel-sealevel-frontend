import {
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Raycaster,
  Vector3,
  type BufferGeometry,
  type Intersection,
  type Object3D,
} from 'three';
import { disposeObject } from '@/engine/disposeObject';
import type { SceneModule } from '@/engine/underwater/definition';
import { editShader, extendMaterial } from '@/engine/underwater/modules/morph';
import { SURFACE_NOISE_GLSL } from '@/engine/underwater/modules/surfaceNoise';
import { trianglesNear } from '@/engine/underwater/modules/trianglesNear';
import { casingGeometry, FAR, MIDDLE, NEAR, PART } from './casingShape';

/** The model's size: its units are this many metres. */
const SCALE = 0.1905;

// Steel after eighty years in the Baltic: a dark crust that lifts off in layers, orange and maroon rust under it,
// olive film and silt on top, sand rubbed up from the sea floor. The filling is cast explosive: ochre, cracked.
const ALBEDO_GLSL = /* glsl */ `
  float cDark = vCasing.x, cTorn = vCasing.y, cPart = floor(vCasing.z + 0.5), cHeight = vCasing.w;
  vec3 cq = vWPos * ${(1 / SCALE).toFixed(3)};
  vec3 cUp = inverseTransformDirection(normalize(vNormal), viewMatrix);
  float cClose = 1.0 - smoothstep(1.0, 3.2, distance(vWPos, cameraPosition));
  vec4 n1 = surfaceNoise(cq * 2.6 + 3.7), n2 = surfaceNoise(cq * 8.3), n3 = surfaceNoise(cq * 25.0);
  vec4 n4 = cClose > 0.0 ? surfaceNoise(cq * 78.0) : vec4(0.5, 0.0, 0.0, 0.0);
  vec4 n5 = cClose > 0.0 ? surfaceNoise(cq * 210.0) : vec4(0.5, 0.0, 0.0, 0.0);
  n4 = mix(vec4(0.5, 0.0, 0.0, 0.0), n4, cClose); n5 = mix(vec4(0.5, 0.0, 0.0, 0.0), n5, cClose);
  vec3 cSlope = vec3(0.0);
  float cRough = 0.86;
  vec3 cCol;
  if (cPart < 2.5) {
    // Layers of rust: where the height field passes a step, a scab of crust ends.
    float scab = 0.14 * n1.x + 0.34 * n2.x + 0.32 * n3.x + 0.20 * n4.x;
    vec3 scabSlope = 0.34 * 8.3 * n2.yzw + 0.32 * 25.0 * n3.yzw + 0.20 * 78.0 * n4.yzw;
    float inside = step(0.5, cPart) * (1.0 - step(1.5, cPart));
    float low = smoothstep(0.405, 0.45, scab), high = smoothstep(0.55, 0.585, scab);
    float grain = 0.62 + 0.76 * (0.6 * n4.x + 0.4 * n5.x);
    float warm = smoothstep(0.25, 0.75, n1.x + 0.5 * (n3.x - 0.5));
    vec3 rust = mix(vec3(0.085, 0.032, 0.020), vec3(0.265, 0.098, 0.026), smoothstep(0.30, 0.42, scab + 0.10 * (warm - 0.5)));
    vec3 crust = mix(vec3(0.034, 0.021, 0.015), vec3(0.088, 0.046, 0.024), smoothstep(0.35, 0.65, n3.x * 0.6 + n4.x * 0.4));
    vec3 scale = mix(vec3(0.062, 0.046, 0.036), vec3(0.120, 0.064, 0.032), warm);
    cCol = rust * (1.0 - 0.55 * smoothstep(0.36, 0.41, scab) * (1.0 - low));
    cCol = mix(cCol, crust * (1.0 - 0.4 * smoothstep(0.50, 0.555, scab) * (1.0 - high)), low * 0.94);
    cCol = mix(cCol, scale, high);
    // Rust running down the sides.
    float runs = surfaceNoise(vec3(cq.x * 13.0, cq.y * 2.6, cq.z * 13.0)).x;
    cCol = mix(cCol, vec3(0.215, 0.080, 0.024), smoothstep(0.5, 0.85, runs * 0.75 + n4.x * 0.25) * (1.0 - abs(cUp.y)) * 0.6);
    // The torn edges have less crust: brighter rust over bare, dark metal.
    vec3 bare = mix(vec3(0.215, 0.080, 0.025), vec3(0.075, 0.052, 0.042), smoothstep(0.42, 0.62, n3.x * 0.6 + n4.x * 0.4));
    cCol = mix(cCol, bare, cTorn * (1.0 - inside * 0.35) * 0.75);
    cCol *= grain;
    float steps = 60.0 * (low * (1.0 - low) * 0.024 + high * (1.0 - high) * 0.02);
    cSlope = scabSlope * steps * 0.2 + n4.yzw * 78.0 * 0.0016 + n5.yzw * 210.0 * 0.00045 + n3.yzw * 25.0 * 0.003;
    // Copper of the band shows green where it isn't overgrown.
    if (cPart > 1.5) {
      float patina = smoothstep(0.4, 0.62, n2.x * 0.6 + n3.x * 0.4);
      cCol = mix(cCol, mix(vec3(0.07, 0.135, 0.095), vec3(0.15, 0.10, 0.055), patina) * grain, 0.8);
      cSlope *= 0.4;
    }
    if (inside > 0.5) cCol = mix(cCol, vec3(0.055, 0.028, 0.016) * grain, 0.6);
    // What grows and settles on it: film where light falls, pale crusts, silt in the hollows.
    float lit = (1.0 - inside) * (1.0 - 0.7 * cTorn);
    float film = smoothstep(0.25, 0.95, cUp.y + 0.9 * (n2.x - 0.5) + 0.5 * (n1.x - 0.5)) * lit;
    cCol = mix(cCol, vec3(0.112, 0.098, 0.047) * (0.5 + 1.0 * n4.x), film * (0.25 + 0.5 * smoothstep(0.35, 0.65, n3.x * 0.5 + n4.x * 0.5)));
    float crustose = smoothstep(0.66, 0.72, 0.52 * surfaceNoise(cq * 5.2 + 41.0).x + 0.26 * n2.x + 0.2 * n3.x + 0.12 * n4.x) * lit;
    cCol = mix(cCol, mix(vec3(0.27, 0.225, 0.15), vec3(0.20, 0.095, 0.075), step(0.5, n1.x)) * (0.72 + 0.5 * n4.x), crustose * 0.72);
    cRough = mix(0.82, 0.95, max(film, crustose)) - 0.2 * high * (1.0 - film);
  } else if (cPart < 3.5) {
    cCol = vec3(0.36, 0.33, 0.25) * (0.62 + 0.5 * n3.x + 0.2 * n4.x);
    cSlope = n4.yzw * 78.0 * 0.0014;
  } else {
    // Ochre with paler, sugary breaks; fine cracks; a brown skin where the water has been at it.
    float skin = smoothstep(0.42, 0.62, 0.4 * n1.x + 0.35 * n2.x + 0.25 * n3.x);
    cCol = mix(vec3(0.60, 0.345, 0.062), vec3(0.27, 0.128, 0.030), skin);
    cCol = mix(cCol, vec3(0.74, 0.53, 0.17), smoothstep(0.58, 0.74, n3.x * 0.6 + n4.x * 0.4) * (1.0 - skin) * 0.7);
    float vein = 1.0 - smoothstep(0.0, 0.03, abs(n2.x - 0.5)), fine = 1.0 - smoothstep(0.0, 0.055, abs(n3.x - 0.52));
    cCol *= (1.0 - 0.72 * vein) * (1.0 - 0.38 * fine) * (0.62 + 0.5 * n4.x + 0.26 * n5.x);
    cCol = mix(cCol, vec3(0.05, 0.028, 0.012), cTorn * 0.85);
    cSlope = n4.yzw * 78.0 * 0.0042 + n5.yzw * 210.0 * 0.0010 + n3.yzw * 25.0 * 0.011 + sign(n2.x - 0.5) * n2.yzw * 8.3 * 0.05 * vein + sign(n3.x - 0.52) * n3.yzw * 25.0 * 0.012 * fine;
    cRough = 0.7;
  }
  // Sand and silt where it lies in the sea floor, and little light down there.
  float sandy = 1.0 - smoothstep(0.0, 0.13, cHeight + 0.16 * (n2.x - 0.5) + 0.07 * (n3.x - 0.5));
  cCol = mix(cCol, vec3(0.115, 0.100, 0.062) * (0.7 + 0.6 * n4.x), sandy * 0.7);
  cCol *= 0.5 + 0.5 * smoothstep(-0.03, 0.12, cHeight);
  diffuseColor.rgb = cCol * (1.0 - 0.93 * cDark);`;

function createMaterial(
  waterize: (material: MeshStandardMaterial) => void,
): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 1, metalness: 0 });
  waterize(material);
  extendMaterial(material, 'casing', (shader) => {
    shader.vertexShader = editShader(shader.vertexShader, [
      [
        'void main() {',
        'attribute vec4 casing; varying vec4 vCasing; void main() { vCasing = casing;',
      ],
    ]);
    shader.fragmentShader = editShader(shader.fragmentShader, [
      [
        'void main() {',
        `varying vec4 vCasing;\n${SURFACE_NOISE_GLSL}\nvoid main() {`,
      ],
      [
        '#include <color_fragment>',
        `#include <color_fragment>\n${ALBEDO_GLSL}`,
      ],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;'],
      [
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = tiltNormal(normal, cSlope);`,
      ],
      // The glow of a selected hotspot is for the casing, not for crumbs beside it, and stays out of its mouth.
      [
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance *= (1.0 - cDark) * (1.0 - step(${(PART.rubble - 0.5).toFixed(1)}, cPart));`,
      ],
    ]);
  });
  return material;
}

/** The height (up, in the casing's space) of the sea floor round the casing, from a grid of samples. */
function floorAround(casing: Mesh, root: Object3D) {
  const ground: Mesh[] = [];
  root.traverse((object) => {
    if (
      (object as Mesh).isMesh &&
      /^ENV_(Seabed_c|PileMound)/.test(object.name)
    )
      ground.push(object as Mesh);
  });
  const near = trianglesNear(
    ground,
    new Vector3().setFromMatrixPosition(casing.matrixWorld),
    4 * SCALE,
  );
  const ray = new Raycaster();
  const down = new Vector3(0, 0, 1).transformDirection(casing.matrixWorld);
  const [columns, rows] = [7, 11];
  const [x0, y0, width, depth] = [-0.9, -1.1, 1.8, 3.4];
  const heights = Array.from({ length: columns * rows }, (_, i) => {
    const from = new Vector3(
      x0 + ((i % columns) / (columns - 1)) * width,
      y0 + (Math.floor(i / columns) / (rows - 1)) * depth,
      -3,
    ).applyMatrix4(casing.matrixWorld);
    ray.set(from, down);
    const hit = ray.intersectObject(near, false)[0];
    return hit ? 3 - hit.distance / SCALE : 0;
  });
  return (x: number, y: number) => {
    const u = Math.min(
      columns - 1.001,
      Math.max(0, ((x - x0) / width) * (columns - 1)),
    );
    const v = Math.min(
      rows - 1.001,
      Math.max(0, ((y - y0) / depth) * (rows - 1)),
    );
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const at = (di: number, dj: number) =>
      heights[(j + dj) * columns + i + di]!;
    const [s, t] = [u - i, v - j];
    return (
      (at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) +
      (at(0, 1) * (1 - s) + at(1, 1) * s) * t
    );
  };
}

/** From how far away (m) the casing visitors can go up to needs less detail. */
const MIDDLE_FROM = 3;
/** Mussels this near the tube's axis (in its units) grow on it. */
const ON_CASING = 0.62;
/** On the casing visitors go up to they are smaller than the package says, and only two in three: its shape comes first. */
const MUSSEL_SIZE = 0.62;
const LEAVE_OUT_EVERY = 3;
/** A mussel stands up from the steel at least this much (radians). */
const LEAST_RISE = 0.3;

/**
 * The burst casings, built here in place of the 3D team's model: the one hotspot 2 is about, and simpler copies
 * where the pile has the same model. The package says where they lie; mussels move onto the new steel.
 * Made afresh for every visit, because it keeps the casings it finds.
 */

export function casing(name: string): SceneModule {
  return {
    name: 'casing',
    setup({ camera, waterize }) {
      const material = createMaterial(waterize);
      const geometries: BufferGeometry[] = [];
      /** Where each casing lies, with a mesh of its shape to find its surface with. */
      const placed: { matrix: Matrix4; inverse: Matrix4; surface: Mesh }[] = [];
      const place = (matrix: Matrix4, geometry: BufferGeometry) =>
        placed.push({
          matrix,
          inverse: matrix.clone().invert(),
          surface: new Mesh(geometry),
        });
      const ray = new Raycaster();
      let mussels = 0;
      let hero: {
        mesh: Mesh;
        centre: Vector3;
        levels: BufferGeometry[];
      } | null = null;
      return {
        prepare(pack, kind) {
          const model = pack.getObjectByName(name) as Mesh | undefined;
          if (kind === 'detail' || !model?.isMesh) return;
          pack.updateMatrixWorld(true);
          const old = model.geometry;
          old.computeBoundingBox();
          const copies: InstancedMesh[] = [];
          pack.traverse((object) => {
            if (object instanceof InstancedMesh && object.geometry === old)
              copies.push(object);
          });
          disposeObject(new Mesh(old, model.material));

          const floor = floorAround(model, pack);
          const levels = [NEAR, MIDDLE].map((detail) => {
            const geometry = casingGeometry(detail, floor);
            // The camera frames the hotspot by its box: keep the model's.
            geometry.boundingBox = old.boundingBox!.clone();
            return geometry;
          });
          hero = {
            mesh: model,
            centre: new Vector3().setFromMatrixPosition(model.matrixWorld),
            levels,
          };
          const near = levels[0]!;
          model.geometry = near;
          model.material = material;
          geometries.push(...levels);
          place(model.matrixWorld.clone(), near);
          if (!copies.length) return;
          const far = casingGeometry(FAR);
          geometries.push(far);
          for (const copy of copies) {
            copy.geometry = far;
            copy.material = material;
            copy.computeBoundingSphere();
            for (let i = 0; i < copy.count; i++) {
              const matrix = new Matrix4();
              copy.getMatrixAt(i, matrix);
              place(matrix.premultiply(copy.matrixWorld), far);
            }
          }
        },
        settle(placement) {
          const at = new Vector3().setFromMatrixPosition(placement);
          for (const { matrix, inverse, surface } of placed) {
            const local = at.clone().applyMatrix4(inverse);
            const out = new Vector3(local.x, 0, local.z);
            const away = out.length();
            if (away > ON_CASING || Math.abs(local.y) > 0.95) continue;
            out.divideScalar(away || 1);
            // Back from the ragged mouth until there is steel under it.
            let hit: Intersection | undefined;
            for (let { y } = local; y > local.y - 0.4 && !hit; y -= 0.03) {
              ray.set(
                out.clone().multiplyScalar(1.2).setY(y),
                out.clone().negate(),
              );
              const [first] = ray.intersectObject(surface, false);
              if (first && Math.hypot(first.point.x, first.point.z) > 0.38)
                hit = first;
            }
            if (!hit) continue;
            const onHero = surface.geometry === hero?.levels[0];
            if (onHero && ++mussels % LEAVE_OUT_EVERY === 0) return false;
            // Its foot goes just into the steel, and it leans the way the steel does there, never into it.
            const normal = hit.normal!.clone().transformDirection(matrix);
            const lean = new Quaternion().setFromUnitVectors(
              out.transformDirection(matrix),
              normal,
            );
            const grows = new Vector3()
              .setFromMatrixColumn(placement, 0)
              .normalize()
              .applyQuaternion(lean);
            const rise = Math.asin(grows.dot(normal));
            if (rise < LEAST_RISE)
              lean.premultiply(
                new Quaternion().setFromAxisAngle(
                  new Vector3().crossVectors(grows, normal).normalize(),
                  LEAST_RISE - rise,
                ),
              );
            placement
              .premultiply(new Matrix4().makeRotationFromQuaternion(lean))
              .setPosition(
                hit.point
                  .addScaledVector(hit.normal!, -0.01)
                  .applyMatrix4(matrix),
              );
            if (onHero) placement.scale(new Vector3().setScalar(MUSSEL_SIZE));
            return;
          }
        },
        update() {
          if (!hero) return;
          const far = camera.position.distanceTo(hero.centre) > MIDDLE_FROM;
          hero.mesh.geometry = hero.levels[Number(far)]!;
        },
        dispose() {
          for (const geometry of geometries) geometry.dispose();
          material.dispose();
        },
      };
    },
  };
}
