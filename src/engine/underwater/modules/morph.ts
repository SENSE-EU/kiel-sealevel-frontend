import type { Material, WebGLProgramParametersWithUniforms } from 'three';

/** The share of the way to a switch at which a plant starts turning into its next level. */
export const TURNS = 0.65;

type Edit = readonly [chunk: string, code: string];

/** Replaces lines of a shader, and says so when a new version of three.js no longer has them. */
export function editShader(source: string, edits: readonly Edit[]) {
  let code = source;
  for (const [chunk, replacement] of edits) {
    if (!code.includes(chunk))
      console.warn(`[scene] Shader: ${chunk} was not found`);
    code = code.replace(chunk, () => replacement);
  }
  return code;
}

/** Edits a material's shaders after everything already hooked into them (the water). */
export function extendMaterial(
  material: Material,
  key: string,
  edit: (shader: WebGLProgramParametersWithUniforms) => void,
) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    edit(shader);
  };
  const beforeKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${beforeKey.call(material)}|${key}`;
}

/**
 * Turns each instance into its next level over the last third of the way there, so that the switch itself
 * changes nothing. The geometry says what each vertex becomes: `nextPosition`, `nextNormal`, `nextColour`, and
 * `nextUv`, whose z is where the next level starts (m from the camera, 0 for the last level).
 */
export function morph(
  material: Material,
  options: {
    /** The colour and normal maps follow `nextUv`. */
    textured?: boolean;
    /** How much lighter or darker than the next one an instance can be, as a share. */
    vary?: number;
  } = {},
) {
  const { textured = false, vary = 0 } = options;
  extendMaterial(
    material,
    `morph${textured ? '-uv' : ''}${vary ? `-${vary}` : ''}`,
    (shader) => {
      shader.vertexShader = editShader(shader.vertexShader, [
        [
          'void main() {',
          `attribute vec3 nextPosition, nextNormal, nextUv, nextColour;
        void main() {
          float turned = nextUv.z > 0.0 ? smoothstep(nextUv.z * ${TURNS}, nextUv.z, distance(cameraPosition, instanceMatrix[3].xyz)) : 0.0;`,
        ],
        ...(textured
          ? [
              [
                '#include <uv_vertex>',
                `#include <uv_vertex>
        vMapUv = vNormalMapUv = mix(uv, nextUv.xy, turned);`,
              ] as const,
            ]
          : []),
        [
          '#include <color_vertex>',
          `#include <color_vertex>
        vColor.rgb = mix(color.rgb, nextColour, turned);
        ${vary ? `vColor.rgb *= 1.0 + ${vary.toFixed(3)} * (2.0 * fract(sin(dot(instanceMatrix[3].xz, vec2(127.1, 311.7))) * 43758.5453) - 1.0);` : ''}`,
        ],
        [
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
        objectNormal = mix(objectNormal, nextNormal, turned);`,
        ],
        [
          '#include <begin_vertex>',
          `#include <begin_vertex>
        transformed = mix(transformed, nextPosition, turned);`,
        ],
      ]);
    },
  );
}
