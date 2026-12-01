import { Group, Scene } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SceneEngine, type ModelSource } from './SceneEngine';
import { disposeObject } from './disposeObject';
import { createEnvironment } from './environment';
import { loadModel } from './loadModel';
import { createPlaceholderScene } from './placeholderScene';
import { findLocalPackage } from './underwater/localPackages';
import {
  loadScenePackage,
  type LoadedPackage,
  type ScenePackage,
} from './underwater/scenePackage';

vi.mock('./disposeObject', () => ({ disposeObject: vi.fn() }));
vi.mock('./environment', () => ({
  createEnvironment: vi.fn(() => ({ update: vi.fn(), dispose: vi.fn() })),
  swayOffset: vi.fn(),
}));
vi.mock('./loadModel', () => ({ loadModel: vi.fn() }));
vi.mock('./placeholderScene', () => ({ createPlaceholderScene: vi.fn() }));
vi.mock('./themes', () => ({ themeForSlug: vi.fn(() => ({})) }));
vi.mock('./underwater/localPackages', () => ({ findLocalPackage: vi.fn() }));
vi.mock('./underwater/scenePackage', () => ({ loadScenePackage: vi.fn() }));

const packageConfig = {
  root: '/local/scenes/munitions/',
  base: 'seabed_scene.glb',
  chapters: [],
  detail: [],
  focus: [],
} satisfies ScenePackage;
const source: ModelSource = { url: '/cms/uploads/scene.glb' };

interface TestEngine {
  load: SceneEngine['load'];
  disposed: boolean;
  model: Group | null;
}

function setup() {
  const engine = Object.create(SceneEngine.prototype) as TestEngine;
  Object.assign(engine, {
    slug: 'munitions',
    disposed: false,
    look: { dispose: vi.fn() },
    scene: new Scene(),
    camera: {},
    container: {},
    renderer: { shadowMap: { enabled: false } },
    theme: {},
    model: null,
    applyLook: vi.fn(),
  });
  return engine;
}

function loaded(root = new Group()): LoadedPackage {
  return { root, look: { update: vi.fn(), dispose: vi.fn() } };
}

describe('SceneEngine model loading', () => {
  afterEach(() => {
    vi.resetAllMocks();
  });

  it('loads a CMS GLB directly without probing the local fallback package', async () => {
    const engine = setup();
    const cmsRoot = new Group();
    vi.mocked(loadModel).mockResolvedValue(cmsRoot);

    await engine.load(source, vi.fn());

    expect(findLocalPackage).not.toHaveBeenCalled();
    expect(loadScenePackage).not.toHaveBeenCalled();
    expect(createEnvironment).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      { includePlaceholderObjects: false },
    );
    expect(engine.model).toBe(cmsRoot);
  });

  it('uses the bundled package after the CMS GLB fails', async () => {
    const engine = setup();
    const localRoot = new Group();
    vi.mocked(findLocalPackage).mockResolvedValue(packageConfig);
    vi.mocked(loadModel).mockRejectedValue(new Error('CMS model failed'));
    vi.mocked(loadScenePackage).mockResolvedValue(loaded(localRoot));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await engine.load(source, vi.fn());

    expect(loadScenePackage).toHaveBeenCalledOnce();
    expect(engine.model).toBe(localRoot);
  });

  it('uses the bundled package when the CMS has no model', async () => {
    const engine = setup();
    const localRoot = new Group();
    vi.mocked(findLocalPackage).mockResolvedValue(packageConfig);
    vi.mocked(loadScenePackage).mockResolvedValue(loaded(localRoot));

    await engine.load(null, vi.fn());

    expect(loadModel).not.toHaveBeenCalled();
    expect(engine.model).toBe(localRoot);
  });

  it('uses the placeholder after the CMS and local package both fail', async () => {
    const engine = setup();
    const placeholder = new Group();
    vi.mocked(findLocalPackage).mockResolvedValue(packageConfig);
    vi.mocked(loadScenePackage).mockRejectedValue(new Error('package failed'));
    vi.mocked(loadModel).mockRejectedValue(new Error('CMS model failed'));
    vi.mocked(createPlaceholderScene).mockReturnValue(placeholder);
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await engine.load(source, vi.fn());

    expect(engine.model).toBe(placeholder);
  });

  it('does not attach a model that completes after disposal', async () => {
    const engine = setup();
    const cmsRoot = new Group();
    vi.mocked(findLocalPackage).mockResolvedValue(null);
    vi.mocked(loadModel).mockImplementation(async () => {
      engine.disposed = true;
      return cmsRoot;
    });

    await expect(engine.load(source, vi.fn())).resolves.toEqual(new Set());

    expect(engine.model).toBeNull();
    expect(disposeObject).toHaveBeenCalledWith(cmsRoot);
    expect(findLocalPackage).not.toHaveBeenCalled();
  });

  it('does not start the local package after disposal during its lookup', async () => {
    const engine = setup();
    vi.mocked(findLocalPackage).mockImplementation(async () => {
      engine.disposed = true;
      return packageConfig;
    });

    await expect(engine.load(null, vi.fn())).resolves.toEqual(new Set());

    expect(loadScenePackage).not.toHaveBeenCalled();
    expect(createPlaceholderScene).not.toHaveBeenCalled();
  });
});
