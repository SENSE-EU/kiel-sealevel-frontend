import { Group, Object3D } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { SceneEngine } from './SceneEngine';
import { loadScenePackage } from './underwater/scenePackage';

vi.mock('three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = { style: {}, remove() {} };
    setPixelRatio() {}
    setAnimationLoop() {}
    dispose() {}
  },
}));
vi.mock('./environment', () => ({
  createEnvironment: () => ({ update() {}, dispose() {} }),
}));
vi.mock('./underwater/localPackages', () => ({
  findLocalPackage: () => ({}),
}));
vi.mock('./underwater/scenePackage', () => ({ loadScenePackage: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it('plays the survey shot when stepping to its preview and keeps it when the card opens', async () => {
  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const container = Object.assign(new EventTarget(), {
    append() {},
    clientWidth: 0,
    clientHeight: 0,
  });
  const root = new Group();
  for (const name of ['vp_pile', 'hs_corrosion', 'hs_survey']) {
    const anchor = new Object3D();
    anchor.name = name;
    root.add(anchor);
  }
  const startCameraShot = vi.fn((name: string) => name === 'hs_survey');
  const cancelCameraShot = vi.fn();
  vi.mocked(loadScenePackage).mockResolvedValue({
    root,
    look: { update() {}, dispose() {}, startCameraShot, cancelCameraShot },
  });
  const engine = new SceneEngine(
    container as unknown as HTMLElement,
    'munitions',
  );
  try {
    await engine.load(null, () => {});
    engine.setView('vp_pile', 'hs_corrosion', false);
    engine.setView('vp_pile', 'hs_survey', false);
    expect(startCameraShot).toHaveBeenLastCalledWith('hs_survey', false);

    cancelCameraShot.mockClear();
    startCameraShot.mockClear();
    engine.setView('vp_pile', 'hs_survey', true);
    engine.setView('vp_pile', 'hs_survey', false);
    expect(startCameraShot).not.toHaveBeenCalled();
    expect(cancelCameraShot).not.toHaveBeenCalled();

    engine.setView('vp_pile', 'hs_corrosion', false);
    expect(cancelCameraShot).toHaveBeenCalledOnce();
  } finally {
    engine.dispose();
  }
});
