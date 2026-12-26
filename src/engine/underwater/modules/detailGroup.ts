import {
  DynamicDrawUsage,
  type BufferAttribute,
  type BufferGeometry,
  type Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Many things in one mesh, each with the detail its own distance (m) asks for: only the triangles in use are
 * listed, so they cost one draw call. The levels' own geometries are copied.
 */
export function createDetailGroup(
  parts: readonly {
    centre: Vector3;
    levels: { from: number; geometry: BufferGeometry }[];
  }[],
) {
  const geometry = mergeGeometries(
    parts.flatMap(({ levels }) => levels.map((level) => level.geometry)),
  );
  geometry.computeBoundingSphere();
  const triangles = geometry.index!.array.slice();
  let start = 0;
  const shown = parts.map(({ centre, levels }) => ({
    centre,
    level: 0,
    levels: levels.map(({ from, geometry: { index } }) => {
      start += index!.count;
      return { from, start: start - index!.count, end: start };
    }),
  }));
  const list = () => {
    const index = geometry.index!;
    let count = 0;
    for (const { level, levels } of shown) {
      const part = triangles.subarray(levels[level]!.start, levels[level]!.end);
      (index.array as Uint32Array).set(part, count);
      count += part.length;
    }
    index.needsUpdate = true;
    geometry.setDrawRange(0, count);
  };
  (geometry.index as BufferAttribute).setUsage(DynamicDrawUsage);
  list();
  // Read by scripts/scene-triangles.ts, which checks that changing over can't be seen.
  geometry.userData.detail = { parts: shown, list };
  return {
    geometry,
    update(camera: Vector3) {
      let changed = false;
      for (const part of shown) {
        const distance = camera.distanceTo(part.centre);
        let level = 0;
        while (distance >= (part.levels[level + 1]?.from ?? Infinity)) level++;
        if (level !== part.level) changed = true;
        part.level = level;
      }
      if (changed) list();
    },
  };
}
