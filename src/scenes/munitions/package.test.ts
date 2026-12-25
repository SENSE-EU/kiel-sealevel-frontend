import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { clean, RULES } from '../../../scripts/clean-scenes';

interface Gltf {
  nodes: { name?: string; mesh?: number }[];
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
}

/** The part of a GLB that lists what is in it. */
function contentsOf(file: string): Gltf {
  const data = readFileSync(`public/local/scenes/munitions/${file}`);
  return JSON.parse(
    data.subarray(20, 20 + data.readUInt32LE(12)).toString(),
  ) as Gltf;
}

// The 3D team delivered it as a mask that the scene no longer reads. Without this the mine only looks a bit flat.
it.each([
  ['chapter_mine.glb', 'PROP_Mine_01'],
  ['seabed_scene.glb', 'ENV_Seabed_c2'],
])('%s has the darkness under the mine as vertex colours', (file, name) => {
  const { nodes, meshes } = contentsOf(file);
  const { mesh } = nodes.find((node) => node.name === name)!;
  for (const { attributes } of meshes[mesh!]!.primitives) {
    expect(attributes).toHaveProperty('COLOR_0');
    expect(attributes).not.toHaveProperty('_SUN_OCCLUSION');
  }
});

// Otherwise visitors download models and textures that are never shown.
it.each(Object.entries(RULES))(
  '%s has been through `npm run clean:scenes`',
  (file, rules) => {
    const data = readFileSync(`public/local/scenes/${file}`);
    expect(clean(data, rules).equals(data)).toBe(true);
  },
);
