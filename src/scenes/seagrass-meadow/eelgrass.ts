import {
  CanvasTexture,
  DoubleSide,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Texture,
} from 'three';
import type { SceneModule } from '@/engine/underwater/definition';

/**
 * Eelgrass card texture (`VEG_EelgrassCard_*`): Zostera blades painted on a transparent canvas, two sets side by
 * side (u 0-0.5 and 0.5-1). Blades 4-8 mm wide, ribbon-like, slightly curved, darker at the sediment, yellow-green
 * toward the light, epiphyte-browned tips; a few short young blades. Procedural: no photo, no bought texture.
 * Ported from the S2 viewer (4 Dec 2026).
 */
export function makeEelgrassTexture(w = 512, h = 1024, seed = 5): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.lineCap = 'round';
  for (let half = 0; half < 2; half++) {
    const x0 = (half * w) / 2;
    const hw = w / 2;
    const n = 11;
    for (let i = 0; i < n; i++) {
      const bx = x0 + hw * (0.12 + (0.76 * (i + rnd() * 0.8)) / n);
      // Ragged canopy top, not a hairbrush edge.
      const len = h * (i % 4 === 3 ? 0.28 + 0.2 * rnd() : 0.45 + 0.53 * rnd());
      const bend = (rnd() - 0.35) * hw * 0.22;
      const wid = 3.2 + 2.6 * rnd();
      const top = h - len;
      const grad = g.createLinearGradient(0, h, 0, top);
      const tipBrown = rnd() < 0.6;
      grad.addColorStop(0, '#22351a');
      grad.addColorStop(0.25, '#3d5a22');
      grad.addColorStop(0.7, '#62832f');
      grad.addColorStop(0.9, tipBrown ? '#7d7a3a' : '#7c9a3a');
      grad.addColorStop(1, tipBrown ? '#6e5b31' : '#86a043');
      g.strokeStyle = grad;
      g.lineWidth = wid;
      g.beginPath();
      g.moveTo(bx, h + 2);
      g.bezierCurveTo(
        bx,
        h - len * 0.4,
        bx + bend * 0.6,
        top + len * 0.3,
        bx + bend,
        top + wid,
      );
      g.stroke();
      // Midline (darker vein).
      g.strokeStyle = 'rgba(20, 30, 10, 0.35)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(bx, h);
      g.bezierCurveTo(
        bx,
        h - len * 0.4,
        bx + bend * 0.6,
        top + len * 0.3,
        bx + bend,
        top + wid * 2,
      );
      g.stroke();
      // Epiphyte specks on the upper blade.
      for (let k = 0; k < 6; k++) {
        const t = 0.55 + 0.45 * rnd();
        const yy = h - len * t;
        const xx = bx + bend * Math.pow(t, 1.8) + (rnd() - 0.5) * wid * 0.6;
        g.fillStyle = `rgba(${(120 + 40 * rnd()) | 0}, ${(105 + 30 * rnd()) | 0}, 60, 0.55)`;
        g.fillRect(xx, yy, 1.4, 1.4);
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A stable pseudo-random number in [0, 1) from two inputs. */
const hash = (a: number, b: number) => {
  const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Per-clump tint: yellow-green new growth to dark older blades. */
export const eelgrassTint = (index: number): [number, number, number] => {
  const r = hash(index, 7);
  const b = 0.8 + 0.4 * hash(index, 3);
  return [b * (0.9 + 0.25 * r), b * (0.97 + 0.08 * r), b * (0.98 - 0.25 * r)];
};

/**
 * The meadow's eelgrass: alpha-tested painted cards (alpha-to-coverage gives soft edges with MSAA) and the
 * modelled blades, each clump tinted on its own. Thin cards and shells skip the shadow pass.
 */
export const eelgrass: SceneModule = {
  name: 'eelgrass',
  vegetation: [
    {
      match: /^VEG_EelgrassCard/,
      castShadow: false,
      instanceColour: eelgrassTint,
      material: (_prototype, sway, waterize) => {
        const material = new MeshStandardMaterial({
          map: texture(),
          alphaTest: 0.4,
          alphaToCoverage: true,
          vertexColors: true,
          side: DoubleSide,
          roughness: 0.55,
          metalness: 0,
        });
        waterize(material, { sway: sway || 0.22 });
        return material;
      },
    },
    { match: /^VEG_Eelgrass/, castShadow: false, instanceColour: eelgrassTint },
    { match: /^VEG_Shell/, castShadow: false },
  ],
  setup() {
    return {
      dispose() {
        cardTexture?.dispose();
        cardTexture = null;
      },
    };
  },
};

// Made when the first card material is, and freed with the scene.
let cardTexture: Texture | null = null;
const texture = () => (cardTexture ??= makeEelgrassTexture());
