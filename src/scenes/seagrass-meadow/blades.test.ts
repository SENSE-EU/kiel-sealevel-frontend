import {
  Frustum,
  Matrix4,
  MeshBasicMaterial,
  PerspectiveCamera,
  ShaderLib,
} from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import {
  BLADE_VERTEX_GLSL,
  createBladeField,
  createBladeMaterial,
  createTuft,
} from './blades';
import type { Detail } from './detail';

afterEach(() => vi.restoreAllMocks());

const DETAIL: Detail = {
  blades: [10, 6, 3],
  segments: [4, 2, 1],
  switches: [2, 5],
};

it('a blade has 2 x segments - 1 triangles', () => {
  expect(createTuft(20, 8, 1).index!.count / 3).toBe(20 * 15);
  expect(createTuft(6, 1, 0).index!.count / 3).toBe(6);
});

it('vertices the next level lacks know their neighbours and where to have joined them', () => {
  const { position, normal } = createTuft(1, 4, 2.5).attributes;
  // One vertex per row: two on each of the four rows, one at the tip.
  const rows = [0, 2, 4, 6, 8].map((i) => ({
    share: position!.getY(i),
    neighbours: [normal!.getX(i), normal!.getY(i), normal!.getZ(i)],
  }));
  const t = rows.map((row) => row.share);
  expect(t).toEqual([...t].sort((a, b) => a - b));
  expect(rows[1]!.neighbours).toEqual([t[0], t[2], 2.5]);
  expect(rows[3]!.neighbours).toEqual([t[2], t[4], 2.5]);
  for (const row of [0, 2, 4]) expect(rows[row]!.neighbours).toEqual([0, 0, 0]);
  // The rows that stay are the next level's rows.
  const next = createTuft(1, 2, 0).attributes;
  expect([0, 2, 4].map((i) => next.position!.getY(i))).toEqual([
    t[0],
    t[2],
    t[4],
  ]);
  // The last level has nothing to turn into.
  expect(Math.max(...next.normal!.array)).toBe(0);
});

it('blades vanish before they reach the lens', () => {
  expect(BLADE_VERTEX_GLSL).toContain('alive *= smoothstep(0.45, 1.0,');
});

it('normals never flip over in one step, which would make swaying blades flash', () => {
  expect(BLADE_VERTEX_GLSL).toContain('n *= clamp(n.y * 6.0, -1.0, 1.0);');
  expect(BLADE_VERTEX_GLSL).not.toContain('sign(n.y');
});

/** Looking down -z from the origin at clumps on that line. */
function fieldInView(...z: number[]) {
  const field = createBladeField(
    'BLADES',
    new Float32Array(z.flatMap((at) => [0, -0.3, at, 0.6])),
    DETAIL,
    new MeshBasicMaterial(),
  );
  const camera = new PerspectiveCamera(60, 1.5, 0.05, 12.5);
  camera.updateMatrixWorld();
  field.look(
    new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(
        camera.projectionMatrix,
        camera.matrixWorldInverse,
      ),
    ),
    camera.position,
  );
  return field;
}
const counts = (field: ReturnType<typeof fieldInView>) =>
  field.meshes.map((mesh) => mesh.geometry.instanceCount);

it('each clump in view is drawn at the level of its own distance', () => {
  const field = fieldInView(-1, -3, -4, -8, 6);
  field.draw(1);
  expect(counts(field)).toEqual([1, 2, 1]);
  expect(field.trianglesAt(1)).toBe(10 * 7 + 2 * 6 * 3 + 3);
  const { array } = field.meshes[2]!.geometry.getAttribute('clump');
  expect(array[2]).toBe(-8);
});

it('a smaller scale pulls the levels in', () => {
  const field = fieldInView(-1, -3, -4, -8);
  field.draw(0.5);
  expect(counts(field)).toEqual([0, 1, 3]);
  expect(field.trianglesAt(0.5)).toBeLessThan(field.trianglesAt(1));
});

it('camera rays pass through the grass', () => {
  const field = fieldInView(-1);
  const hits: never[] = [];
  field.meshes[0]!.raycast(undefined as never, hits);
  expect(hits).toEqual([]);
});

it('finds every shader chunk it replaces', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const material = createBladeMaterial(
    () => {},
    { uPixel: { value: 0 }, uScale: { value: 1 }, uMotion: { value: 1 } },
    DETAIL,
    0.24,
  );
  const shader = {
    uniforms: {} as Record<string, { value: { toArray(): number[] } }>,
    vertexShader: ShaderLib.lambert.vertexShader,
    fragmentShader: ShaderLib.lambert.fragmentShader,
  };
  material.onBeforeCompile(shader as never, undefined as never);
  expect(warn).not.toHaveBeenCalled();
  expect(shader.vertexShader).toContain('vec3 transformed = bPosition;');
  // A set with three levels repeats its last one, out of reach.
  expect(shader.uniforms.uBlades!.value.toArray()).toEqual([10, 6, 3, 3]);
  expect(shader.uniforms.uSwitches!.value.toArray()).toEqual([2, 5, 99]);
});
