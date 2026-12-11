import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NormalBlending,
  OrthographicCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type MeshStandardMaterial,
  type PerspectiveCamera,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import type { Look, SceneModule, ShaderHooks, Stage } from './definition';
import { seededRandom } from './random';

/**
 * Water for the 3D team's scenes: per-channel light absorption, bottom murk, caustics drawn once a frame into
 * a world-space texture, a hero spotlight on each stage subject, a water backdrop, light shafts and marine
 * snow. How a scene looks comes from its definition (`Look`, `Stage`); what only some scenes have (a seabed
 * shader, the plume, fish) comes from its scene modules, as shader hooks. Ported from the S1 seabed viewer
 * (version of 25 Nov 2026) so the app renders those scenes the way the artist tuned them.
 */

/** The runtime holds four focus slots. */
const FOCUS_SLOTS = 4;

/** A GLSL float literal: whole numbers keep their `.0`. */
const glslFloat = (value: number) =>
  Number.isInteger(value) ? value.toFixed(1) : String(value);

/**
 * Shared uniforms for every water-aware shader, from the scene's look and stage. Modules add their own to
 * the same object while the scene loads, so every water material sees them.
 */
export function createUniforms(look: Look, stage: Stage) {
  if (stage.focus.length > FOCUS_SLOTS)
    throw new Error(`[scene] at most ${FOCUS_SLOTS} focus subjects`);
  return {
    uTime: { value: 0 },
    uFogOn: { value: 1 },
    uFogDensity: { value: new Vector3(...look.density) },
    uFogLow: { value: new Color(look.fogLow) },
    uFogHigh: { value: new Color(look.fogHigh) },
    uSunDir: { value: new Vector3(...stage.sunDirection).normalize() },
    uCaustics: { value: look.caustics },
    uCausticScale: { value: look.causticScale },
    uFar: { value: new Vector2(3.5, look.visibility) },
    uBottom: { value: new Vector2(...look.bottomFog) },
    uSilt: { value: new Color(look.silt) },
    uCausticTex: { value: null as WebGLRenderTarget['texture'] | null },
    uCausticCenter: { value: new Vector2(...stage.caustics.centre) },
    uLineWidth: { value: 0.32 },
    uCausticGain: { value: 4.2 },
    uCausticSize: { value: stage.caustics.size },
    uPools: { value: 1.0 },
    uGlow: { value: 0.3 },
    uShadowLift: { value: 0.0 },
    uSat: { value: look.sat },
    uSurfSat: { value: 1.0 },
    uContrast: { value: look.contrast },
    uCausticBlur: { value: 3.4 },
    uFloc: { value: new Color(look.floc) },
    uFocus: {
      value: [new Vector4(), new Vector4(), new Vector4(), new Vector4()],
    },
    uFocusFloor: { value: 0.6 },
    uFocusBoost: { value: 1.3 },
    uFocusCaustic: { value: 0.45 },
  } satisfies Record<string, IUniform>;
}

export type WaterUniforms = ReturnType<typeof createUniforms> &
  Record<string, IUniform>;

export const WATER_GLSL = /* glsl */ `
uniform float uTime, uFogOn, uCaustics, uCausticScale, uCausticSize, uLineWidth, uCausticGain;
uniform vec3 uFogDensity, uFogLow, uFogHigh, uSunDir, uSilt;
uniform vec2 uFar, uBottom, uCausticCenter;
uniform float uSat, uSurfSat, uContrast, uCausticBlur, uPools, uGlow, uShadowLift;
uniform vec4 uFocus[4];
uniform float uFocusFloor, uFocusBoost, uFocusCaustic;
float heroFocus(vec3 wp) {
  float f = 0.0;
  for (int i = 0; i < 4; i++) {
    float r = uFocus[i].w;
    if (r <= 0.0) continue;
    vec2 d = wp.xz - uFocus[i].xz;
    float wob = 1.0 + 0.18 * sin(uTime * 0.23 + float(i) * 1.7 + atan(d.y, d.x) * 2.0)
                    + 0.10 * sin(uTime * 0.41 + float(i) * 2.9);
    f = max(f, exp(-dot(d, d) / (r * r * wob * wob)));
  }
  return f;
}
vec3 desat(vec3 c, float s) { return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, s); }
vec3 grade(vec3 c) { return 0.18 * pow(max(c, vec3(0.0)) / 0.18, vec3(uContrast)); }
uniform sampler2D uCausticTex;
vec3 waterColor(vec3 dir) {
  float up = smoothstep(-0.25, 0.9, dir.y);
  vec3 c = mix(uFogLow, uFogHigh, up);
  c += uFogHigh * uGlow * pow(max(dot(dir, uSunDir), 0.0), 8.0);
  return c;
}
vec3 applyWater(vec3 col, vec3 worldPos) {
  if (uFogOn == 0.0) return desat(col, uSurfSat);
  vec3 v = worldPos - cameraPosition;
  float d = length(v);
  if (d >= uFar.y) return desat(waterColor(v / d), uSat);
  vec3 f = 1.0 - exp(-uFogDensity * d);
  f = max(f, vec3(smoothstep(uFar.x, uFar.y, d)));
  float H = uBottom.y, hA = max(cameraPosition.y, 0.0), hB = max(worldPos.y, 0.0), dh = hB - hA;
  float avgE = abs(dh) < 1e-3 ? exp(-hA / H) : H * (exp(-hA / H) - exp(-hB / H)) / dh;
  float fb = 1.0 - exp(-uBottom.x * avgE * d);
  float siltK = fb * 0.6 * (1.0 - smoothstep(uFar.x * 0.6, uFar.y * 0.75, d));
  vec3 fogCol = desat(mix(waterColor(v / max(d, 1e-4)), uSilt, siltK), uSat);
  float lift = smoothstep(0.6, 6.0, d) * uShadowLift * uFogOn;
  col = max(col, mix(col, fogCol * 0.85, lift));
  f = 1.0 - (1.0 - f) * (1.0 - fb);
  return mix(desat(col, uSurfSat), fogCol, f * uFogOn);
}
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoiseQ(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
}
vec3 causticLight(vec3 wp) {
  vec2 p = wp.xz - uSunDir.xz / max(uSunDir.y, 0.2) * wp.y;
  float hf = heroFocus(wp);
  vec3 pattern = vec3(1.0);
  if (uCaustics > 0.0) {
    vec2 uv = (p - uCausticCenter) / uCausticSize + 0.5;
    float edge = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
    vec3 c = texture(uCausticTex, uv, uCausticBlur).rgb * 3.0 * uCausticGain;
    float patchy = smoothstep(0.25, 0.75, vnoise(p * 0.22 + vec2(uTime * 0.02, -uTime * 0.015)));
    float amt = uCaustics * (0.35 + 0.65 * patchy) * edge * mix(uFocusCaustic, 1.0, hf);
    pattern = mix(pattern, 0.55 + c * 2.2, amt);
  }
  // Large soft pools of light drifting: the sharp net seen through 15 m of water. Each octave on its own
  // rotated grid, so the pools aren't square.
  vec2 pd = vec2(uTime * 0.05, -uTime * 0.035);
  float pool = vnoiseQ(mat2(0.80, -0.60, 0.60, 0.80) * p * 0.9 + pd) * 0.65
             + vnoiseQ(mat2(0.47, 0.88, -0.88, 0.47) * p * 2.1 - pd * 1.4) * 0.35;
  float poolMul = mix(1.0, 0.25 + 1.6 * smoothstep(0.25, 0.8, pool), uPools);
  poolMul = mix(poolMul, max(poolMul, 1.1), hf);
  return pattern * poolMul * mix(uFocusFloor, uFocusBoost, hf);
}`;

// Apply the water's sunlight multiplier before Three's directional shadow test.
const DIRECTIONAL_HOOK =
  'getDirectionalLightInfo( directionalLight, directLight );';
const LIGHTS_WITH_CAUSTICS = ShaderChunk.lights_fragment_begin.replace(
  DIRECTIONAL_HOOK,
  `${DIRECTIONAL_HOOK}\n\t\tdirectLight.color *= waterSunlight;`,
);
if (!ShaderChunk.lights_fragment_begin.includes(DIRECTIONAL_HOOK))
  console.warn('[scene] Caustics: the light chunk hook was not found');

const CAUSTIC_PATTERN_GLSL = /* glsl */ `
float softBorder(vec2 x, float t, float K) {
  vec2 n = floor(x), f = fract(x);
  float f1 = 8.0, acc = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(i, j), o = 0.5 + 0.42 * sin(t + 6.2831 * h2(n + g));
    float d = length(g + o - f);
    f1 = min(f1, d);
    acc += exp(-K * d);
  }
  return K * f1 + log(acc);
}
float roundLine(float e) {
  float fw = max(fwidth(e), uLineWidth);
  float lo = 0.46 - fw, hi = 0.69 + fw;
  float core = smoothstep(lo, hi, e) * (0.23 / (hi - lo));
  float glow = smoothstep(0.18 - fw, 0.69 + fw, e);
  return core * 1.15 + glow * 0.45;
}
float causticPattern(vec2 p) {
  float t = uTime;
  vec2 flow = vec2(t * 0.06, t * 0.035);
  vec2 warp = vec2(vnoise(p * 0.6 + t * 0.07), vnoise(p * 0.6 + 7.3 - t * 0.06)) - 0.5;
  vec2 fine = vec2(vnoise(p * 2.3 - t * 0.11), vnoise(p * 2.3 + 3.9 + t * 0.09)) - 0.5;
  vec2 q = (p + flow) * uCausticScale + warp * 1.8 + fine * 0.45;
  return roundLine(softBorder(q, t * 0.55, 16.0));
}`;

const FINISH_GLSL = /* glsl */ `
  outgoingLight = grade(applyWater(outgoingLight, vWPos));
  #include <opaque_fragment>`;

export interface WaterizeOptions {
  /** Bends instanced plants with the current: amount x height squared. */
  sway?: number;
  /** The sea floor: the scene's ground hooks apply (see `Stage.ground`). */
  sand?: boolean;
  /** The primitive provides a scalar `_SUN_OCCLUSION` vertex mask. */
  sunOcclusion?: boolean;
}

/**
 * Patches a glTF standard material with the shared water code and the hooks of the scene's modules. Only
 * hooks of the modules passed in are compiled, and their names are part of the program cache key.
 */
export function waterize(
  material: MeshStandardMaterial,
  uniforms: WaterUniforms,
  options: WaterizeOptions = {},
  modules: readonly SceneModule[] = [],
) {
  const { sway = 0, sand = false, sunOcclusion = false } = options;
  const uSway = { value: sway };
  const occlusionVarying = sunOcclusion ? 'varying float vSunOcclusion;' : '';
  const sunVisibility = sunOcclusion
    ? ' * (1.0 - clamp(vSunOcclusion, 0.0, 1.0))'
    : '';
  const hooks = modules.flatMap((module) => module.shader ?? []);
  const joined = (pick: (hooks: ShaderHooks) => string | undefined) =>
    hooks
      .map(pick)
      .filter((code) => code)
      .join('\n');
  const perMaterial: NonNullable<ShaderHooks['perMaterial']> = Object.assign(
    {},
    ...hooks.map((h) => h.perMaterial),
  );
  const perMaterialGlsl = Object.keys(perMaterial)
    .map((name) => `uniform float ${name};`)
    .join('\n');
  const albedo = [
    joined((h) => h.albedo),
    sand ? joined((h) => h.ground?.albedo) : '',
  ]
    .filter((code) => code)
    .join('\n');
  const normal = sand ? joined((h) => h.ground?.normal) : '';
  const tint = joined((h) => h.tint);
  material.dithering = true;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    const data = material.userData as Record<string, number | undefined>;
    const weights: Record<string, IUniform> = {};
    for (const [name, weight] of Object.entries(perMaterial))
      weights[name] = { value: weight(options, data) };
    Object.assign(
      shader.uniforms,
      uniforms,
      { uSway },
      ...hooks.map((h) => h.uniforms),
      weights,
    );
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWPos;\nuniform float uTime, uSway;
        ${occlusionVarying}
        ${sunOcclusion ? 'attribute float _sun_occlusion;' : ''}
        ${perMaterialGlsl}
        ${joined((h) => h.vertexDeclarations)}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (uSway > 0.0) {
          float ph = 0.0;
          #ifdef USE_INSTANCING
            ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 1.3;
          #endif
          float hh = max(position.y, 0.0); hh *= hh;
          transformed.x += uSway * hh * sin(uTime * 1.1 + ph);
          transformed.z += uSway * 0.5 * hh * sin(uTime * 0.8 + ph * 1.3);
        }
        ${joined((h) => h.vertex)}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 wp4 = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp4 = instanceMatrix * wp4;
        #endif
        vWPos = (modelMatrix * wp4).xyz;
        ${sunOcclusion ? 'vSunOcclusion = _sun_occlusion;' : ''}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vWPos;\n${WATER_GLSL}
        ${occlusionVarying}
        ${perMaterialGlsl}
        ${joined((h) => h.declarations)}
        ${sand ? joined((h) => h.ground?.declarations) : ''}`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        `vec3 waterSunlight = causticLight(vWPos)${sunVisibility};\n${LIGHTS_WITH_CAUSTICS}`,
      );
    if (albedo)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>\n${albedo}`,
      );
    if (normal)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${normal}`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `${tint}${FINISH_GLSL}`,
    );
  };
  const programKey = sway > 0 ? 'water-sway' : sand ? 'water-sand' : 'water';
  const moduleKey = modules.map((module) => module.name).join(',');
  material.customProgramCacheKey = () =>
    `${sunOcclusion ? `${programKey}-sun-occlusion` : programKey}|${moduleKey}`;
  material.needsUpdate = true;
}

/**
 * Everything in the water that isn't the scene's own models: caustics, backdrop, lights, light shafts and
 * marine snow. `setStage` moves it to the chapter the camera is in.
 */
export function createWater(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  uniforms: WaterUniforms,
  mobile: boolean,
  look: Look,
  stage: Stage,
) {
  const sunDirection = uniforms.uSunDir.value;
  const disposables: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(item: T) => {
    disposables.push(item);
    return item;
  };

  // Caustics: one animated pattern in a 12 x 12 m world-space texture that every surface samples, redrawn
  // at a fixed rate (30 a second, 24 on phones).
  const causticSize = mobile ? 256 : 512;
  const causticInterval = 1 / (mobile ? 24 : 30);
  const causticTarget = own(
    new WebGLRenderTarget(causticSize, causticSize, {
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      depthBuffer: false,
    }),
  );
  uniforms.uCausticTex.value = causticTarget.texture;
  if (mobile) uniforms.uCausticBlur.value -= 1.0;
  const causticScene = new Scene();
  const causticPass = new Mesh(
    own(new PlaneGeometry(2, 2)),
    own(
      new ShaderMaterial({
        uniforms,
        toneMapped: false,
        depthTest: false,
        depthWrite: false,
        vertexShader:
          'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `${WATER_GLSL}${CAUSTIC_PATTERN_GLSL}
          varying vec2 vUv;
          void main() {
            vec2 p = uCausticCenter + (vUv - 0.5) * uCausticSize;
            gl_FragColor = vec4(vec3(clamp(causticPattern(p) / 3.0, 0.0, 1.0)), 1.0);
          }`,
      }),
    ),
  );
  causticPass.frustumCulled = false;
  causticScene.add(causticPass);
  const causticCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let nextCaustics = -Infinity;

  const group = new Group();

  // Backdrop: one full-screen triangle at the far plane, drawn after everything else, so it only shades
  // what nothing covered. The water colour in every direction: no horizon line.
  const skyGeometry = own(new BufferGeometry());
  skyGeometry.setAttribute(
    'position',
    new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
  );
  const sky = new Mesh(
    skyGeometry,
    own(
      new ShaderMaterial({
        depthWrite: false,
        uniforms: {
          ...uniforms,
          uInverseProjection: { value: camera.projectionMatrixInverse },
        },
        vertexShader: `uniform mat4 uInverseProjection; varying vec3 vDir;
          void main() {
            gl_Position = vec4(position.xy, 1.0, 1.0);
            vec3 viewRay = (uInverseProjection * gl_Position).xyz;
            vDir = transpose(mat3(viewMatrix)) * viewRay;
          }`,
        fragmentShader: `${WATER_GLSL}
          varying vec3 vDir;
          void main(){
            gl_FragColor = vec4(grade(desat(waterColor(normalize(vDir)), uSat)), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor.rgb += (h1(gl_FragCoord.xy) - 0.5) / 255.0;
          }`,
      }),
    ),
  );
  sky.renderOrder = Infinity;
  sky.frustumCulled = false;
  group.add(sky);

  // Reflections on metal: the same water colours, prefiltered.
  const envScene = new Scene();
  const envGeometry = new SphereGeometry(60, 32, 16);
  const envMaterial = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms,
    vertexShader:
      'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${WATER_GLSL}
      varying vec3 vDir;
      void main(){ gl_FragColor = vec4(waterColor(normalize(vDir)), 1.0); }`,
  });
  envScene.add(new Mesh(envGeometry, envMaterial));
  const pmrem = new PMREMGenerator(renderer);
  const envTarget = own(pmrem.fromScene(envScene, 0.04));
  pmrem.dispose();
  envGeometry.dispose();
  envMaterial.dispose();
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.7;

  const sun = new DirectionalLight(new Color(look.sun), look.sunI);
  sun.castShadow = !mobile;
  // The shadow pass uses undeformed geometry. Animated fish and the survey vehicle don't cast.
  sun.shadow.autoUpdate = false;
  const invalidateShadows = () => {
    sun.shadow.needsUpdate = true;
  };
  renderer.domElement.addEventListener(
    'webglcontextrestored',
    invalidateShadows,
  );
  own(sun.shadow);
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.intensity = look.shadowIntensity;
  Object.assign(sun.shadow.camera, {
    left: -stage.shadow.halfSize,
    right: stage.shadow.halfSize,
    top: stage.shadow.halfSize,
    bottom: -stage.shadow.halfSize,
    near: 1,
    far: stage.shadow.far,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 7;
  group.add(
    sun,
    sun.target,
    new HemisphereLight(
      new Color(look.sky),
      new Color(look.ground),
      look.hemiI,
    ),
  );

  // Light shafts: soft additive cones along the sun.
  const shafts = new Group();
  const shaftMaterial = own(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      uniforms: {
        uTime: uniforms.uTime,
        uColor: { value: new Color(look.shaft) },
      },
      vertexShader: `varying vec2 vUv; varying float vFacing;
        void main(){ vUv = uv; vec3 n = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0); vFacing = abs(dot(n, normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv; varying float vFacing;
        void main(){ float along = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
          float flick = 0.75 + 0.25 * sin(uTime * 0.7 + vUv.x * 40.0);
          float a = pow(vFacing, 3.0) * along * flick * 0.05;
          gl_FragColor = vec4(uColor * a, 1.0); }`,
    }),
  );
  const up = new Vector3(0, 1, 0);
  stage.shafts.spots.forEach(([x, radiusTop, z, radiusBottom], i) => {
    const shaft = new Mesh(
      own(new CylinderGeometry(radiusTop, radiusBottom * 5, 12, 24, 1, true)),
      shaftMaterial,
    );
    shaft.position.set(x, stage.shafts.height, z);
    shaft.quaternion.setFromUnitVectors(up, sunDirection);
    shaft.position.addScaledVector(sunDirection, 0.5 * i);
    shafts.add(shaft);
  });
  group.add(shafts);

  // Marine snow: pale organic flecks, mostly tiny, a few larger flocs, denser in the lower 3 m, tinted
  // toward the water colour with distance.
  const SNOW = stage.snow.count;
  const [snowWidth, snowHeight, snowDepth] = stage.snow.size;
  const snowGeometry = own(new BufferGeometry());
  const positions = new Float32Array(SNOW * 3);
  const seeds = new Float32Array(SNOW);
  const random = seededRandom(1);
  for (let i = 0; i < SNOW; i++) {
    positions[i * 3] = (random() - 0.5) * snowWidth;
    positions[i * 3 + 1] = random() * snowHeight;
    positions[i * 3 + 2] = (random() - 0.5) * snowDepth;
    seeds[i] = random();
  }
  snowGeometry.setAttribute('position', new BufferAttribute(positions, 3));
  snowGeometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  const snowUniforms = {
    ...uniforms,
    uPR: { value: renderer.getPixelRatio() },
  };
  const snow = new Points(
    snowGeometry,
    own(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: NormalBlending,
        uniforms: snowUniforms,
        vertexShader: `uniform float uTime, uPR; attribute float seed; varying float vFade; varying vec3 vW;
          void main(){ vec3 p = position;
            p.y = mod(p.y - uTime * (0.008 + 0.012 * seed), ${glslFloat(snowHeight)});
            p.x += sin(uTime * 0.21 + seed * 40.0) * 0.10; p.z += cos(uTime * 0.17 + seed * 31.0) * 0.10;
            vW = (modelMatrix * vec4(p, 1.0)).xyz;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            float d = -mv.z;
            vFade = (1.0 - smoothstep(2.0, 7.5, d)) * smoothstep(0.0, 0.4, p.y) * smoothstep(0.15, 0.5, d);
            if (vFade <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
            float big = pow(seed, 6.0);
            gl_PointSize = (3.0 + 6.0 * big) * uPR * (3.2 / max(d, 0.4));
            gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `${WATER_GLSL}
          uniform vec3 uFloc; varying float vFade; varying vec3 vW;
          void main(){ float r = length(gl_PointCoord - 0.5);
            if (r >= 0.5) discard;
            float a = smoothstep(0.5, 0.15, r) * vFade * 0.8;
            vec3 v = vW - cameraPosition; float d = length(v);
            vec3 col = mix(uFloc * 2.8, waterColor(v / max(d, 1e-4)), 1.0 - exp(-0.22 * d));
            gl_FragColor = vec4(grade(col), a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    ),
  );
  snow.frustumCulled = false;
  group.add(snow);
  scene.add(group);

  const causticOrigin = uniforms.uCausticCenter.value.clone();

  return {
    invalidateShadows,
    /** Moves the light, shafts, snow and caustic texture to a chapter's centre. */
    setStage(centre: Vector3) {
      shafts.position.set(centre.x, 0, centre.z);
      snow.position.set(centre.x, 0, centre.z);
      sun.position.copy(sunDirection).multiplyScalar(10).add(centre);
      sun.target.position.copy(centre);
      sun.target.updateMatrixWorld();
      invalidateShadows();
      uniforms.uCausticCenter.value.set(
        causticOrigin.x + centre.x,
        causticOrigin.y + centre.z,
      );
      nextCaustics = -Infinity;
    },
    renderCaustics() {
      const time = uniforms.uTime.value;
      if (uniforms.uCaustics.value <= 0 || time < nextCaustics) return;
      nextCaustics =
        Math.max(time - causticInterval / 2, nextCaustics) + causticInterval;
      snowUniforms.uPR.value = renderer.getPixelRatio();
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(causticTarget);
      renderer.render(causticScene, causticCamera);
      renderer.setRenderTarget(previous);
    },
    dispose() {
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        invalidateShadows,
      );
      scene.remove(group);
      scene.environment = null;
      for (const item of disposables) item.dispose();
    },
  };
}
