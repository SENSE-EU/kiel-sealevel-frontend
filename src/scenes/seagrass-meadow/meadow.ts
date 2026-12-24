import {
  ClampToEdgeWrapping,
  DataTexture,
  Frustum,
  LinearFilter,
  MathUtils,
  Matrix4,
  RedFormat,
  Vector3,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import type {
  SceneModule,
  VegetationRecipe,
} from '@/engine/underwater/definition';
import { visibleTriangles } from '@/engine/underwater/triangles';
import {
  CLUMP_STRIDE,
  createBladeField,
  createBladeMaterial,
  type BladeField,
} from './blades';
import { CAP, MEADOW, nextScale, PLANTED } from './detail';

/** The grass stands at 90% of the height of the clumps the 3D team placed. */
const HEIGHT = 0.9;
/** How far blades root from their clump's centre, metres. */
const SPREAD = { meadow: 0.26, planted: 0.05 };
/** How much of the waves is left when the visitor asks for reduced motion. */
const REDUCED_MOTION = 0.15;
/** Loose leaves and shells shrink away over this distance from the camera (m). The stage hides them past it. */
export const LITTER_FADE = [4.2, 6] as const;
/** The meadow floor's shade: a map of how densely the clumps stand, over a square around the origin. */
const FLOOR = { cells: 128, metres: 24, reach: 3, weight: 0.55, falloff: 2.6 };

const FLOOR_GLSL = /* glsl */ `{
  float grass = texture(uMeadowDensity, vWPos.xz / ${FLOOR.metres.toFixed(1)} + 0.5).r;
  float far = smoothstep(5.0, 10.0, distance(cameraPosition, vWPos));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.035, 0.012), mix(0.9, 0.66, far) * smoothstep(0.05, 0.55, grass));
}`;

function densityMap(clumps: readonly number[]): DataTexture {
  const { cells, metres, reach, weight, falloff } = FLOOR;
  const density = new Float32Array(cells * cells);
  for (let i = 0; i < clumps.length; i += CLUMP_STRIDE) {
    const x = (clumps[i]! / metres + 0.5) * cells;
    const z = (clumps[i + 2]! / metres + 0.5) * cells;
    for (let dz = -reach; dz <= reach; dz++)
      for (let dx = -reach; dx <= reach; dx++) {
        const cx = Math.floor(x) + dx;
        const cz = Math.floor(z) + dz;
        if (cx < 0 || cz < 0 || cx >= cells || cz >= cells) continue;
        const squared = (cx + 0.5 - x) ** 2 + (cz + 0.5 - z) ** 2;
        density[cz * cells + cx]! += weight * Math.exp(-squared / falloff);
      }
  }
  return texture(
    Uint8Array.from(density, (value) => Math.min(255, value * 255)),
    cells,
  );
}

function texture(data: Uint8Array, size: number) {
  const map = new DataTexture(
    data as Uint8Array<ArrayBuffer>,
    size,
    size,
    RedFormat,
  );
  map.minFilter = map.magFilter = LinearFilter;
  map.wrapS = map.wrapT = ClampToEdgeWrapping;
  map.needsUpdate = true;
  return map;
}

/** Loose leaves and shells keep their own material, and shrink away with distance instead of vanishing. */
const litter: VegetationRecipe = {
  match: /^VEG_(EelgrassLitter|Shell)/,
  castShadow: false,
  material(prototype, sway, waterize) {
    const material = (prototype.material as MeshStandardMaterial).clone();
    material.side = 2;
    waterize(material, { sway });
    const water = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      water.call(material, shader, renderer);
      const [from, to] = LITTER_FADE.map((metres) => metres.toFixed(1));
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `transformed *= 1.0 - smoothstep(${from}, ${to}, distance(cameraPosition, instanceMatrix[3].xyz));
        #include <project_vertex>`,
      );
    };
    const waterKey = material.customProgramCacheKey;
    material.customProgramCacheKey = () => `${waterKey.call(material)}|litter`;
    return material;
  },
};

/**
 * The seagrass meadow. It takes the 3D team's clump positions and heights and draws its own blades there (see
 * `blades.ts`), shades the sea floor under them, and each frame picks as much detail as fits what the rest of
 * the scene leaves of the triangle cap.
 */
export function meadow(): SceneModule {
  let wild: number[] = [];
  let planted: number[] = [];
  const uMeadowDensity = { value: texture(new Uint8Array(1), 1) };

  const plantInto =
    (target: () => number[], factor: number): VegetationRecipe['plant'] =>
    ({ prototype, matrices }) => {
      prototype.geometry.computeBoundingBox();
      const height = prototype.geometry.boundingBox!.max.y * factor;
      const position = new Vector3();
      const scale = new Vector3();
      for (const matrix of matrices) {
        position.setFromMatrixPosition(matrix);
        scale.setFromMatrixScale(matrix);
        target().push(...position.toArray(), height * scale.y);
      }
    };

  return {
    name: 'meadow',
    shader: {
      uniforms: { uMeadowDensity },
      ground: {
        declarations: 'uniform sampler2D uMeadowDensity;',
        albedo: FLOOR_GLSL,
      },
    },
    vegetation: [
      litter,
      { match: /^VEG_EelgrassShoot/, plant: plantInto(() => planted, 1) },
      { match: /^VEG_Eelgrass/, plant: plantInto(() => wild, HEIGHT) },
    ],
    setup(context) {
      wild = [];
      planted = [];
      const { camera, phone, renderer, scene, root } = context;
      const device = phone ? 'phone' : 'desktop';
      const reducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches;
      const uniforms = {
        uPixel: { value: 0.001 },
        uScale: { value: 1 },
        uMotion: { value: reducedMotion ? REDUCED_MOTION : 1 },
      };
      const fields: BladeField[] = [];
      const own = new Set<Object3D>();
      const owned: { dispose(): void }[] = [];
      const frustum = new Frustum();
      const viewProjection = new Matrix4();
      let detailShare = 1;

      const grow = (
        name: string,
        clumps: readonly number[],
        detail: typeof MEADOW,
        spread: number,
      ) => {
        if (!clumps.length) return;
        const material = createBladeMaterial(
          context.waterize,
          uniforms,
          detail[device],
          spread,
        );
        const field = createBladeField(
          name,
          Float32Array.from(clumps),
          detail[device],
          material,
        );
        field.meshes.forEach((mesh: Mesh) => {
          own.add(mesh);
          root.add(mesh);
        });
        fields.push(field);
        owned.push(field, material);
      };

      return {
        ready() {
          grow('BLADES', wild, MEADOW, SPREAD.meadow);
          grow('PLANTED', planted, PLANTED, SPREAD.planted);
          if (!wild.length) return;
          uMeadowDensity.value.dispose();
          uMeadowDensity.value = densityMap(wild);
        },
        setDetail(share) {
          detailShare = share;
        },
        update(_seconds, delta) {
          if (!fields.length) return;
          uniforms.uPixel.value =
            (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2)) /
            renderer.domElement.height;
          frustum.setFromProjectionMatrix(
            viewProjection.multiplyMatrices(
              camera.projectionMatrix,
              camera.matrixWorldInverse,
            ),
          );
          for (const field of fields) field.look(frustum, camera.position);
          const scale = nextScale(
            uniforms.uScale.value,
            CAP[device] - visibleTriangles(scene, frustum, own),
            (at) =>
              fields.reduce((sum, field) => sum + field.trianglesAt(at), 0),
            delta,
            detailShare,
          );
          uniforms.uScale.value = scale;
          for (const field of fields) field.draw(scale);
        },
        dispose() {
          for (const item of owned) item.dispose();
          uMeadowDensity.value.dispose();
          uMeadowDensity.value = texture(new Uint8Array(1), 1);
        },
      };
    },
  };
}
