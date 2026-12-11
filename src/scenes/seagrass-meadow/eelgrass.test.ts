import { BoxGeometry, Mesh, MeshStandardMaterial } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { eelgrass, eelgrassTint } from './eelgrass';

afterEach(() => vi.unstubAllGlobals());

function stubCanvas() {
  const context = new Proxy(
    { createLinearGradient: () => ({ addColorStop: () => {} }) },
    {
      get: (target, key) => (target as never)[key] ?? (() => {}),
      set: () => true,
    },
  );
  vi.stubGlobal('document', {
    createElement: () => ({ width: 0, height: 0, getContext: () => context }),
  });
}

it('eelgrass recipe alpha-tests as well as alpha-to-coverage', () => {
  stubCanvas();
  const recipe = eelgrass.vegetation!.find((r) =>
    r.match.test('VEG_EelgrassCard_01'),
  )!;
  const waterize = vi.fn();
  const material = recipe.material!(
    new Mesh(new BoxGeometry(), new MeshStandardMaterial()),
    0,
    waterize,
    { sway: {}, instances: {} },
  )!;
  expect(material.alphaTest).toBe(0.4);
  expect(material.alphaToCoverage).toBe(true);
  expect(material.vertexColors).toBe(true);
  expect(material.map).not.toBeNull();
  // A prototype with no sway of its own still moves a little.
  expect(waterize).toHaveBeenCalledWith(material, { sway: 0.22 });
});

it('blades and cards skip the shadow pass and carry a per-clump tint', () => {
  for (const name of [
    'VEG_EelgrassCard_01',
    'VEG_Eelgrass_02',
    'VEG_Shell_01',
  ]) {
    const recipe = eelgrass.vegetation!.find((r) => r.match.test(name))!;
    expect(recipe.castShadow, name).toBe(false);
  }
  const first = eelgrassTint(1);
  expect(first).toEqual(eelgrassTint(1));
  expect(first).not.toEqual(eelgrassTint(2));
});
