import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Vector3,
} from 'three';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from '@/engine/underwater/definition';
import { casing } from './casing';

/** A pack with the casing lying on the sea floor, and two more of it in the pile. */
function setUp() {
  const pack = new Group();
  const floor = new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2));
  floor.name = 'ENV_Seabed_c1';
  const model = new Mesh(
    new BoxGeometry(0.8, 2, 0.9),
    new MeshStandardMaterial(),
  );
  model.name = 'PROP_Shell_155mm_01';
  // Lying down: its -z is up, as in the package.
  model.rotation.x = Math.PI / 2;
  model.scale.setScalar(0.19);
  const copies = new InstancedMesh(model.geometry, model.material, 2);
  copies.setMatrixAt(0, new Matrix4().makeTranslation(3, 0, 0));
  copies.setMatrixAt(1, new Matrix4().makeTranslation(-3, 0, 0));
  pack.add(floor, model, copies);
  const camera = new PerspectiveCamera();
  const instance = casing(model.name).setup!({
    camera,
    waterize: () => {},
  } as unknown as ModuleContext);
  const old = model.geometry;
  old.computeBoundingBox();
  instance.prepare!(pack, 'pack');
  return { instance, camera, model, copies, old };
}

it('replaces the casing and its copies, keeps the box the camera frames, and frees everything', () => {
  const { instance, camera, model, copies, old } = setUp();
  expect(model.geometry).not.toBe(old);
  expect(copies.geometry).not.toBe(old);
  expect(model.geometry.boundingBox).toEqual(old.boundingBox);

  const near = model.geometry;
  camera.position.set(0, 0, 5);
  instance.update!(0, 0);
  const far = model.geometry;
  expect(near.index!.count / 3).toBeLessThan(12_000);
  expect(far.index!.count).toBeLessThan(near.index!.count * 0.7);

  const freed = vi.fn();
  for (const geometry of [near, far, copies.geometry])
    geometry.addEventListener('dispose', freed);
  (model.material as MeshStandardMaterial).addEventListener('dispose', freed);
  instance.dispose();
  expect(freed).toHaveBeenCalledTimes(4);
});

it('moves the mussels on it to the new steel and leaves the others', () => {
  const { instance } = setUp();
  const onCasing = new Matrix4().setPosition(0.01, 0.1, -0.05);
  const onFloor = new Matrix4().setPosition(1, 0, 1);
  instance.settle!(onCasing);
  instance.settle!(onFloor);
  expect(new Vector3().setFromMatrixPosition(onFloor)).toEqual(
    new Vector3(1, 0, 1),
  );
  // The tube's radius is about 0.41 units of 0.19 m.
  const { x, y } = new Vector3().setFromMatrixPosition(onCasing);
  expect(Math.hypot(x, y)).toBeCloseTo(0.41 * 0.19, 1.5);
});
