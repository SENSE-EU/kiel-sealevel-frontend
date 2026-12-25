import type { SceneModule } from '@/engine/underwater/definition';
import { morph } from '@/engine/underwater/modules/morph';
import { mussels } from '@/engine/underwater/modules/mussels';
import { SHELL, shellColour } from '@/engine/underwater/modules/musselShell';
import { patchGeometry, type Patch } from '@/engine/underwater/modules/patches';

/** Where each simpler mussel starts, metres from the camera. */
export const MUSSEL_SWITCHES = [1, 2.4, 5];

/** The shell's outline from beak to broad end, in shares of its length: `at`, half height and half thickness. */
const OUTLINE = [
  [0, 0, 0],
  [0.035, 0.036, 0.046],
  [0.17, 0.105, 0.105],
  [0.36, 0.18, 0.15],
  [0.57, 0.24, 0.165],
  [0.76, 0.26, 0.148],
  [0.9, 0.222, 0.106],
  [0.975, 0.13, 0.056],
  [1, 0, 0],
] as const;

/** A smooth curve through the outline, `t` 0-1. */
function outline(t: number, what: 0 | 1 | 2) {
  const last = OUTLINE.length - 1;
  const x = Math.min(1, Math.max(0, t)) * last;
  const i = Math.min(last - 1, Math.floor(x));
  const f = x - i;
  const at = (k: number) => OUTLINE[Math.min(last, Math.max(0, k))]![what];
  const [p, a, b, n] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return (
    a +
    0.5 *
      f *
      (b - p + f * (2 * p - 5 * a + 4 * b - n + f * (3 * (a - b) + n - p)))
  );
}

/** One valve of a mussel that grows along +x from its beak at the origin, as the 3D team's does. */
function valve(side: 1 | -1, variant: number): Patch {
  const tint = SHELL[variant % SHELL.length]!;
  return {
    grid: [
      [8, 6],
      [8, 4],
      [4, 2],
      [2, 2],
    ],
    at(along, across, out) {
      const x = outline(along, 0);
      const height = outline(along, 1);
      const u = across * side;
      // The hinge side is straighter than the belly, and the whole shell a little curved.
      const z = height * (0.15 + 0.95 * u) - 0.1 * Math.sin(x * Math.PI);
      const bulge = Math.max(0, 1 - Math.abs(u) ** 2.3) ** 0.72;
      return out.set(x, side * outline(along, 2) * bulge, z);
    },
    colour(along, across) {
      const x = outline(along, 0);
      // Short of the end, so that the pale growing edge stays a thin line along the seam.
      return shellColour(tint, 1, x * 0.94, Math.abs(across) ** 6);
    },
  };
}

/** Each placement is one mussel: the seagrass meadow's shape and colours, rounder because visitors get closer. */
export function singleMussels(options: { plumeK: number }): SceneModule {
  const shared = mussels(options);
  return {
    ...shared,
    vegetation: shared.vegetation!.map((recipe) => ({
      ...recipe,
      geometry: ({ name }, level) => {
        const variant = Number(/\d+/.exec(name)?.[0] ?? 1) - 1;
        return patchGeometry(
          [valve(1, variant), valve(-1, variant)],
          level,
          MUSSEL_SWITCHES,
        );
      },
      material: (...source) => {
        const material = recipe.material!(...source);
        if (!material) return null;
        material.roughness = 0.46;
        material.color.multiplyScalar(0.42);
        morph(material, { textured: true, vary: 0.25 });
        return material;
      },
    })),
  };
}
