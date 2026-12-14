import { Group, Object3D, type Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { SceneEngine } from './SceneEngine';
import { loadScenePackage } from './underwater/scenePackage';

const loop: { current: ((time: number) => void) | null } = { current: null };
vi.mock('three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = { style: {}, remove() {} };
    setPixelRatio() {}
    getPixelRatio() {
      return 1;
    }
    setSize() {}
    setAnimationLoop(callback: ((time: number) => void) | null) {
      loop.current = callback;
    }
    render() {}
    dispose() {}
  },
}));
vi.mock('./environment', () => ({
  createEnvironment: () => ({ update() {}, dispose() {} }),
  swayOffset: (_seconds: number, out: Vector3) => out.set(0, 0, 0),
}));
vi.mock('@/scenes/registry', () => ({
  findScenePackage: () => ({
    package: {},
    definition: async () => ({}),
  }),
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

it('holds the clock when a frozen time is set', async () => {
  vi.stubGlobal('window', {
    devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const container = Object.assign(new EventTarget(), {
    append() {},
    clientWidth: 800,
    clientHeight: 600,
  });
  const update = vi.fn();
  vi.mocked(loadScenePackage).mockResolvedValue({
    root: new Group(),
    look: { update, dispose() {} },
  });
  const engine = new SceneEngine(
    container as unknown as HTMLElement,
    'munitions',
    { frozenSeconds: 12.5 },
  );
  try {
    await engine.load(null, () => {});
    loop.current!(1000);
    loop.current!(5000);
    expect(update.mock.calls).toEqual([
      [12.5, 0],
      [12.5, 0],
    ]);
  } finally {
    engine.dispose();
  }
});
