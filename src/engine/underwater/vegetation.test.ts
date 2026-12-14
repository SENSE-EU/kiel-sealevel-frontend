import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from './definition';
import { createVegetation } from './vegetation';

const prototype = (name: string) => {
  const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
  mesh.name = name;
  return mesh;
};
const placed = (...x: number[]) =>
  x.flatMap((at) => new Matrix4().makeTranslation(at, 0, 0).toArray());

function context() {
  const assigned: [string, Vector3][] = [];
  const fake = {
    chapters: [{ id: 'only', centre: new Vector3() }],
    assignChapter: (object: { name: string }, at: Vector3) =>
      assigned.push([object.name, at]),
    waterize: vi.fn(),
  } as unknown as ModuleContext;
  return { fake, assigned };
}

it('the first matching recipe wins and unmatched prototypes use the GLB material', () => {
  const prototypes = new Group();
  prototypes.add(prototype('VEG_Mussel_A'), prototype('VEG_Other'));
  const own = prototype('VEG_Other').material as MeshStandardMaterial;
  (prototypes.getObjectByName('VEG_Other') as Mesh).material = own;
  const marker = new MeshStandardMaterial();
  const later = vi.fn();
  const { fake, assigned } = context();
  const { group } = createVegetation(
    prototypes,
    {
      sway: { VEG_Other: 0.3 },
      instances: { VEG_Mussel_A: placed(0, 1), VEG_Other: placed(2) },
    },
    fake,
    [
      { match: /^VEG_Mussel/, material: () => marker },
      { match: /^VEG_/, material: later },
    ],
  );
  const mussel = group.getObjectByName('VEG_Mussel_A:only') as InstancedMesh;
  const other = group.getObjectByName('VEG_Other:only') as InstancedMesh;
  expect(mussel.material).toBe(marker);
  expect(later).toHaveBeenCalledOnce();
  expect(other.material).not.toBe(own);
  expect((other.material as MeshStandardMaterial).side).toBe(2);
  expect(fake.waterize).toHaveBeenCalledWith(other.material, { sway: 0.3 });
  expect(mussel.count).toBe(2);
  expect(assigned.map(([name]) => name).sort()).toEqual([
    'VEG_Mussel_A:only',
    'VEG_Other:only',
  ]);
});

it('a recipe that returns null falls back to the generic path', () => {
  const prototypes = new Group();
  prototypes.add(prototype('VEG_Mussel_A'));
  const { fake } = context();
  const { group } = createVegetation(
    prototypes,
    { sway: {}, instances: { VEG_Mussel_A: placed(0) } },
    fake,
    [{ match: /^VEG_Mussel/, material: () => null }],
  );
  const mesh = group.getObjectByName('VEG_Mussel_A:only') as InstancedMesh;
  expect(fake.waterize).toHaveBeenCalledWith(mesh.material, { sway: 0 });
});

it('one-batch recipes are not split by chapter and stay out of the chapters', () => {
  const prototypes = new Group();
  prototypes.add(prototype('FAUNA_Herring'));
  const { fake, assigned } = context();
  const seen = vi.fn();
  const { group } = createVegetation(
    prototypes,
    { sway: {}, instances: { FAUNA_Herring: placed(0, 30) } },
    fake,
    [
      {
        match: /^FAUNA_/,
        oneBatch: true,
        castShadow: false,
        instanced: seen,
      },
    ],
  );
  const mesh = group.getObjectByName('FAUNA_Herring:all') as InstancedMesh;
  expect(mesh.castShadow).toBe(false);
  expect(assigned).toEqual([]);
  expect(seen.mock.calls[0]![1].matrices).toHaveLength(2);
});
