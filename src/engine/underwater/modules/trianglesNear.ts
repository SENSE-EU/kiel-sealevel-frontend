import {
  BufferAttribute,
  BufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  Vector3,
} from 'three';

/**
 * The triangles of these meshes within about `reach` metres of a point, as one small mesh in world space.
 * Searching a whole pack for every plant or starfish would freeze the loading screen.
 */
export function trianglesNear(
  meshes: readonly Mesh[],
  centre: Vector3,
  reach: number,
): Mesh {
  const corners: number[] = [];
  const at = new Matrix4();
  const size = new Vector3();
  const middle = new Vector3();
  const corner = new Vector3();
  for (const mesh of meshes) {
    const { geometry } = mesh;
    const position = geometry.getAttribute('position');
    const { index, drawRange } = geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere!;
    const count = Math.min(
      (index ?? position).count,
      drawRange.start + drawRange.count,
    );
    for (
      let copy = 0;
      copy < (mesh instanceof InstancedMesh ? mesh.count : 1);
      copy++
    ) {
      at.identity();
      if (mesh instanceof InstancedMesh) mesh.getMatrixAt(copy, at);
      at.premultiply(mesh.matrixWorld);
      middle.copy(sphere.center).applyMatrix4(at);
      if (
        middle.distanceTo(centre) >
        sphere.radius * at.getMaxScaleOnAxis() + reach
      )
        continue;
      // In the mesh's own space: on which sides of a box around the point each corner lies outside it.
      size.setFromMatrixScale(at);
      const box = reach / Math.min(size.x, size.y, size.z);
      middle.copy(centre).applyMatrix4(at.clone().invert());
      const outside = new Uint8Array(position.count);
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i) - middle.x;
        const y = position.getY(i) - middle.y;
        const z = position.getZ(i) - middle.z;
        outside[i] =
          Number(x > box) |
          (Number(x < -box) << 1) |
          (Number(y > box) << 2) |
          (Number(y < -box) << 3) |
          (Number(z > box) << 4) |
          (Number(z < -box) << 5);
      }
      for (let i = drawRange.start; i < count; i += 3) {
        const triangle = [i, i + 1, i + 2].map((k) =>
          index ? index.getX(k) : k,
        ) as [number, number, number];
        const [a, b, c] = triangle;
        if (outside[a]! & outside[b]! & outside[c]!) continue;
        for (const k of triangle)
          corners.push(
            ...corner.fromBufferAttribute(position, k).applyMatrix4(at),
          );
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array(corners), 3),
  );
  return new Mesh(geometry);
}
