import {
  Color,
  InstancedMesh,
  MeshStandardMaterial,
  type Mesh,
  type Object3D,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import type {
  ModuleContext,
  SceneModule,
} from '@/engine/underwater/definition';

/**
 * The mine's fouling fringe: a decimated copy of the prop carrying `_fuzz`, drawn as stacked shells in
 * one instanced draw. Each shell alpha-tests a strand lattice taken at the base surface position.
 */
function makeShellFuzz(
  proxy: Mesh,
  context: ModuleContext,
  shellCount: number,
) {
  const geometry = proxy.geometry;
  const parent = proxy.parent;
  proxy.removeFromParent();
  if (!geometry.attributes._fuzz || !parent) return;
  const material = new MeshStandardMaterial({
    color: new Color(0.085, 0.072, 0.044),
    roughness: 1,
    metalness: 0,
  });
  context.waterize(material);
  const base = material.onBeforeCompile;
  const fuzzUniforms = {
    uFuzzLen: { value: 0.03 },
    uFuzzDen: { value: 170.0 },
    // The outermost layer would be fully discarded, so it isn't drawn.
    uShells: { value: shellCount + 1 },
  };
  material.onBeforeCompile = (
    shader: WebGLProgramParametersWithUniforms,
    r: WebGLRenderer,
  ) => {
    base.call(material, shader, r);
    Object.assign(shader.uniforms, fuzzUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float _fuzz;\nuniform float uFuzzLen, uShells;\nvarying vec3 vFBase; varying float vFz, vFh;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFh = (float(gl_InstanceID) + 1.0) / uShells;
        vFz = _fuzz; vFBase = position;
        float fLen = uFuzzLen * smoothstep(0.12, 0.7, _fuzz);
        transformed += objectNormal * vFh * fLen;
        transformed += vec3(0.7, 0.0, 0.35) * fLen * 0.55 * vFh * vFh * sin(uTime * 0.9 + position.x * 9.0 + position.z * 6.0);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFuzzDen;
        varying vec3 vFBase; varying float vFz, vFh;
        float fzh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`,
      )
      .replace(
        '#include <alphatest_fragment>',
        `{
          vec3 q = vFBase * uFuzzDen, cell = floor(q), fq = fract(q) - 0.5;
          float keep = smoothstep(0.12, 0.75, vFz);
          if (fzh(cell) > keep * 0.95) discard;
          vec3 jit = vec3(fzh(cell + 1.3), fzh(cell + 2.7), fzh(cell + 4.1)) - 0.5;
          float tall = 0.45 + 0.55 * fzh(cell + 7.7);
          if (vFh > tall) discard;
          float ndv = abs(dot(normalize(vNormal), normalize(vViewPosition)));
          if (fzh(cell + 5.5) < smoothstep(0.2, 0.65, ndv)) discard;
          float rad = 0.46 * pow(1.0 - vFh / tall, 0.5) * (0.7 + 0.5 * fzh(cell + 9.1));
          if (length(fq - jit * 0.45) > rad) discard;
          diffuseColor.rgb *= mix(0.72, 1.05, vFh / tall) * (0.8 + 0.4 * fzh(cell + 3.3));
        }
        #include <alphatest_fragment>`,
      );
  };
  const waterKey = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${waterKey.call(material)}-fuzz`;
  const shells = new InstancedMesh(geometry, material, shellCount);
  shells.name = proxy.name;
  shells.position.copy(proxy.position);
  shells.quaternion.copy(proxy.quaternion);
  shells.scale.copy(proxy.scale);
  shells.receiveShadow = true;
  parent.add(shells);
}

/** Prefix of the decimated copies of a prop that carry the `_fuzz` attribute. */
const PROXY = /^FX_Fuzz_/;

/**
 * Fouling fringe on the props: each `FX_Fuzz_` proxy in a pack becomes stacked shells. Phones get fewer.
 */
export const shellFuzz: SceneModule = {
  name: 'shell-fuzz',
  setup(context) {
    const shells = context.phone ? 2 : 4;
    return {
      prepare(pack: Object3D) {
        const proxies: Mesh[] = [];
        pack.traverse((object) => {
          if ((object as Mesh).isMesh && PROXY.test(object.name))
            proxies.push(object as Mesh);
        });
        for (const proxy of proxies) makeShellFuzz(proxy, context, shells);
      },
      dispose() {},
    };
  },
};
