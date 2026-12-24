import {
  BoxGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  type DataTexture,
  type InstancedBufferGeometry,
  type Object3D,
} from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type {
  ModuleContext,
  ModuleInstance,
  SceneModule,
} from '@/engine/underwater/definition';
import { modulesFor } from '@/engine/underwater/scenePackage';
import { CAP } from './detail';
import { definition } from './index';
import { meadow } from './meadow';

let reducedMotion = false;
beforeEach(() => {
  reducedMotion = false;
  vi.stubGlobal('window', {
    matchMedia: () => ({ matches: reducedMotion }),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** A prototype `height` tall, standing on the ground. */
const prototype = (height: number) =>
  new Mesh(
    new BoxGeometry(0.1, height, 0.1).translate(0, height / 2, 0),
    new MeshStandardMaterial(),
  );

/** The camera looks down -z from 1 m up, at a scene in the same coordinates. */
function open(module: SceneModule, phone = false) {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1.6, 0.05, 12.5);
  camera.position.y = 1;
  camera.updateMatrixWorld();
  const context = {
    root: scene,
    scene,
    camera,
    phone,
    renderer: { domElement: { height: 800 } },
    waterize: () => {},
  } as unknown as ModuleContext;
  const instance = module.setup!(context);
  return { scene, camera, instance };
}

function plant(module: SceneModule, name: string, places: [number, number][]) {
  module.vegetation!.find(({ match }) => match.test(name))!.plant!({
    prototype: prototype(0.5),
    name,
    matrices: places.map(([x, z]) =>
      new Matrix4().makeScale(1, 2, 1).setPosition(x, 0, z),
    ),
  });
}

/** Clumps drawn, and triangles in them, over every level. */
function drawn(scene: Object3D, prefix = 'BLADES') {
  let clumps = 0;
  let triangles = 0;
  scene.traverse((object) => {
    if (!object.name.startsWith(prefix)) return;
    const geometry = (object as Mesh).geometry as InstancedBufferGeometry;
    clumps += geometry.instanceCount;
    triangles += (geometry.index!.count / 3) * geometry.instanceCount;
  });
  return { clumps, triangles };
}

/** The map that shades the sea floor under the grass. */
const density = (module: SceneModule) =>
  module.shader!.uniforms!.uMeadowDensity!.value as DataTexture;

const patch = (count: number): [number, number][] =>
  Array.from({ length: count }, (_, i) => [
    ((i % 40) - 20) * 0.02,
    -1.5 - Math.floor(i / 40) * 0.02,
  ]);
/** A mesh of 60,000 triangles. */
const heavy = (z: number) => {
  const mesh = new Mesh(
    new PlaneGeometry(1, 1, 300, 100),
    new MeshBasicMaterial(),
  );
  mesh.position.set(0, 1, z);
  mesh.updateMatrixWorld();
  return mesh;
};

it('takes over cards, modelled blades and planted shoots, but not litter', () => {
  const owner = (name: string) =>
    meadow().vegetation!.find(({ match }) => match.test(name))!;
  for (const name of [
    'VEG_EelgrassCard_01',
    'VEG_Eelgrass_04',
    'VEG_EelgrassShoot_01',
  ])
    expect(owner(name).plant, name).toBeDefined();
  for (const name of ['VEG_EelgrassLitter_01', 'VEG_Shell_01'])
    expect(owner(name).plant, name).toBeUndefined();
});

it('stands at 90% of the placed height, planted shoots at full height', () => {
  const module = meadow();
  const { scene, instance } = open(module);
  plant(module, 'VEG_EelgrassCard_01', [[0, -3]]);
  plant(module, 'VEG_EelgrassShoot_01', [[0, -3]]);
  instance.ready!();
  instance.update!(0, 0);
  const height = (prefix: string) => {
    let found = 0;
    scene.traverse((object) => {
      if (!object.name.startsWith(prefix)) return;
      const { instanceCount, attributes } = (object as Mesh)
        .geometry as InstancedBufferGeometry;
      if (instanceCount) found = attributes.clump!.getW(0);
    });
    return found;
  };
  expect(height('BLADES')).toBeCloseTo(0.9);
  expect(height('PLANTED')).toBeCloseTo(1);
});

it('stays under the cap by lowering detail, and draws every clump still', () => {
  const module = meadow();
  const { scene, instance } = open(module);
  plant(module, 'VEG_EelgrassCard_01', patch(800));
  instance.ready!();
  instance.update!(0, 0);
  const free = drawn(scene);
  const other = heavy(-5);
  scene.add(other);
  instance.update!(0, 0.016);
  const held = drawn(scene);
  expect(free.triangles + 60_000).toBeGreaterThan(CAP.desktop);
  expect(held.triangles + 60_000).toBeLessThanOrEqual(CAP.desktop);
  expect(held.clumps).toBe(free.clumps);

  // Hidden or behind the camera, the other mesh costs nothing.
  other.visible = false;
  instance.update!(0, 0);
  expect(drawn(scene)).toEqual(free);
  other.visible = true;
  other.position.z = 5;
  other.updateMatrixWorld();
  instance.update!(0, 0);
  expect(drawn(scene)).toEqual(free);
});

it('draws less when the device cannot keep up', () => {
  const module = meadow();
  const { scene, instance } = open(module, true);
  plant(module, 'VEG_EelgrassCard_01', patch(100));
  instance.ready!();
  instance.update!(0, 0);
  const before = drawn(scene);
  instance.setDetail!(0.45);
  instance.update!(0, 0);
  expect(drawn(scene).triangles).toBeLessThan(before.triangles);
  expect(drawn(scene).clumps).toBe(before.clumps);
});

it('opens without vegetation', () => {
  const module = meadow();
  const { scene, instance } = open(module);
  expect(() => {
    instance.ready!();
    instance.update!(0, 0.016);
    instance.dispose();
  }).not.toThrow();
  expect(drawn(scene).clumps).toBe(0);
});

it('frees what it made', () => {
  const module = meadow();
  const { scene, instance } = open(module);
  plant(module, 'VEG_EelgrassCard_01', patch(50));
  instance.ready!();
  instance.update!(0, 0);
  const freed: string[] = [];
  const made: string[] = [];
  scene.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    made.push(mesh.name);
    mesh.geometry.addEventListener('dispose', () => freed.push(mesh.name));
  });
  const onDispose = vi.fn();
  density(module).addEventListener('dispose', onDispose);
  (instance as ModuleInstance).dispose();
  expect(made.length).toBeGreaterThan(0);
  expect(freed).toEqual(made);
  expect(onDispose).toHaveBeenCalledOnce();
  expect(scene.children).toHaveLength(0);
});

it('a visit left while it was loading does not touch the next one', () => {
  const visit = () => {
    const module = modulesFor(definition).find(
      ({ name }) => name === 'meadow',
    )!;
    return { module, ...open(module) };
  };
  const left = visit();
  const next = visit();
  for (const { module, instance } of [left, next]) {
    plant(module, 'VEG_EelgrassCard_01', patch(50));
    instance.ready!();
  }
  next.instance.update!(0, 0);
  expect(drawn(next.scene).clumps).toBe(50);

  const shade = density(next.module);
  (left.instance as ModuleInstance).dispose();
  expect(density(next.module)).toBe(shade);
  expect(shade.image.width).toBeGreaterThan(1);
});

it('is nearly still with reduced motion', () => {
  const motion = () => {
    const module = meadow();
    const { scene, instance } = open(module);
    plant(module, 'VEG_EelgrassCard_01', [[0, -3]]);
    instance.ready!();
    const { material } = scene.children[0] as Mesh;
    const shader = {
      uniforms: {} as Record<string, { value: number }>,
      vertexShader: '',
      fragmentShader: '',
    };
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    (material as MeshStandardMaterial).onBeforeCompile(
      shader as never,
      undefined as never,
    );
    vi.mocked(console.warn).mockRestore();
    return shader.uniforms.uMotion!.value;
  };
  expect(motion()).toBe(1);
  reducedMotion = true;
  expect(motion()).toBe(0.15);
});
