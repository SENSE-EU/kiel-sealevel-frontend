import {
  CanvasTexture,
  ClampToEdgeWrapping,
  DoubleSide,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type MeshStandardMaterial,
} from 'three';
import type { SceneModule } from '../definition';
import { seeded } from '../random';

/**
 * Blue-mussel shells: U runs from the umbo to the margin, so growth lines run along constant U. Fine faint
 * growth lines, three darker growth checks, a brownish rim, a worn paler umbo; a normal map for the relief.
 */
export function makeMusselTextures(w = 256, h = 64, seed = 11) {
  const rnd = seeded(seed);
  const height = new Float32Array(w * h);
  const albedo = new Float32Array(w * h);
  const jitter = Array.from({ length: 40 }, () => rnd());
  const scratch = Array.from({ length: h }, () => rnd());
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const v = (y + 0.5) / h;
      const ph =
        44 * Math.pow(u, 0.7) + 0.15 * Math.sin(v * Math.PI * 4 + u * 9);
      const f = ph - Math.floor(ph);
      const fine = Math.exp(-Math.pow((f - 0.05) / 0.12, 2));
      let checks = 0;
      for (const c of [
        0.38 + 0.06 * jitter[1]!,
        0.62 + 0.05 * jitter[2]!,
        0.84 + 0.04 * jitter[3]!,
      ])
        checks += Math.exp(-Math.pow((u - c) / 0.012, 2));
      const rim = Math.max(0, (u - 0.93) / 0.07);
      const umbo = Math.max(0, 1 - u / 0.16);
      height[y * w + x] =
        -0.12 * fine - 0.35 * checks + 0.02 * (scratch[y]! - 0.5);
      albedo[y * w + x] =
        1.0 -
        0.07 * fine -
        0.22 * checks +
        0.18 * umbo -
        0.08 * rim +
        0.03 * (scratch[y]! - 0.5);
    }
  const make = (
    fill: (i: number, data: Uint8ClampedArray, o: number) => void,
    srgb: boolean,
  ) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d')!;
    const image = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) fill(i, image.data, i * 4);
    g.putImageData(image, 0, 0);
    const texture = new CanvasTexture(canvas);
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = RepeatWrapping;
    texture.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    texture.anisotropy = 4;
    return texture;
  };
  const colour = make((i, d, o) => {
    const a = Math.max(0, Math.min(1, albedo[i]!)) * 255;
    d[o] = d[o + 1] = d[o + 2] = a;
    d[o + 3] = 255;
  }, true);
  const n = new Vector3();
  const normal = make((i, d, o) => {
    const x = i % w;
    const y = (i / w) | 0;
    const du =
      height[y * w + Math.min(w - 1, x + 1)]! -
      height[y * w + Math.max(0, x - 1)]!;
    const dv =
      height[((y + 1) % h) * w + x]! - height[((y - 1 + h) % h) * w + x]!;
    n.set(-du * 2.2, -dv * 2.2, 1).normalize();
    d[o] = (n.x * 0.5 + 0.5) * 255;
    d[o + 1] = (n.y * 0.5 + 0.5) * 255;
    d[o + 2] = (n.z * 0.5 + 0.5) * 255;
    d[o + 3] = 255;
  }, false);
  return { colour, normal };
}

/**
 * Blue-mussel clumps (`VEG_Mussel*`) get the shared shell textures. Prototypes without UVs keep their GLB
 * material. `plumeK` is how strongly the dissolved-explosive plume lights them, where a scene has one.
 */
export function mussels(options: { plumeK?: number } = {}): SceneModule {
  let textures: ReturnType<typeof makeMusselTextures> | null = null;
  return {
    name: 'mussels',
    vegetation: [
      {
        match: /^VEG_Mussel/,
        material(prototype, sway, waterize) {
          if (!prototype.geometry.attributes.uv) return null;
          textures ??= makeMusselTextures();
          const material = (prototype.material as MeshStandardMaterial).clone();
          material.side = DoubleSide;
          material.map = textures.colour;
          material.normalMap = textures.normal;
          material.normalScale.set(0.45, 0.45);
          material.color.setRGB(1.12, 1.14, 1.3);
          material.roughness = 0.62;
          if (options.plumeK !== undefined)
            material.userData.plumeK = options.plumeK;
          waterize(material, { sway });
          return material;
        },
      },
    ],
    setup() {
      return {
        dispose() {
          textures?.colour.dispose();
          textures?.normal.dispose();
          textures = null;
        },
      };
    },
  };
}
