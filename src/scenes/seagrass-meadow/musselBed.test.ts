import {
  Matrix4,
  type BufferGeometry,
  type DataTexture,
  type InstancedMesh,
} from 'three';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from '@/engine/underwater/definition';
import { musselBed, musselClump, MUSSEL_SWITCHES, type Bed } from './musselBed';

const BED: Bed = { centre: [4.5, 4.5], radius: 1.9 };

it('has fully turned into the next level by the time that takes over', () => {
  const corners = (geometry: BufferGeometry, name: string) => {
    const at = geometry.getAttribute(name);
    return new Set(
      Array.from({ length: at.count }, (_, i) =>
        [at.getX(i), at.getY(i), at.getZ(i)].map((n) => n.toFixed(5)).join(),
      ),
    );
  };
  for (const level of [0, 1, 2]) {
    const turned = corners(musselClump(1, level), 'nextPosition');
    for (const corner of corners(musselClump(1, level + 1), 'position'))
      expect(turned, `level ${level}`).toContain(corner);
    expect(musselClump(1, level).getAttribute('nextUv').getZ(0)).toBeCloseTo(
      MUSSEL_SWITCHES[level]!,
    );
  }
  expect(musselClump(1, 3).getAttribute('nextUv').getZ(0)).toBe(0);
});

it('casts one soft shadow on the sand, away from the piles, and frees it', () => {
  const module = musselBed(BED);
  const recipe = module.vegetation![0]!;
  expect(recipe.castShadow).toBe(false);
  const instance = module.setup!({} as ModuleContext);
  const at = (x: number, y: number, z: number) =>
    new Matrix4().makeTranslation(x, y, z);
  recipe.instanced!({} as InstancedMesh, {
    name: 'VEG_Mussel_Clump_01',
    data: { sway: {}, instances: {} },
    matrices: [at(4.5, 0, 4.5), at(4.7, 0, 4.5), at(-6, 1, -4)],
  });
  instance.ready!();
  const map = module.shader!.uniforms!.uMusselShade!.value as DataTexture;
  const { data, width } = map.image;
  const shade = (x: number, z: number) =>
    data![
      Math.floor((z / 24 + 0.5) * width) * width +
        Math.floor((x / 24 + 0.5) * width)
    ]!;
  expect(shade(4.53, 4.485)).toBeGreaterThan(120);
  expect(shade(4.85, 4.5)).toBeGreaterThan(10);
  expect(shade(4.85, 4.5)).toBeLessThan(shade(4.53, 4.485));
  expect(shade(6, 4.5)).toBe(0);
  expect(shade(-6, -4)).toBe(0);
  const freed = vi.fn();
  map.addEventListener('dispose', freed);
  instance.dispose();
  expect(freed).toHaveBeenCalledOnce();
});
