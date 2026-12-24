import {
  Matrix4,
  type BufferGeometry,
  type DataTexture,
  type InstancedMesh,
} from 'three';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from '@/engine/underwater/definition';
import {
  keepsClump,
  musselBed,
  musselClump,
  MUSSEL_SWITCHES,
  type Bed,
} from './musselBed';

const BED: Bed = { centre: [4.5, 4.5], radius: 1.9 };

const triangles = (geometry: BufferGeometry) => geometry.index!.count / 3;

it('costs less at every level, and stays the size of the clump up close', () => {
  const levels = [0, 1, 2, 3].map((level) => musselClump(1, level));
  expect(levels.map(triangles)).toEqual([408, 272, 144, 72]);
  const [near, ...far] = levels.map((geometry) => {
    geometry.computeBoundingBox();
    return geometry.boundingBox!;
  });
  for (const box of far) {
    expect(Math.abs(box.max.y - near!.max.y)).toBeLessThan(0.02);
    expect(Math.abs(box.max.x - near!.max.x)).toBeLessThan(0.02);
  }
});

it('gives each species its own clump, the same on every load', () => {
  const places = (seed: number) =>
    Array.from(musselClump(seed, 0).getAttribute('position').array);
  expect(places(1)).toEqual(places(1));
  expect(places(1)).not.toEqual(places(2));
});

it('stands in the sand, beaks down', () => {
  const geometry = musselClump(1, 0);
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  expect(min.y).toBeLessThan(0);
  expect(max.y).toBeGreaterThan(0.03);
  expect(max.y).toBeLessThan(0.08);
});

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

it('takes over the mussels only', () => {
  const [recipe, ...rest] = musselBed(BED).vegetation!;
  expect(rest).toEqual([]);
  expect(recipe!.match.test('VEG_Mussel_Clump_01')).toBe(true);
  expect(recipe!.match.test('VEG_Shell_01')).toBe(false);
});

it('thins out towards the rim, and leaves the piles of the pier alone', () => {
  const kept = (radius: number, y = 0) => {
    const all = Array.from({ length: 400 }, (_, i) =>
      new Matrix4().makeTranslation(
        4.5 + Math.cos(i) * radius,
        y,
        4.5 + Math.sin(i) * radius,
      ),
    );
    return all.filter((place) => keepsClump(place, BED)).length / all.length;
  };
  expect(kept(0.8)).toBe(1);
  expect(kept(1.4)).toBeGreaterThan(0.45);
  expect(kept(1.4)).toBeLessThan(0.85);
  expect(kept(2.5)).toBeGreaterThan(0.12);
  expect(kept(2.5)).toBeLessThan(0.38);
  expect(kept(2.5, 1)).toBe(1);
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
