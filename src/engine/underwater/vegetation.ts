import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import type {
  ModuleContext,
  SimplifyLevel,
  Stage,
  VegetationRecipe,
} from './definition';
import { simplifyGeometry } from './simplify';

/**
 * The instanced plants, mussel beds and fish of the 3D team's scenes: one InstancedMesh per prototype and
 * chapter, so a hidden chapter costs nothing. How a species is drawn comes from the scene modules' recipes:
 * the first recipe that matches a prototype wins, and any other prototype is drawn with its own GLB material.
 */

export interface VegetationData {
  sway: Record<string, number>;
  fauna?: Record<string, { school?: boolean; length?: number }>;
  /** World matrices per prototype (Y-up, column-major), 16 numbers each. */
  instances: Record<string, number[]>;
}

/**
 * One cell of a species with simplified copies: a mesh per copy next to the full one, with every plant in the
 * mesh its own distance asks for. Plants change over one by one, so no patch of them is seen to change.
 */
function createSimplifiedCell(
  full: InstancedMesh,
  levels: readonly SimplifyLevel[],
  geometries: readonly BufferGeometry[],
) {
  const copies = geometries.map((geometry, i) => {
    const copy = new InstancedMesh(geometry, full.material, full.count);
    copy.name = `${full.name}:${i + 1}`;
    copy.count = 0;
    copy.castShadow = full.castShadow;
    copy.receiveShadow = full.receiveShadow;
    // The whole cell's, because plants come and go.
    copy.boundingSphere = full.boundingSphere!.clone();
    return copy;
  });
  const meshes = [full, ...copies];
  // Read by scripts/scene-triangles.ts, which checks that changing over can't be seen.
  meshes.forEach((mesh, level) => {
    mesh.userData.simplified = { cell: full.name, level };
  });
  const plants = Array.from({ length: full.count }, (_, i) => {
    const matrix = new Matrix4();
    full.getMatrixAt(i, matrix);
    return {
      matrix,
      position: new Vector3().setFromMatrixPosition(matrix),
      level: 0,
    };
  });
  return {
    copies,
    update(camera: Vector3) {
      let changed = false;
      for (const plant of plants) {
        const distance = camera.distanceTo(plant.position);
        let level = 0;
        while (level < levels.length && distance >= levels[level]!.from)
          level++;
        if (level === plant.level) continue;
        plant.level = level;
        changed = true;
      }
      if (!changed) return;
      for (const mesh of meshes) {
        mesh.count = 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
      for (const { matrix, level } of plants) {
        const mesh = meshes[level]!;
        mesh.setMatrixAt(mesh.count++, matrix);
      }
    },
  };
}
type SimplifiedCell = ReturnType<typeof createSimplifiedCell>;

export function createVegetation(
  prototypes: Object3D,
  data: VegetationData,
  context: ModuleContext,
  recipes: readonly VegetationRecipe[],
  options?: Stage['vegetation'],
) {
  const cellSize = options?.cellSize;
  const lods = options?.lod ?? [];
  const culled: InstancedMesh[] = [];
  /** Cells of species with simplified copies, by the geometry the copies are made from. */
  const simplifiable = new Map<
    BufferGeometry,
    {
      copy(level: number): BufferGeometry | Promise<BufferGeometry>;
      levels: SimplifyLevel[];
      cells: { mesh: InstancedMesh; at: Vector3 }[];
    }
  >();
  const simplified: SimplifiedCell[] = [];
  let simplifying = false;
  let disposed = false;
  const colour = new Color();
  const disposables: { dispose(): void }[] = [];
  const group = new Group();
  group.name = 'vegetation';
  const matrix = new Matrix4();
  const position = new Vector3();

  const chapterOf = (point: Vector3) => {
    let best = context.chapters[0]!;
    let bestDistance = Infinity;
    for (const chapter of context.chapters) {
      const distance =
        (point.x - chapter.centre.x) ** 2 + (point.z - chapter.centre.z) ** 2;
      if (distance < bestDistance) {
        best = chapter;
        bestDistance = distance;
      }
    }
    return best;
  };

  for (const [name, matrices] of Object.entries(data.instances)) {
    const prototype = prototypes.getObjectByName(name) as Mesh | undefined;
    if (!prototype?.isMesh) {
      console.warn(`[scene] Vegetation prototype ${name} is missing`);
      continue;
    }
    const sway = data.sway[name] ?? 0;
    const recipe = recipes.find(({ match }) => match.test(name));
    if (recipe?.plant) {
      recipe.plant({
        prototype,
        name,
        matrices: Array.from({ length: matrices.length / 16 }, (_, i) =>
          new Matrix4().fromArray(matrices, i * 16),
        ),
      });
      continue;
    }
    let material =
      recipe?.material?.(prototype, sway, context.waterize, data) ?? null;
    if (!material) {
      material = (prototype.material as MeshStandardMaterial).clone();
      material.side = DoubleSide;
      context.waterize(material, { sway });
    }
    disposables.push(material);
    const own = recipe?.geometry?.(prototype, 0);
    if (own) disposables.push(own);
    const geometry = own ?? prototype.geometry;

    const groups = new Map<
      string,
      { chapter: { id: string; centre: Vector3 } | null; indices: number[] }
    >();
    for (let i = 0; i < matrices.length / 16; i++) {
      if (recipe?.keep?.(matrix.fromArray(matrices, i * 16)) === false)
        continue;
      position.fromArray(matrices, i * 16 + 12);
      const chapter = recipe?.oneBatch ? null : chapterOf(position);
      // One batch per cell, so whole cells outside the view are culled; otherwise one per chapter.
      const key =
        cellSize && chapter
          ? `${Math.floor(position.x / cellSize)}_${Math.floor(position.z / cellSize)}`
          : (chapter?.id ?? 'all');
      const entry = groups.get(key) ?? { chapter, indices: [] };
      entry.indices.push(i);
      groups.set(key, entry);
    }
    for (const [key, { chapter, indices }] of groups) {
      const mesh = new InstancedMesh(geometry, material, indices.length);
      indices.forEach((source, k) =>
        mesh.setMatrixAt(k, matrix.fromArray(matrices, source * 16)),
      );
      mesh.instanceMatrix.needsUpdate = true;
      if (recipe?.instanceColour)
        indices.forEach((source, k) =>
          mesh.setColorAt(k, colour.setRGB(...recipe.instanceColour!(source))),
        );
      mesh.computeBoundingSphere();
      mesh.name = `${name}:${key}`;
      mesh.receiveShadow = true;
      mesh.castShadow = recipe?.castShadow ?? true;
      recipe?.instanced?.(mesh, {
        name,
        data,
        matrices: indices.map((source) =>
          new Matrix4().fromArray(matrices, source * 16),
        ),
      });
      group.add(mesh);
      const at = cellSize ? mesh.boundingSphere!.center : chapter?.centre;
      if (chapter) context.assignChapter(mesh, at!);
      const lod = lods.find(([pattern]) => pattern.test(name));
      if (lod) {
        mesh.userData.lod = lod[1];
        culled.push(mesh);
      }
      const simplify = options?.simplify?.find(([pattern]) =>
        pattern.test(name),
      );
      if (simplify) {
        const levels = simplify[1];
        const entry = simplifiable.get(geometry) ?? {
          levels,
          copy: (level) =>
            recipe?.geometry?.(prototype, level + 1) ??
            simplifyGeometry(geometry, levels[level]!.ratio ?? 1),
          cells: [],
        };
        entry.cells.push({ mesh, at: at ?? mesh.boundingSphere!.center });
        simplifiable.set(geometry, entry);
      }
    }
  }

  /** Runs once the scene is showing. Until a species' copies are ready, or if they fail, it stays as it is. */
  async function simplifyFarPlants() {
    for (const { copy, levels, cells } of simplifiable.values()) {
      try {
        const copies = await Promise.all(levels.map((_, level) => copy(level)));
        if (disposed) return;
        disposables.push(...copies);
        for (const { mesh, at } of cells) {
          const cell = createSimplifiedCell(mesh, levels, copies);
          for (const copy of cell.copies) {
            group.add(copy);
            context.assignChapter(copy, at);
          }
          simplified.push(cell);
        }
      } catch (error) {
        console.warn('[scene] Far plants could not be simplified', error);
        return;
      }
    }
  }

  return {
    group,
    /**
     * Hides the cells of small species that are too far away to show, and brings them back when the camera
     * returns. A cell its chapter has hidden stays hidden: those are out of range anyway. Plants with
     * simplified copies are drawn with the one for their distance.
     */
    update(camera: Vector3) {
      if (!simplifying) {
        simplifying = true;
        void simplifyFarPlants();
      }
      for (const cell of simplified) cell.update(camera);
      for (const mesh of culled) {
        const sphere = mesh.boundingSphere!;
        const far =
          camera.distanceTo(sphere.center) - sphere.radius >=
          (mesh.userData.lod as number);
        if (far && mesh.visible) {
          mesh.visible = false;
          mesh.userData.lodHidden = true;
        } else if (!far && mesh.userData.lodHidden) {
          mesh.visible = true;
          mesh.userData.lodHidden = false;
        }
      }
    },
    dispose() {
      disposed = true;
      group.removeFromParent();
      for (const item of disposables) item.dispose();
    },
  };
}
