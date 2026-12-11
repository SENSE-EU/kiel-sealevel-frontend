import {
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Vector3,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import type { ModuleContext, Stage, VegetationRecipe } from './definition';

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
    let material =
      recipe?.material?.(prototype, sway, context.waterize, data) ?? null;
    if (!material) {
      material = (prototype.material as MeshStandardMaterial).clone();
      material.side = DoubleSide;
      context.waterize(material, { sway });
    }
    disposables.push(material);

    const groups = new Map<
      string,
      { chapter: { id: string; centre: Vector3 } | null; indices: number[] }
    >();
    for (let i = 0; i < matrices.length / 16; i++) {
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
      const mesh = new InstancedMesh(
        prototype.geometry,
        material,
        indices.length,
      );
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
      if (chapter)
        context.assignChapter(
          mesh,
          cellSize ? mesh.boundingSphere!.center : chapter.centre,
        );
      const lod = lods.find(([pattern]) => pattern.test(name));
      if (lod) {
        mesh.userData.lod = lod[1];
        culled.push(mesh);
      }
    }
  }

  return {
    group,
    /**
     * Hides the cells of small species that are too far away to show, and brings them back when the camera
     * returns. A cell its chapter has hidden stays hidden: those are out of range anyway.
     */
    update(camera: Vector3) {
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
      group.removeFromParent();
      for (const item of disposables) item.dispose();
    },
  };
}
