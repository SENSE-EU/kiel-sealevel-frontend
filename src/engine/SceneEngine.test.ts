import { Group, Object3D, type Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { SceneEngine } from './SceneEngine';
import { loadScenePackage } from './underwater/scenePackage';

const loop: { current: ((time: number) => void) | null } = { current: null };
vi.mock('./createRenderer', () => ({
  createRenderer: () => {
    const context = { deleteTexture() {} };
    return {
      domElement: Object.assign(new EventTarget(), { style: {}, remove() {} }),
      setPixelRatio() {},
      getPixelRatio: () => 1,
      setSize() {},
      setAnimationLoop(callback: ((time: number) => void) | null) {
        loop.current = callback;
      },
      render() {},
      dispose() {},
      context,
      getContext: () => context,
    };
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
    const loading = engine.load(null, () => {});
    // The loading screen still covers the scene.
    loop.current!(500);
    await loading;
    expect(update).not.toHaveBeenCalled();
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

it('reports a lost WebGL context, keeps it restorable and stops listening on request', () => {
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
    clientWidth: 0,
    clientHeight: 0,
  });
  const engine = new SceneEngine(
    container as unknown as HTMLElement,
    'munitions',
  );
  const { renderer } = engine as unknown as {
    renderer: {
      domElement: EventTarget;
      context: { deleteTexture: () => void };
    };
  };
  const canvas = renderer.domElement;
  const deleteTexture = renderer.context.deleteTexture;
  const lost = vi.fn();
  const restored = vi.fn();
  try {
    const stop = engine.onContextLoss(lost, restored);
    const loss = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(loss);
    expect(lost).toHaveBeenCalledOnce();
    // The browser only offers a context back when the loss was cancelled.
    expect(loss.defaultPrevented).toBe(true);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(restored).toHaveBeenCalledOnce();

    stop();
    canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(lost).toHaveBeenCalledOnce();
  } finally {
    engine.dispose();
  }
  // What died with the lost context isn't freed again on the restored one.
  expect(renderer.context.deleteTexture).not.toBe(deleteTexture);
});
