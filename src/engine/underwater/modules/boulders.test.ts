import {
  Group,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Vector3,
  type DataTexture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from '@/engine/underwater/definition';
import { boulders } from './boulders';

const stone = (x: number, size: number) =>
  new IcosahedronGeometry(1, 1)
    .scale(size, size * 0.5, size)
    .translate(x, 0.1, 0);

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

  const counts = [1, 7, 12].map((z) => {
    camera.position.set(0, 0, z);
    instance.update!(0, 0);
    return first!.geometry.drawRange.count / 3;
  });
  expect(new Set(counts).size).toBe(3);
  expect(counts).toEqual([...counts].sort((a, b) => b - a));
  expect(counts[0]).toBeLessThan(1300);

  const freed = vi.fn();
  for (const { geometry } of pack.children as Mesh[])
    geometry.addEventListener('dispose', freed);
  const shade = module.shader!.uniforms!.uBoulderShade!.value as DataTexture;
  expect(shade.image.width).toBeGreaterThan(1);
  shade.addEventListener('dispose', freed);
  instance.dispose();
  expect(freed).toHaveBeenCalledTimes(3);
});

it('draws many stones as one mesh and moves the plants on them to the new surface', () => {
  const module = boulders({ together: true, settle: true, stones: /^ENV_St/ });
  const pack = new Group();
  const plain = new Mesh(mergeGeometries([stone(0, 0.4), stone(2, 0.3)]));
  plain.name = 'ENV_Stones_Ch2';
  pack.add(plain);
  const instance = module.setup!({
    camera: new PerspectiveCamera(),
    waterize: () => {},
  } as unknown as ModuleContext);
  instance.prepare!(pack);
  expect(pack.children).toHaveLength(1);

  const onStone = new Matrix4().setPosition(2.05, 0.245, 0.03);
  const inSand = new Matrix4().setPosition(1, 0.1, 0);
  instance.settle!(onStone);
  instance.settle!(inSand);
  expect(new Vector3().setFromMatrixPosition(inSand).x).toBe(1);
  const plant = new Vector3().setFromMatrixPosition(onStone);
  const [surface] = new Raycaster(
    plant.clone().setY(2),
    new Vector3(0, -1, 0),
  ).intersectObject(pack.children[0]!);
  expect(Math.abs(surface!.point.y - plant.y)).toBeLessThan(0.01);
  instance.dispose();
});
