import { BufferGeometry, type TypedArray } from 'three';

/** The furthest the simplified surface may stray, as a share of the model's size. */
const MAX_ERROR = 0.5;

/**
 * A copy of a geometry with about `ratio` of its triangles. Only the index differs: the vertices are shared
 * with the original, so a copy costs next to no memory. The simplifier loads on first use.
 */
export async function simplifyGeometry(
  geometry: BufferGeometry,
  ratio: number,
): Promise<BufferGeometry> {
  const { MeshoptSimplifier } =
    await import('three/addons/libs/meshopt_simplifier.module.js');
  await MeshoptSimplifier.ready;
  const position = geometry.getAttribute('position');
  // Read through the attribute, because compressed models store quantised or interleaved positions.
  const positions = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++)
    positions.set(
      [position.getX(i), position.getY(i), position.getZ(i)],
      i * 3,
    );
  const index = geometry.index
    ? new Uint32Array(geometry.index.array)
    : Uint32Array.from({ length: position.count }, (_, i) => i);
  const target = Math.floor((index.length * ratio) / 3) * 3;
  // Permissive: collapses across UV and normal seams, which small props have everywhere.
  const [kept] = MeshoptSimplifier.simplify(
    index,
    positions,
    3,
    target,
    MAX_ERROR,
    ['Permissive'],
  );
  const low = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes))
    low.setAttribute(name, attribute);
  low.setIndex(Array.from(kept as TypedArray));
  return low;
}
