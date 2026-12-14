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

function twice(options: Parameters<typeof createVegetation>[4]) {
  const prototypes = new Group();
  prototypes.add(prototype('VEG_Shell_01'), prototype('VEG_Eelgrass_01'));
  const { fake } = context();
  return createVegetation(
    prototypes,
    {
      sway: {},
      instances: {
        VEG_Shell_01: placed(0.5, 1.5, 4.5),
        VEG_Eelgrass_01: placed(0.5, 1.5),
      },
    },
    fake,
    [{ match: /^VEG_Eelgrass/, instanceColour: () => [1, 0.5, 0.25] }],
    options,
  );
}

it('cells split instances 4 m apart', () => {
  const { group } = twice({ cellSize: 4 });
  const names = group.children
    .map((child) => child.name)
    .filter((name) => name.startsWith('VEG_Shell'))
    .sort();
  expect(names).toEqual(['VEG_Shell_01:0_0', 'VEG_Shell_01:1_0']);
});

it('LOD hides far cells and brings them back', () => {
  const { group, update } = twice({
    cellSize: 4,
    lod: [[/^VEG_Shell/, 6]],
  });
  const shell = group.getObjectByName('VEG_Shell_01:0_0') as InstancedMesh;
  update(new Vector3(9, 0, 0));
  expect(shell.visible).toBe(false);
  update(new Vector3(6, 0, 0));
  expect(shell.visible).toBe(true);
  // Species with no LOD pattern are never culled.
  const grass = group.getObjectByName('VEG_Eelgrass_01:0_0') as InstancedMesh;
  update(new Vector3(500, 0, 0));
  expect(grass.visible).toBe(true);
});

it('per-instance colours are set when the recipe has them', () => {
  const { group } = twice({ cellSize: 4 });
  const grass = group.getObjectByName('VEG_Eelgrass_01:0_0') as InstancedMesh;
  const shell = group.getObjectByName('VEG_Shell_01:0_0') as InstancedMesh;
  expect(grass.instanceColor).not.toBeNull();
  expect(shell.instanceColor).toBeNull();
});
