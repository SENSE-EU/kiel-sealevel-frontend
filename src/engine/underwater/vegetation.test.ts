import {
  BoxGeometry,
  BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from './definition';
import { simplifyGeometry } from './simplify';
import { createVegetation } from './vegetation';

vi.mock('./simplify', () => ({ simplifyGeometry: vi.fn() }));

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

it('leaves out the placements a recipe does not keep', () => {
  const prototypes = new Group();
  prototypes.add(prototype('VEG_Shell'));
  const { group } = createVegetation(
    prototypes,
    { sway: {}, instances: { VEG_Shell: placed(0, 1, 2) } },
    context().fake,
    [{ match: /^VEG_Shell/, keep: ({ elements }) => elements[12] !== 1 }],
  );
  const mesh = group.getObjectByName('VEG_Shell:only') as InstancedMesh;
  const at = new Matrix4();
  expect(mesh.count).toBe(2);
  mesh.getMatrixAt(1, at);
  expect(at.elements[12]).toBe(2);
});

it('per-instance colours are set when the recipe has them', () => {
  const { group } = twice({ cellSize: 4 });
  const grass = group.getObjectByName('VEG_Eelgrass_01:0_0') as InstancedMesh;
  const shell = group.getObjectByName('VEG_Shell_01:0_0') as InstancedMesh;
  expect(grass.instanceColor).not.toBeNull();
  expect(shell.instanceColor).toBeNull();
});

it('a planted species is handed over and not drawn', () => {
  const prototypes = new Group();
  prototypes.add(prototype('VEG_Eelgrass_01'), prototype('VEG_Shell_01'));
  const { fake } = context();
  const plant = vi.fn();
  const { group } = createVegetation(
    prototypes,
    {
      sway: {},
      instances: { VEG_Eelgrass_01: placed(0, 3), VEG_Shell_01: placed(1) },
    },
    fake,
    [{ match: /^VEG_Eelgrass/, plant }],
  );
  expect(group.children.map(({ name }) => name)).toEqual(['VEG_Shell_01:only']);
  expect(plant).toHaveBeenCalledOnce();
  const source = plant.mock.calls[0]![0] as { matrices: Matrix4[] };
  expect(source).toMatchObject({
    name: 'VEG_Eelgrass_01',
    prototype: prototypes.children[0],
  });
  expect(source.matrices.map((m) => m.elements[12])).toEqual([0, 3]);
});

const simplify: NonNullable<Parameters<typeof createVegetation>[4]> = {
  cellSize: 4,
  simplify: [
    [
      /^VEG_Shell/,
      [
        { from: 0.4, ratio: 0.6 },
        { from: 2, ratio: 0.35 },
      ],
    ],
  ],
};

/** Shells at x = 0.5 and 1.5 share cell 0_0; how many each of its meshes draws, full detail first. */
const drawnIn = (group: Group) =>
  ['', ':1', ':2'].map(
    (level) =>
      (
        group.getObjectByName(`VEG_Shell_01:0_0${level}`) as
          InstancedMesh | undefined
      )?.count,
  );

it('keeps full geometry until the copies are ready, then swaps plant by plant', async () => {
  const [middle, low] = [new BufferGeometry(), new BufferGeometry()];
  vi.mocked(simplifyGeometry).mockImplementation(async (_, ratio) =>
    ratio === 0.6 ? middle : low,
  );
  const { group, update } = twice(simplify);
  const at = (x: number) => update(new Vector3(x, 0, 0));
  at(50);
  expect(drawnIn(group)).toEqual([2, undefined, undefined]);
  await vi.waitFor(() => {
    at(50);
    expect(drawnIn(group)).toEqual([0, 0, 2]);
  });
  const mesh = (level: number) =>
    group.getObjectByName(`VEG_Shell_01:0_0:${level}`) as InstancedMesh;
  expect(mesh(1).geometry).toBe(middle);
  expect(mesh(2).geometry).toBe(low);
  // 0.3 m from the second shell and 1.3 m from the first.
  at(1.8);
  expect(drawnIn(group)).toEqual([1, 1, 0]);
  const matrix = new Matrix4();
  mesh(1).getMatrixAt(0, matrix);
  expect(matrix.elements[12]).toBe(0.5);
  at(3);
  expect(drawnIn(group)).toEqual([0, 1, 1]);
  at(1);
  expect(drawnIn(group)).toEqual([0, 2, 0]);
});

it('keeps full geometry when simplifying fails', async () => {
  vi.mocked(simplifyGeometry).mockRejectedValue(new Error('no WebAssembly'));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { group, update } = twice(simplify);
  update(new Vector3(50, 0, 0));
  await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
  update(new Vector3(50, 0, 0));
  expect(drawnIn(group)).toEqual([2, undefined, undefined]);
  warn.mockRestore();
});

it('draws the shapes a recipe makes, at every distance, and disposes them', async () => {
  vi.mocked(simplifyGeometry).mockClear();
  const shapes = [0, 1, 2].map(() => new BoxGeometry());
  const freed = vi.fn();
  for (const shape of shapes) shape.addEventListener('dispose', freed);
  const prototypes = new Group();
  prototypes.add(prototype('VEG_Shell_01'));
  const { fake } = context();
  const { group, update, dispose } = createVegetation(
    prototypes,
    { sway: {}, instances: { VEG_Shell_01: placed(0.5, 1.5) } },
    fake,
    [{ match: /^VEG_Shell/, geometry: (_, level) => shapes[level]! }],
    simplify,
  );
  const mesh = (level: string) =>
    group.getObjectByName(`VEG_Shell_01:0_0${level}`) as InstancedMesh;
  expect(mesh('').geometry).toBe(shapes[0]);
  update(new Vector3(50, 0, 0));
  await vi.waitFor(() => expect(mesh(':2')).toBeDefined());
  expect(mesh(':1').geometry).toBe(shapes[1]);
  expect(mesh(':2').geometry).toBe(shapes[2]);
  expect(simplifyGeometry).not.toHaveBeenCalled();
  dispose();
  expect(freed).toHaveBeenCalledTimes(3);
});
