import {
  Frustum,
  Matrix4,
  MeshBasicMaterial,
  PerspectiveCamera,
  ShaderLib,
} from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createBladeField, createBladeMaterial } from './blades';
import type { Detail } from './detail';

afterEach(() => vi.restoreAllMocks());

const DETAIL: Detail = {
  blades: [10, 6, 3],
  segments: [4, 2, 1],
  switches: [2, 5],
};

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
