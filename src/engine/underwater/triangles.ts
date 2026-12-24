import { InstancedMesh, type Frustum, type Mesh, type Object3D } from 'three';

/** Triangles in one draw of a mesh, its instances included. */
export function trianglesOf(mesh: Mesh): number {
  const { index, attributes } = mesh.geometry;
  const each = (index ?? attributes.position!).count / 3;
  return mesh instanceof InstancedMesh ? each * mesh.count : each;
}

/**
 * Triangles the next frame draws: every visible mesh the renderer won't cull, by the renderer's own test.
 * `skip` leaves out meshes the caller counts itself.
 */
export function visibleTriangles(
  root: Object3D,
  frustum: Frustum,
  skip: ReadonlySet<Object3D>,
): number {
  let triangles = 0;
  root.traverseVisible((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || skip.has(mesh)) return;
    if (!mesh.frustumCulled || frustum.intersectsObject(mesh))
      triangles += trianglesOf(mesh);
  });
  return triangles;
}
