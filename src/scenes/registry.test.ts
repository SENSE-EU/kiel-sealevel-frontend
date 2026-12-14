import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const answer = (type: string, ok = true) =>
  Promise.resolve({
    ok,
    headers: new Headers({ 'content-type': type }),
  });

async function registry() {
  return (await import('./registry')).findScenePackage;
}

it('returns null for a slug with no entry', async () => {
  const find = await registry();
  expect(await find('unknown')).toBeNull();
  expect(await find('constructor')).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('returns null when the server answers with the app page', async () => {
  fetchMock.mockReturnValue(answer('text/html; charset=utf-8'));
  expect(await (await registry())('munitions')).toBeNull();
});

it('returns the entry when the base GLB is there', async () => {
  fetchMock.mockReturnValue(answer('model/gltf-binary'));
  const entry = await (await registry())('munitions');
  expect(entry?.package.base).toBe('seabed_scene.glb');
  expect(fetchMock).toHaveBeenCalledWith(
    '/local/scenes/munitions/seabed_scene.glb',
    { method: 'HEAD' },
  );
});

it('matches the slug exactly', async () => {
  fetchMock.mockReturnValue(answer('model/gltf-binary'));
  expect(await (await registry())('munitions-old')).toBeNull();
});

it('asks again after a network error', async () => {
  fetchMock
    .mockRejectedValueOnce(new Error('offline'))
    .mockReturnValueOnce(answer('model/gltf-binary'));
  const find = await registry();
  expect(await find('munitions')).toBeNull();
  expect((await find('munitions'))?.package.base).toBe('seabed_scene.glb');
});
