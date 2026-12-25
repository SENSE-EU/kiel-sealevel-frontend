import {
  Box3,
  CanvasTexture,
  DoubleSide,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  NoColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  Vector4,
  type Mesh,
  type Object3D,
} from 'three';
import type {
  ModuleContext,
  SceneModule,
} from '@/engine/underwater/definition';
import { seeded } from '@/engine/underwater/random';

/** Every casing, the mine and the crate grow a thicker turf halo. */
const TURF_HALO = /^PROP_(Shell|Pile_Shell|Mine|Crate)/;
const TURF_POINTS = 32;

// Close-up sand (grain, mud patches, shell hash) and the red-brown algal turf: patchy beds of low bushy reds
// from a baked texture, thicker in ragged halos around the munitions, with sand showing between.
const GROUND_DECLARATIONS_GLSL = /* glsl */ `
uniform vec4 uTurfPts[32];
uniform sampler2D uTurfCol, uTurfNrm, uTurfORM;`;

const GROUND_ALBEDO_GLSL = /* glsl */ `
  float sDist = length(vWPos - cameraPosition);
  float sandK = 1.0 - smoothstep(1.2, 4.5, sDist);
  vec2 sp = vWPos.xz;
  float mac = vnoise(sp * 0.33 + 3.1) * 0.6 + vnoise(sp * 0.85 + 7.7) * 0.4;
  float mot = vnoise(sp * 3.1 + 1.3) * 0.6 + vnoise(sp * 7.3 + 5.1) * 0.4;
  vec3 mudTint = vec3(0.60, 0.60, 0.50), cleanTint = vec3(1.14, 1.10, 0.96);
  diffuseColor.rgb *= mix(mudTint, cleanTint, smoothstep(0.28, 0.78, mac)) * (0.86 + 0.28 * mot);
  float small = vnoise(sp * 2.4 + 11.3) * 0.6 + vnoise(sp * 5.5 + 4.2) * 0.3 + vnoise(sp * 12.0 + 2.9) * 0.1;
  float grp = smoothstep(0.38, 0.68, vnoise(sp * 0.35 + 7.9) * 0.75 + vnoise(sp * 0.9 + 3.1) * 0.25);
  float tbed = small * mix(0.55, 1.12, grp);
  float near = 0.0;
  for (int i = 0; i < 32; i++) {
    vec4 tp = uTurfPts[i];
    if (tp.w <= 0.0) continue;
    float dw = length(sp - tp.xz) + (vnoise(sp * 3.3 + float(i) * 1.7) - 0.5) * 0.55 * tp.w;
    near = max(near, 1.0 - smoothstep(tp.w * 0.15, tp.w, dw));
  }
  float nbreak = smoothstep(0.42, 0.62, vnoise(sp * 4.5 + 1.7) * 0.6 + vnoise(sp * 11.0 + 3.3) * 0.4);
  near *= mix(0.35, 1.0, nbreak);
  float tdense = smoothstep(0.30, 0.65, vnoise(sp * 0.8 + 21.7) * 0.7 + 0.3 * vnoise(sp * 3.1 + 4.4)) * 0.75 + 0.25 * near;
  vec2 tuv1 = sp * 2.0;
  vec2 tuv2 = mat2(0.80, -0.60, 0.60, 0.80) * sp * 1.43 + vec2(0.37, 0.71);
  float tmix = smoothstep(0.3, 0.7, vnoise(sp * 0.9 + 6.1));
  vec4 tcol = mix(texture2D(uTurfCol, tuv1), texture2D(uTurfCol, tuv2), tmix);
  vec4 torm = mix(texture2D(uTurfORM, tuv1), texture2D(uTurfORM, tuv2), tmix);
  float tcov = smoothstep(0.02, 0.06, dot(tcol.rgb, vec3(0.3, 0.5, 0.2)));
  float tl = clamp(dot(tcol.rgb, vec3(0.45, 0.4, 0.15)) * 7.0, 0.0, 1.0);
  float dens = smoothstep(0.40, 0.66, tbed + 0.55 * near);
  float th = clamp(0.55 * tl + 0.45 * torm.r, 0.0, 1.0) * tcov;
  float turfM = smoothstep(1.0 - dens - 0.05, 1.0 - dens + 0.05, th * 0.96 + 0.02);
  turfM *= mix(0.85 + 0.15 * tdense, 1.0, max(tcov, dens * dens));
  vec3 turfCol = mix(vec3(0.050, 0.030, 0.020), vec3(0.15, 0.090, 0.055), tl)
               * (0.6 + 0.4 * torm.r) * mix(1.0, 0.72, tdense * tdense)
               * mix(1.0, 0.7, smoothstep(0.0, 0.6, near));
  diffuseColor.rgb *= 1.12;
  float tv1 = smoothstep(0.15, 0.85, vnoise(sp * 1.8 + 31.7) * 0.6 + vnoise(sp * 4.7 + 13.1) * 0.4);
  float tv2 = vnoise(sp * 2.9 + 51.3);
  turfCol *= 0.3 + 1.7 * tv1 * tv1 + 0.25 * tv1;
  turfCol = mix(turfCol, turfCol * vec3(0.95, 1.55, 1.05), smoothstep(0.50, 0.80, tv2));
  turfCol = mix(turfCol, turfCol * vec3(1.6, 0.75, 0.75), smoothstep(0.45, 0.15, tv2) * 0.9);
  // The darkness under the mine is in the vertex colours. The sand has it already, the turf doesn't.
  vec3 light = vec3(1.0);
#if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
  light = vColor.rgb;
#endif
  turfCol *= light;
  float bush = smoothstep(0.03, 0.2, th);
  float core = smoothstep(0.45, 0.95, dens);
  vec3 gapCol = diffuseColor.rgb * vec3(0.52, 0.43, 0.32);
  gapCol = mix(gapCol, turfCol * 0.45, core);
  float twig = smoothstep(0.35, 0.7, tl) * bush;
  float rsel = smoothstep(0.50, 0.70, vnoise(sp * 3.4 + 17.3) * 0.65 + vnoise(sp * 9.0 + 2.2) * 0.35);
  vec3 redLine = light * vec3(0.30, 0.035, 0.028) * (0.6 + 0.4 * torm.r);
  float ang = vnoise(sp * 0.7 + 41.0) * 6.283;
  mat2 RL = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 rq = RL * sp;
  float ridge = 1.0 - abs(2.0 * vnoise(vec2(rq.x * 2.4, rq.y * 13.0) + 5.3) - 1.0);
  turfCol = mix(turfCol, redLine, twig * rsel * smoothstep(0.2, 0.6, dens));
  vec3 bedCol = mix(gapCol, turfCol, bush);
  float redP = smoothstep(0.56, 0.72, vnoise(sp * 2.6 + 17.3) * 0.7 + vnoise(sp * 7.5 + 2.2) * 0.3)
             * smoothstep(0.2, 0.6, dens);
  bedCol = mix(bedCol, redLine * 0.38 * (0.6 + 0.6 * tl), redP * (0.25 + 0.45 * bush));
  float strand = smoothstep(0.55, 0.95, ridge) * (0.55 + 0.45 * vnoise(sp * 6.0 + 3.7)) * rsel * smoothstep(0.2, 0.6, dens);
  bedCol = mix(bedCol, redLine * 0.38, strand * 0.6);
  float brownK = smoothstep(0.05, 0.55, dens) * (1.0 - min(1.0, turfM * 1.05));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.70, 0.56), brownK);
  diffuseColor.rgb = mix(diffuseColor.rgb, bedCol, min(1.0, turfM * 1.05));
  float hashK = (1.0 - smoothstep(3.0, 6.5, sDist)) * (0.35 + 0.65 * smoothstep(0.35, 0.8, mac)) * (1.0 - turfM);
  if (hashK > 0.0) {
    for (int layer = 0; layer < 2; layer++) {
      float sc = layer == 0 ? 11.0 : 23.0;
      float la = layer == 0 ? 0.61 : 2.17;
      mat2 R = mat2(cos(la), -sin(la), sin(la), cos(la));
      vec2 g = R * sp * sc + float(layer) * 31.7, gn = floor(g), gf = fract(g);
      float hh = h1(gn + 17.0);
      if (hh < (layer == 0 ? 0.70 : 0.60)) continue;
      vec2 o = 0.25 + 0.5 * h2(gn);
      float a2 = h1(gn + 5.0) * 6.283;
      vec2 q = mat2(cos(a2), -sin(a2), sin(a2), cos(a2)) * (gf - o);
      q.y *= 1.6 + 1.6 * h1(gn + 9.0);
      q.x *= 1.0 + 0.4 * sin(q.y * 9.0 + hh * 20.0);
      float rr = length(q), sz = 0.09 + 0.14 * h1(gn + 3.0);
      float fw = fwidth(rr) * 1.5;
      float m = 1.0 - smoothstep(sz - fw, sz + fw, rr);
      vec3 speck = h1(gn + 41.0) > 0.45 ? vec3(1.6, 1.55, 1.35) : vec3(0.58, 0.55, 0.47);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * speck, m * hashK * (0.6 + 0.4 * h1(gn + 7.0)));
    }
  }
  diffuseColor.rgb *= mix(1.0, 0.84 + 0.32 * vnoise(sp * 48.0 + 13.0) * vnoise(sp * 9.0), sandK);`;

const GROUND_NORMAL_GLSL = /* glsl */ `
  if (sandK > 0.0) {
    const float se = 0.006;
    float g0 = vnoise(sp * 70.0) * 0.6 + vnoise(sp * 160.0) * 0.4;
    float gx = vnoise((sp + vec2(se, 0.0)) * 70.0) * 0.6 + vnoise((sp + vec2(se, 0.0)) * 160.0) * 0.4;
    float gz = vnoise((sp + vec2(0.0, se)) * 70.0) * 0.6 + vnoise((sp + vec2(0.0, se)) * 160.0) * 0.4;
    vec3 dn = vec3(-(gx - g0), 0.0, -(gz - g0)) / se * 0.0045 * (1.0 - turfM);
    normal = normalize(normal + (viewMatrix * vec4(dn, 0.0)).xyz * sandK);
  }
  if (turfM > 0.0) {
    vec3 tn = mix(texture2D(uTurfNrm, tuv1).xyz, texture2D(uTurfNrm, tuv2).xyz, tmix) * 2.0 - 1.0;
    float tK = turfM * (1.0 - smoothstep(6.0, 16.0, length(vWPos - cameraPosition)));
    normal = normalize(normal + (viewMatrix * vec4(tn.x, 0.0, tn.y, 0.0)).xyz * 4.0 * tK);
  }`;

function canvasTexture(canvas: HTMLCanvasElement) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Hydroid turf strands: two tufts side by side, base at the bottom of the card. */
function makeFuzzTexture(size = 256, seed = 7) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const rnd = seeded(seed);
  const tones = [
    '#7d7150',
    '#8a7d58',
    '#6c6446',
    '#958660',
    '#66664a',
    '#9c8d66',
  ];
  g.lineCap = 'round';
  for (let half = 0; half < 2; half++) {
    const cx = size * (0.25 + 0.5 * half);
    for (let i = 0; i < 70; i++) {
      const x0 = cx + (rnd() - 0.5) * size * 0.16;
      const length = size * (0.35 + 0.6 * rnd());
      const bend = (rnd() - 0.5) * size * 0.16;
      g.strokeStyle = tones[Math.floor(rnd() * tones.length)]!;
      let px = x0;
      let py = size;
      for (let k = 1; k <= 10; k++) {
        const t = k / 10;
        const x = x0 + bend * t * t + Math.sin(t * 6 + i) * 2.0;
        const y = size - length * t;
        g.lineWidth = 1.6 * (1 - t) + 0.5;
        g.globalAlpha = 1.0 - 0.55 * t;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(x, y);
        g.stroke();
        if (k > 3 && rnd() < 0.18) {
          const branch = size * 0.06 * rnd();
          const dir = rnd() < 0.5 ? -1 : 1;
          g.lineWidth = 0.6;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + dir * branch, y - branch * 0.7);
          g.stroke();
        }
        px = x;
        py = y;
      }
    }
  }
  return canvasTexture(canvas);
}

/** Red-brown algal turf tufts: bushy, much-branched reds a few cm high, the odd orange fleck. */
function makeTurfTexture(size = 256, seed = 23) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const rnd = seeded(seed);
  const tones = [
    '#45201a',
    '#52261d',
    '#391c16',
    '#5f3527',
    '#462a1b',
    '#2f2118',
  ];
  g.lineCap = 'round';
  const twig = (
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    depth: number,
  ) => {
    const x2 = x + Math.sin(angle) * length;
    const y2 = y - Math.cos(angle) * length;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.stroke();
    if (depth > 0) {
      const n = 2 + (rnd() < 0.35 ? 1 : 0);
      for (let k = 0; k < n; k++)
        twig(
          x2,
          y2,
          angle + (rnd() - 0.5) * 1.3,
          length * (0.62 + 0.2 * rnd()),
          width * 0.72,
          depth - 1,
        );
    } else if (rnd() < 0.07) {
      g.fillStyle = '#c0753a';
      g.beginPath();
      g.arc(x2, y2, 1.6 + rnd() * 1.4, 0, 6.283);
      g.fill();
    }
  };
  for (let half = 0; half < 2; half++) {
    const cx = size * (0.25 + 0.5 * half);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = tones[Math.floor(rnd() * tones.length)]!;
      g.globalAlpha = 0.8 + 0.2 * rnd();
      twig(
        cx + (rnd() - 0.5) * size * 0.2,
        size,
        (rnd() - 0.5) * 0.7,
        size * (0.12 + 0.1 * rnd()),
        2.4,
        4,
      );
    }
  }
  return canvasTexture(canvas);
}

/**
 * The sea floor: close-up sand (grain, mud patches, shell hash) and the baked red-brown algal turf, thicker in
 * ragged halos around the munitions. The turf's textures are in the package's `tex/` folder.
 */
export const turfGround: SceneModule = {
  name: 'turf-ground',
  shader: {
    ground: {
      declarations: GROUND_DECLARATIONS_GLSL,
      albedo: GROUND_ALBEDO_GLSL,
      normal: GROUND_NORMAL_GLSL,
    },
  },
  setup(context: ModuleContext) {
    const loader = new TextureLoader();
    const turf = (file: string, srgb: boolean) => {
      const texture = loader.load(`${context.packageRoot}tex/${file}`);
      texture.wrapS = texture.wrapT = RepeatWrapping;
      texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
      texture.anisotropy = 8;
      return texture;
    };
    const textures: Texture[] = [
      turf('T_Turf_BaseColor.webp', true),
      turf('T_Turf_Normal.webp', false),
      turf('T_Turf_ORM.webp', false),
    ];
    const uniforms = {
      // Algal turf thickens around the munitions: xyz = footprint centre, w = radius (m), 0 = unused.
      uTurfPts: {
        value: Array.from({ length: TURF_POINTS }, () => new Vector4()),
      },
      uTurfCol: { value: textures[0]! },
      uTurfNrm: { value: textures[1]! },
      uTurfORM: { value: textures[2]! },
    };
    Object.assign(context.uniforms, uniforms);

    // Footprint centre and half the largest horizontal extent + 0.2 m, per prop.
    const halos = new Map<string, Vector4>();
    const box = new Box3();
    const centre = new Vector3();
    const size = new Vector3();
    return {
      prepare(pack: Object3D, kind) {
        if (kind === 'detail') return;
        pack.updateMatrixWorld(true);
        pack.traverse((object) => {
          if (!(object as Mesh).isMesh || !TURF_HALO.test(object.name)) return;
          box.setFromObject(object).getCenter(centre);
          box.getSize(size);
          halos.set(
            object.name,
            new Vector4(
              centre.x,
              centre.y,
              centre.z,
              Math.max(size.x, size.z) * 0.5 + 0.2,
            ),
          );
        });
        const slots = uniforms.uTurfPts.value;
        [...halos.values()]
          .slice(0, slots.length)
          .forEach((halo, i) => slots[i]!.copy(halo));
      },
      dispose() {
        for (const texture of textures) texture.dispose();
      },
    };
  },
};

/**
 * The hydroid turf and algal turf cards on the props (`VEG_Fuzz`, `VEG_Turf`) are alpha-tested strands drawn
 * into canvases at load, so there are no image files. Thin cards skip the shadow pass.
 */
export const fuzzTurfVegetation: SceneModule = {
  name: 'fuzz-turf-vegetation',
  vegetation: [
    {
      match: /^VEG_(Fuzz|Turf)/,
      castShadow: false,
      material(prototype, _sway, waterize) {
        const isTurf = prototype.name.startsWith('VEG_Turf');
        const material = new MeshStandardMaterial({
          map: isTurf ? textures.turf() : textures.fuzz(),
          alphaTest: 0.35,
          alphaToCoverage: true,
          side: DoubleSide,
          roughness: isTurf ? 0.95 : 0.9,
          metalness: 0,
        });
        waterize(material, { sway: isTurf ? 4.0 : 6.0 });
        return material;
      },
    },
  ],
  setup() {
    return { dispose: () => textures.dispose() };
  },
};

/** The card textures, drawn when first asked for and freed with the scene. */
const textures = (() => {
  let fuzz: CanvasTexture | null = null;
  let turf: CanvasTexture | null = null;
  return {
    fuzz: () => (fuzz ??= makeFuzzTexture()),
    turf: () => (turf ??= makeTurfTexture()),
    dispose() {
      fuzz?.dispose();
      turf?.dispose();
      fuzz = turf = null;
    },
  };
})();
