import type { BufferGeometry } from 'three';
import { expect, it } from 'vitest';
import { musselBed, musselClump, MUSSEL_SWITCHES } from './musselBed';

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
  const [recipe, ...rest] = musselBed().vegetation!;
  expect(rest).toEqual([]);
  expect(recipe!.match.test('VEG_Mussel_Clump_01')).toBe(true);
  expect(recipe!.match.test('VEG_Shell_01')).toBe(false);
});
