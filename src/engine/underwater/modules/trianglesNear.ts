import {
  InstancedMesh,
  Matrix4,
  Vector3,
  type BufferGeometry,
  type Mesh,
} from 'three';

export interface Hit {
  distance: number;
  point: Vector3;
  normal: Vector3;
}
/** Where a line from a point, in a direction of length 1, enters a surface: nearest first. */
export type Surface = (from: Vector3, way: Vector3) => Hit[];

/**
 * A surface of triangles to search for hits. It answers like three.js's `Raycaster` does for a one-sided mesh, many
 * times faster, because it reads plain numbers. With `normals` a hit's normal is the smooth one.
 */
export function createSurface(
  corners: ArrayLike<number>,
  index?: ArrayLike<number> | null,
  normals?: ArrayLike<number>,
): Surface {
  const count = index?.length ?? corners.length / 3;
  return ({ x: ox, y: oy, z: oz }, { x: dx, y: dy, z: dz }) => {
    const hits: Hit[] = [];
    for (let i = 0; i < count; i += 3) {
      const a = 3 * (index ? index[i]! : i);
      const b = 3 * (index ? index[i + 1]! : i + 1);
      const c = 3 * (index ? index[i + 2]! : i + 2);
      const ax = corners[a]!;
      const ay = corners[a + 1]!;
      const az = corners[a + 2]!;
      const e1x = corners[b]! - ax;
      const e1y = corners[b + 1]! - ay;
      const e1z = corners[b + 2]! - az;
      const e2x = corners[c]! - ax;
      const e2y = corners[c + 1]! - ay;
      const e2z = corners[c + 2]! - az;
      const nx = e1y * e2z - e1z * e2y;
      const ny = e1z * e2x - e1x * e2z;
      const nz = e1x * e2y - e1y * e2x;
      const facing = -(dx * nx + dy * ny + dz * nz);
      if (facing <= 0) continue;
      const px = ox - ax;
      const py = oy - ay;
      const pz = oz - az;
      const far = px * nx + py * ny + pz * nz;
      if (far < 0) continue;
      const qx = dy * pz - dz * py;
      const qy = dz * px - dx * pz;
      const qz = dx * py - dy * px;
      // How much each of the last two corners counts at the hit, times `facing`.
      const v = -(e2x * qx + e2y * qy + e2z * qz);
      if (v < 0) continue;
      const w = e1x * qx + e1y * qy + e1z * qz;
      if (w < 0 || v + w > facing) continue;
      const distance = far / facing;
      const normal = new Vector3(nx, ny, nz);
      if (normals) {
        normal
          .fromArray(normals, a)
          .multiplyScalar(facing - v - w)
          .addScaledVector(new Vector3().fromArray(normals, b), v)
          .addScaledVector(new Vector3().fromArray(normals, c), w)
          .divideScalar(facing);
        // On an edge the smooth normal can point away from where the line comes from.
        if (normal.x * dx + normal.y * dy + normal.z * dz > 0) normal.negate();
      } else normal.normalize();
      hits.push({
        distance,
        point: new Vector3(
          ox + dx * distance,
          oy + dy * distance,
          oz + dz * distance,
        ),
        normal,
      });
    }
    return hits.sort((one, two) => one.distance - two.distance);
  };
}

/** The surface of a geometry, in its own space. */
export const surfaceOf = ({ index, attributes }: BufferGeometry) =>
  createSurface(
    attributes.position!.array,
    index?.array,
    attributes.normal?.array,
  );

/** Every corner of a mesh in world space, x, y and z one after the other. */
export function worldPositions(
  { geometry, matrixWorld }: Pick<Mesh, 'geometry' | 'matrixWorld'>,
  { elements: m }: Matrix4 = matrixWorld,
) {
  const position = geometry.getAttribute('position');
  const out = new Float64Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    for (let k = 0; k < 3; k++)
      out[i * 3 + k] = m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]!;
  }
  return out;
}

/**
 * Finds the triangles of these meshes within about `reach` metres of a point, as a surface in world space.
 * Searching a whole pack for every plant or starfish would freeze the loading screen. It reads the meshes' corners
 * once, so make one for many searches; the meshes must not change in between.
 */
export function createTriangleFinder(meshes: readonly Mesh[]) {
  const copies = meshes.flatMap((mesh) => {
    const { geometry } = mesh;
    const { index, drawRange } = geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const all = (index ?? geometry.getAttribute('position')).count;
    return Array.from(
      { length: mesh instanceof InstancedMesh ? mesh.count : 1 },
      (_, copy) => {
        const at = new Matrix4();
        if (mesh instanceof InstancedMesh) mesh.getMatrixAt(copy, at);
        at.premultiply(mesh.matrixWorld);
        return {
          mesh,
          at,
          sphere: geometry.boundingSphere!.clone().applyMatrix4(at),
          index: index?.array,
          start: drawRange.start,
          end: Math.min(all, drawRange.start + drawRange.count),
          /** Read when the first search comes this close. */
          corners: null as Float64Array | null,
        };
      },
    );
  });
  return ({ x, y, z }: Vector3, reach: number): Surface => {
    const found: number[] = [];
    for (const copy of copies) {
      const { center: centre, radius } = copy.sphere;
      if (Math.hypot(centre.x - x, centre.y - y, centre.z - z) > radius + reach)
        continue;
      const { index, start, end } = copy;
      const corners = (copy.corners ??= worldPositions(copy.mesh, copy.at));
      // On which sides of a box around the point each corner lies outside it.
      const outside = new Uint8Array(corners.length / 3);
      for (let i = 0; i < outside.length; i++) {
        const dx = corners[i * 3]! - x;
        const dy = corners[i * 3 + 1]! - y;
        const dz = corners[i * 3 + 2]! - z;
        outside[i] =
          (dx > reach ? 1 : dx < -reach ? 2 : 0) |
          (dy > reach ? 4 : dy < -reach ? 8 : 0) |
          (dz > reach ? 16 : dz < -reach ? 32 : 0);
      }
      for (let i = start; i < end; i += 3) {
        const a = index ? index[i]! : i;
        const b = index ? index[i + 1]! : i + 1;
        const c = index ? index[i + 2]! : i + 2;
        if (outside[a]! & outside[b]! & outside[c]!) continue;
        for (const k of [a, b, c])
          found.push(corners[k * 3]!, corners[k * 3 + 1]!, corners[k * 3 + 2]!);
      }
    }
    return createSurface(new Float32Array(found));
  };
}
