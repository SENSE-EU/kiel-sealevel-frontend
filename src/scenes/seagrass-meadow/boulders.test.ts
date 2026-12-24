import {
  Group,
  IcosahedronGeometry,
  Mesh,
  PerspectiveCamera,
  type BufferGeometry,
  type DataTexture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from '@/engine/underwater/definition';
import { boulders, createBoulder, splitStones } from './boulders';

const stone = (x: number, size: number) =>
  new IcosahedronGeometry(1, 1)
    .scale(size, size * 0.5, size)
    .translate(x, 0.1, 0);
const bounds = (geometry: BufferGeometry) => {
  geometry.computeBoundingBox();
  return geometry.boundingBox!;
};

it('takes the stones apart', () => {
  const stones = splitStones(mergeGeometries([stone(-2, 0.4), stone(3, 0.2)]));
  expect(stones).toHaveLength(2);
  expect(stones[0]!.centre.x).toBeCloseTo(-2);
  expect(stones[1]!.centre.x).toBeCloseTo(3);
  expect(stones[1]!.half.x).toBeCloseTo(0.2, 1);
});

it('keeps the top where the seaweed grows and goes down into the sand', () => {
  const [original] = splitStones(stone(0, 0.5));
  for (let seed = 1; seed <= 10; seed++) {
    const { min, max } = bounds(createBoulder(original!, seed, 7));
    expect(Math.abs(max.y - 0.35), `seed ${seed}`).toBeLessThan(0.03);
    expect(min.y, `seed ${seed}`).toBeLessThan(-0.15 - 0.1);
    for (const side of [max.x, -min.x, max.z, -min.z]) {
      expect(side, `seed ${seed}`).toBeGreaterThan(0.35);
      expect(side, `seed ${seed}`).toBeLessThan(0.62);
    }
  }
});

it('replaces the stones, lowers their detail with distance and frees everything', () => {
  const module = boulders();
  const camera = new PerspectiveCamera();
  const pack = new Group();
  const plain = new Mesh(mergeGeometries([stone(0, 0.4), stone(1, 0.3)]));
  plain.name = 'ENV_Stones';
  pack.add(plain);
  const instance = module.setup!({
    camera,
    waterize: () => {},
  } as unknown as ModuleContext);
  instance.prepare!(pack);
  const [first] = pack.children as Mesh[];
  expect(pack.children).toHaveLength(2);
  expect(plain.parent).toBeNull();

  const seen = new Set<BufferGeometry>();
  const counts = [1, 7, 12].map((z) => {
    camera.position.set(0, 0, z);
    instance.update!(0, 0);
    seen.add(first!.geometry);
    return first!.geometry.index!.count / 3;
  });
  expect(seen.size).toBe(3);
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
  expect(counts[0]).toBeLessThan(1300);

  const freed = vi.fn();
  for (const geometry of seen) geometry.addEventListener('dispose', freed);
  const shade = module.shader!.uniforms!.uBoulderShade!.value as DataTexture;
  expect(shade.image.width).toBeGreaterThan(1);
  shade.addEventListener('dispose', freed);
  instance.dispose();
  expect(freed).toHaveBeenCalledTimes(4);
});

it('does nothing in a package without stones', () => {
  const instance = boulders().setup!({
    camera: new PerspectiveCamera(),
    waterize: () => {},
  } as unknown as ModuleContext);
  expect(() => {
    instance.prepare!(new Group());
    instance.update!(0, 0);
    instance.dispose();
  }).not.toThrow();
});
