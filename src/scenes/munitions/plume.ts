import {
  BufferAttribute,
  BufferGeometry,
  MathUtils,
  Mesh,
  Points,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Object3D,
} from 'three';
import type {
  ModuleContext,
  SceneModule,
} from '@/engine/underwater/definition';
import { createLabel, type LabelText } from '@/engine/underwater/effects';
import { createTriangleFinder } from '@/engine/underwater/modules/trianglesNear';
import { seededRandom } from '@/engine/underwater/random';

/**
 * The S1 hotspot 2 effect, ported from the 3D team's viewer (25 Nov 2026): the open casing's explosive fill
 * dissolving and drifting down-current to the mussels. A "made visible" layer for something that can't be
 * seen in reality, and it says so in a label.
 */

export interface PlumeConfig {
  /** The open casing the fill leaks from; its local +Y points out of the mouth. */
  casing: string;
  /** Hotspot that shows the plume while the camera is there. */
  hotspot: string;
  /** Current direction in the xz plane. */
  direction: [number, number];
  width: number;
  length: number;
  label: LabelText;
}

/** The plume's own uniforms, added to the shared ones while the scene is loaded. */
function createPlumeUniforms() {
  return {
    // Dissolved explosive leaving the open casing: xyz = source, w = shown 0..1. uPlumeDir: xy = current
    // direction (xz), z = width at the source, w = length (m). uPlumeH: sea floor height along the trail.
    uPlume: { value: new Vector4() },
    uPlumeDir: { value: new Vector4(1, 0, 0.06, 3.0) },
    uPlumeH: { value: new Array<number>(8).fill(0) },
    uPlumeAxis: { value: new Vector3(0, 0, 1) },
  };
}
type PlumeUniforms = ReturnType<typeof createPlumeUniforms>;

const PLUME_DECLARATIONS_GLSL = /* glsl */ `
uniform vec3 uPlumeAxis;
// The dissolved explosive, 0..1 at a world point: a bottom-hugging trail from the casing mouth, carried
// down-current, widening and thinning, with a slow texture drifting along it. A "made visible" overlay.
uniform vec4 uPlume, uPlumeDir;
uniform float uPlumeH[8];
float plumeGround(float s) {
  float x = clamp(s / uPlumeDir.w, 0.0, 1.0) * 7.0;
  int i = int(min(floor(x), 6.0));
  float a = uPlumeH[0];
  for (int k = 0; k < 7; k++) if (k == i) a = mix(uPlumeH[k], uPlumeH[k + 1], x - float(k));
  return a;
}
float plumeConc(vec3 wp) {
  if (uPlume.w <= 0.0) return 0.0;
  vec2 dir = uPlumeDir.xy, p = wp.xz - uPlume.xz;
  float s = dot(p, dir), n = p.x * dir.y - p.y * dir.x, L = uPlumeDir.w;
  if (s < -0.2 || s > L) return 0.0;
  float sc = max(s, 0.0);
  n += 0.08 * sc * sin(sc * 1.7 - uTime * 0.12);
  float w = uPlumeDir.z + 0.13 * sc;
  float across = exp(-(n * n) / (w * w));
  float along = smoothstep(-0.04, 0.10, s) * exp(-sc / (0.4 * L)) * (1.0 - smoothstep(0.65 * L, L, s));
  float flow = vnoise(vec2(sc * 3.0 - uTime * 0.22, n * 5.0)) * 0.6 + vnoise(vec2(sc * 7.0 - uTime * 0.40, n * 11.0 + 3.1)) * 0.4;
  float top = max(plumeGround(s), uPlume.y) + 0.25;
  float vk = 1.0 - smoothstep(top - 0.15, top, wp.y);
  return uPlume.w * across * along * vk * (0.25 + 0.75 * flow);
}`;

// The plume tint: an amber "data layer" on the floor; mussels in it glow at the rim and pulse.
const PLUME_TINT_GLSL = /* glsl */ `
  float pK = plumeConc(vWPos) * uPlumeK;
  if (uPlumeK > 1.0 && uPlume.w > 0.0) {
    vec3 dm = vWPos - uPlume.xyz;
    pK = max(pK, uPlume.w * 0.5 * exp(-dot(dm, dm) / 0.16));
  }
  if (pK > 0.0) {
    if (uPlumeK > 1.0) pK *= 0.7 + 0.3 * sin(uTime * 1.6);
    float iso = abs(fract(pK * 2.5 - uTime * 0.08) - 0.5);
    float line = (1.0 - smoothstep(0.0, 0.03 + fwidth(pK * 2.5), iso)) * smoothstep(0.15, 0.4, pK) * step(uPlumeK, 1.0);
    if (uPlumeK > 1.0) {
      float rim = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 2.0);
      outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.3, 1.05, 0.75), min(pK, 1.0) * 0.3)
                    + vec3(0.95, 0.52, 0.08) * pK * (0.03 + 0.45 * rim);
    } else {
      outgoingLight = mix(outgoingLight, outgoingLight * vec3(1.25, 1.05, 0.7), min(pK, 1.0) * 0.45)
                    + vec3(0.60, 0.36, 0.05) * (pK * 0.21 + line * 0.07 * uPlume.w);
    }
  }`;

const PLUME_PARTICLE_GLSL = {
  vertex: /* glsl */ `uniform float uTime, uScale; uniform vec4 uPlume, uPlumeDir; uniform float uPlumeH[8]; uniform vec3 uPlumeAxis;
    attribute float seed, kind; varying float vA; varying float vK; varying vec3 vW;
    float groundAt(float s) {
      float x = clamp(s / uPlumeDir.w, 0.0, 1.0) * 7.0; int i = int(min(floor(x), 6.0)); float a = uPlumeH[0];
      for (int k = 0; k < 7; k++) if (k == i) a = mix(uPlumeH[k], uPlumeH[k + 1], x - float(k));
      return a;
    }
    void main(){
      float life = kind < 0.5 ? 9.0 : 16.0;
      float ph = fract(uTime / life + seed);
      vec2 dir = uPlumeDir.xy, nrm = vec2(-dir.y, dir.x);
      vec3 ax = normalize(uPlumeAxis);
      vec3 sideA = normalize(cross(ax, vec3(0.0, 1.0, 0.0))), upA = cross(sideA, ax);
      float exitT = kind < 0.5 ? 0.30 : 0.15;
      float ex = smoothstep(0.0, exitT, ph);
      vec2 o0 = (vec2(fract(seed * 13.7), fract(seed * 29.1)) - 0.5) * (kind < 0.5 ? 0.06 : 0.04);
      vec3 p = uPlume.xyz + ax * (kind < 0.5 ? mix(-0.075, 0.0, ex) : 0.03) + sideA * o0.x + upA * o0.y;
      float q = max(ph - exitT, 0.0) / (1.0 - exitT);
      float s = q * (kind < 0.5 ? 0.35 : 1.6) * (0.6 + 0.8 * fract(seed * 7.3));
      float off = (fract(seed * 13.7) - 0.5) * (kind < 0.5 ? 0.10 : 0.10 + 0.35 * s) * q;
      off += (kind < 0.5 ? 0.025 : 0.05) * sin(uTime * (0.4 + 0.5 * fract(seed * 3.3)) + seed * 30.0) * q;
      float rise = kind < 0.5 ? (0.02 + 0.09 * fract(seed * 5.1)) * sqrt(q) + 0.008 * sin(uTime * 1.3 + seed * 17.0) * q
                              : (0.04 + 0.12 * q) * q;
      p += vec3(dir.x * s + nrm.x * off, 0.0, dir.y * s + nrm.y * off);
      p.y = max(p.y, groundAt(s) + 0.01) + rise;
      vW = p;
      vec4 mv = viewMatrix * vec4(p, 1.0);
      float d = max(-mv.z, 0.05);
      float size = kind < 0.5 ? ((0.002 + 0.003 * fract(seed * 9.1)) * (1.0 - 0.7 * ph)) : (0.12 + 0.25 * ph);
      gl_PointSize = size * uScale / d;
      vA = uPlume.w * smoothstep(0.0, 0.12, ph) * (1.0 - smoothstep(0.45, 1.0, ph)) * (kind < 0.5 ? 0.55 : 0.15) * (kind < 0.5 ? 1.0 : smoothstep(0.05, 0.35, ph));
      vK = kind;
      gl_Position = projectionMatrix * mv; }`,
  fragment: /* glsl */ `varying float vA; varying float vK; varying vec3 vW;
    void main(){ float r = length(gl_PointCoord - 0.5);
      if (r >= 0.5 || vA <= 0.0) discard;
      float a = vK < 0.5 ? smoothstep(0.5, 0.2, r) : smoothstep(0.5, 0.15, r) * (0.75 + 0.25 * sin(gl_PointCoord.x * 9.0 + gl_PointCoord.y * 7.0));
      vec3 v = vW - cameraPosition; float d = length(v);
      vec3 col = mix(vK < 0.5 ? vec3(0.85, 0.62, 0.22) : vec3(0.42, 0.26, 0.06), waterColor(v / max(d, 1e-4)), 1.0 - exp(-0.25 * d));
      gl_FragColor = vec4(grade(col), a * vA);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/**
 * Hotspot 2, while it is shown: the amber trail on the floor (in the water shaders), flecks lifting off the
 * fill, haze drifting along the trail, the mussels in its path glowing, and the label.
 */
function createPlume(
  config: PlumeConfig,
  context: ModuleContext,
  uniforms: PlumeUniforms,
) {
  const { root, renderer, camera } = context;
  const casing = root.getObjectByName(config.casing) as Mesh | undefined;
  if (!casing?.isMesh) {
    console.warn(`[scene] Plume: ${config.casing} is missing`);
    return null;
  }
  const disposables: { dispose(): void }[] = [];
  const objects: Object3D[] = [];
  casing.updateMatrixWorld(true);
  const mouth = new Vector3(0, 0.8, 0).applyMatrix4(casing.matrixWorld);
  const axis = new Vector3(0, 1, 0).transformDirection(casing.matrixWorld);
  const direction = new Vector2(...config.direction).normalize();
  const source = mouth.clone().addScaledVector(axis, 0.035);
  uniforms.uPlume.value.set(source.x, source.y, source.z, 0);
  uniforms.uPlumeDir.value.set(
    direction.x,
    direction.y,
    config.width,
    config.length,
  );
  uniforms.uPlumeAxis.value.copy(axis);

  // The floor height along the trail.
  const ground: Mesh[] = [];
  root.traverse((object) => {
    if ((object as Mesh).isMesh && /^ENV_/.test(object.name))
      ground.push(object as Mesh);
  });
  root.updateMatrixWorld(true);
  const reach = config.length / 2;
  const trail = createTriangleFinder(ground)(
    new Vector3(
      mouth.x + direction.x * reach,
      mouth.y,
      mouth.z + direction.y * reach,
    ),
    reach + 1,
  );
  const down = new Vector3(0, -1, 0);
  for (let k = 0; k < 8; k++) {
    const s = (config.length * k) / 7;
    const [hit] = trail(
      new Vector3(
        mouth.x + direction.x * s,
        mouth.y + 2,
        mouth.z + direction.y * s,
      ),
      down,
    );
    uniforms.uPlumeH.value[k] = hit ? hit.point.y : mouth.y;
  }

  // Flecks (small, lift off and dissolve) and haze puffs (large, faint, drift along the trail).
  const FLECKS = 36;
  const PUFFS = 18;
  const count = FLECKS + PUFFS;
  const seeds = new Float32Array(count);
  const kinds = new Float32Array(count);
  const random = seededRandom(2);
  for (let i = 0; i < count; i++) {
    seeds[i] = random();
    kinds[i] = i < FLECKS ? 0 : 1;
  }
  const particleGeometry = new BufferGeometry();
  particleGeometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(count * 3), 3),
  );
  particleGeometry.setAttribute('seed', new BufferAttribute(seeds, 1));
  particleGeometry.setAttribute('kind', new BufferAttribute(kinds, 1));
  const particleUniforms = { ...context.uniforms, uScale: { value: 1 } };
  const particleMaterial = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: particleUniforms,
    vertexShader: PLUME_PARTICLE_GLSL.vertex,
    fragmentShader: context.waterGlsl + PLUME_PARTICLE_GLSL.fragment,
  });
  const particles = new Points(particleGeometry, particleMaterial);
  particles.frustumCulled = false;
  particles.visible = false;
  root.add(particles);
  objects.push(particles);
  disposables.push(particleGeometry, particleMaterial);

  const labelAt = new Vector3(
    mouth.x + direction.x * 0.2,
    mouth.y + 0.2,
    mouth.z + direction.y * 0.2,
  );
  const label = createLabel(context.overlay, config.label, true);
  let level = 0;
  let target = 0;

  return {
    /** Shows the made-visible layer while `anchor` is the plume's hotspot. */
    focus(anchor: string | null) {
      target = anchor === config.hotspot ? 1 : 0;
    },
    update(delta: number) {
      level += (target - level) * Math.min(1, delta * 1.2);
      if (target === 0 && level < 0.005) level = 0;
      uniforms.uPlume.value.w = level;
      particles.visible = level > 0 && casing.visible;
      particleUniforms.uScale.value =
        renderer.domElement.height /
        (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2));
      const shown = level > 0.5 && casing.visible;
      label.update(
        shown ? labelAt : null,
        camera,
        Math.min(1, (level - 0.5) * 3),
        true,
      );
    },
    dispose() {
      uniforms.uPlume.value.w = 0;
      label.dispose();
      for (const object of objects) object.removeFromParent();
      for (const item of disposables) item.dispose();
    },
  };
}

/** The dissolving fill at an open casing, shown at its hotspot. */
export function plume(config: PlumeConfig): SceneModule {
  return {
    name: 'plume',
    shader: {
      declarations: PLUME_DECLARATIONS_GLSL,
      tint: PLUME_TINT_GLSL,
      perMaterial: {
        // How strongly the plume tints it: the floor 1, mussels more (`userData.plumeK`), the rest not.
        uPlumeK: (options, data) => data.plumeK ?? (options.sand ? 1 : 0),
      },
    },
    setup(context) {
      const uniforms = createPlumeUniforms();
      Object.assign(context.uniforms, uniforms);
      let effect: ReturnType<typeof createPlume> = null;
      return {
        // The casing and the ground are in once every pack is.
        ready() {
          effect = createPlume(config, context, uniforms);
        },
        update(_seconds, delta) {
          effect?.update(delta);
        },
        focus(anchor) {
          effect?.focus(anchor);
        },
        dispose() {
          effect?.dispose();
        },
      };
    },
  };
}
