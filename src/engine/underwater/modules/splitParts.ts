import { Matrix3, Vector3, type Mesh } from 'three';
import { worldPositions } from './trianglesNear';

/**
 * The package holds many stones or starfish in one mesh. This takes them apart, by which triangles share
 * corners, in world space.
 */
export function splitParts({ geometry, matrixWorld }: Mesh) {
  const position = geometry.getAttribute('position');
  const parent = Array.from({ length: position.count }, (_, i) => i);
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i]!));
  const seen = new Map<string, number>();
  const corner = new Vector3();
  for (let i = 0; i < position.count; i++) {
    corner.fromBufferAttribute(position, i).multiplyScalar(1e4).round();
    const key = `${corner.x},${corner.y},${corner.z}`;
    const twin = seen.get(key);
    if (twin === undefined) seen.set(key, i);
    else parent[find(i)] = find(twin);
  }
  const { index } = geometry;
  const at = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i < (index ?? position).count; i += 3) {
    parent[find(at(i))] = find(at(i + 1));
    parent[find(at(i))] = find(at(i + 2));
  }
  const points = worldPositions({ geometry, matrixWorld });
  const direction = new Matrix3().getNormalMatrix(matrixWorld);
  const normal = geometry.getAttribute('normal');
  const parts = new Map<number, { points: Vector3[]; normals: Vector3[] }>();
  for (let i = 0; i < position.count; i++) {
    const part = parts.get(find(i)) ?? { points: [], normals: [] };
    part.points.push(new Vector3().fromArray(points, i * 3));
    part.normals.push(
      new Vector3().fromBufferAttribute(normal, i).applyNormalMatrix(direction),
    );
    parts.set(find(i), part);
  }
  return [...parts.values()];
}
