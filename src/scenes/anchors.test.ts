import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { mockSource } from '@/content/mock/mockSource';
import { modulesFor } from '@/engine/underwater/scenePackage';
import { findScenePackage, registeredSlugs } from './registry';

afterEach(() => vi.unstubAllGlobals());

/** The node names in a GLB: the JSON chunk follows the 12-byte header and the chunk's own 8 bytes. */
function nodeNames(file: string): Set<string> {
  const bytes = readFileSync(file);
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + length)) as {
    nodes?: { name?: string }[];
  };
  return new Set((json.nodes ?? []).map((node) => node.name ?? ''));
}

it("every mock anchor exists in the package's base GLB", async () => {
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(null, { headers: { 'content-type': 'model/gltf-binary' } }),
  );
  let checked = 0;
  for (const slug of registeredSlugs()) {
    const entry = await findScenePackage(slug);
    const file = join('public', entry!.package.root, entry!.package.base);
    if (!existsSync(file)) continue;
    const names = nodeNames(file);
    const scene = (await mockSource.getScene(slug, 'en'))!;
    // The mock munitions scene keeps placeholder anchors (vp_4, hs_5 ...) and one deliberately missing node,
    // to test hiding. Every other scene must have all its anchors.
    const tolerated =
      slug === 'munitions' ? /^((vp|hs)_\d+|hs_does_not_exist)$/ : /^$(?!)/;
    const missing = [...scene.viewpoints, ...scene.hotspots]
      .map((item) => item.anchor)
      .filter((anchor) => !names.has(anchor) && !tolerated.test(anchor));
    expect(missing, slug).toEqual([]);
    checked++;
  }
  expect(checked).toBeGreaterThanOrEqual(2);
});

it('program cache keys differ between scenes', async () => {
  const keys = async (slug: string) =>
    modulesFor(await (await findScenePackage(slug))!.definition())
      .map((module) => module.name)
      .join(',');
  vi.stubGlobal(
    'fetch',
    async () =>
      new Response(null, { headers: { 'content-type': 'model/gltf-binary' } }),
  );
  expect(await keys('munitions')).not.toEqual(await keys('seagrass-meadow'));
});
