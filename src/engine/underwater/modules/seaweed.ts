import { DoubleSide, FrontSide, MeshStandardMaterial } from 'three';
import type { WaterizeOptions } from '../definition';
import { editShader, extendMaterial, morph } from './morph';

/** How much of the plants' movement is left when the visitor asks for reduced motion. */
const REDUCED_MOTION = 0.15;

export const swayFor = (sway: number) =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? sway * REDUCED_MOTION
    : sway;

export interface SeaweedOptions {
  sway: number;
  roughness: number;
  /** Made of closed tubes only, so their insides need no drawing. */
  closed?: boolean;
  /** How much of the sun shines through a blade seen from its shaded side, 0-1. */
  through: number;
  /**
   * GLSL that may change `diffuseColor` and `normal`, which `leafRelief(normal, slope)` tilts; `vLeaf` is how
   * far along (x) and across (y, 0-1).
   */
  detail?: { name: string; code: string };
  /** GLSL that may move `transformed`; `along` is how far up the plant the vertex is. */
  bend?: { name: string; code: string };
}

/** Tilts the normal by a relief on the blade: `slope` is its rise (m) per unit of `vLeaf`. */
const RELIEF_GLSL = /* glsl */ `
vec3 leafRelief(vec3 n, vec2 slope) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 rx = cross(sy, n), ry = cross(n, sx);
  float area = dot(sx, rx);
  vec2 rise = vec2(dot(slope, dFdx(vLeaf)), dot(slope, dFdy(vLeaf)));
  return normalize(abs(area) * n - sign(area) * (rise.x * rx + rise.y * ry));
}`;

/**
 * The material of the plants made from patches: glossy, lit through from behind the way thin blades are, and
 * turning into their simpler copies with distance.
 */
export function seaweed(
  waterize: (material: MeshStandardMaterial, options?: WaterizeOptions) => void,
  { sway, roughness, closed, through, detail, bend }: SeaweedOptions,
) {
  const material = new MeshStandardMaterial({
    vertexColors: true,
    side: closed ? FrontSide : DoubleSide,
    roughness,
    metalness: 0,
  });
  waterize(material, { sway: swayFor(sway) });
  morph(material, { vary: 0.16 });
  const uThrough = { value: through };
  const uMove = { value: swayFor(1) };
  extendMaterial(
    material,
    `seaweed-${detail?.name ?? ''}-${bend?.name ?? ''}`,
    (shader) => {
      Object.assign(shader.uniforms, { uThrough, uMove });
      shader.vertexShader = editShader(shader.vertexShader, [
        [
          'void main() {',
          'varying vec2 vLeaf; uniform float uMove; void main() { vLeaf = uv;',
        ],
        ...(bend
          ? [
              [
                '#include <project_vertex>',
                `{ float along = uv.x; ${bend.code} }\n#include <project_vertex>`,
              ] as const,
            ]
          : []),
      ]);
      shader.fragmentShader = editShader(shader.fragmentShader, [
        [
          'void main() {',
          `varying vec2 vLeaf; uniform float uThrough; ${detail ? RELIEF_GLSL : ''}
void main() {`,
        ],
        ...(detail
          ? [
              [
                '#include <normal_fragment_maps>',
                `#include <normal_fragment_maps>\n${detail.code}`,
              ] as const,
            ]
          : []),
        [
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            // The sun through the blade: warmer and more saturated than what it reflects.
            float behind = clamp(0.25 - dot(normal, directionalLights[0].direction), 0.0, 1.0);
            reflectedLight.directDiffuse += uThrough * behind * waterSunlight * directionalLights[0].color
              * RECIPROCAL_PI * diffuseColor.rgb * (0.6 + diffuseColor.rgb * 3.0);
          #endif`,
        ],
      ]);
    },
  );
  return material;
}
