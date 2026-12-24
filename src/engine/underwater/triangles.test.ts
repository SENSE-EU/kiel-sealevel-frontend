import {
  BoxGeometry,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
} from 'three';
import { expect, it } from 'vitest';
import { visibleTriangles } from './triangles';

const material = new MeshBasicMaterial();
/** Twelve triangles on the view line, at `z`. */
const box = (z: number) => {
  const mesh = new Mesh(new BoxGeometry(), material);
  mesh.position.z = z;
  return mesh;
};

it('counts what the renderer will draw: visible, in view, and every instance', () => {
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.updateMatrixWorld();
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
  const root = new Group();
  const hidden = box(-5);
  hidden.visible = false;
  const own = box(-5);
  const always = box(5);
  always.frustumCulled = false;
  const instanced = new InstancedMesh(new BoxGeometry(), material, 3);
  for (let i = 0; i < 3; i++)
    instanced.setMatrixAt(i, new Matrix4().makeTranslation(i, 0, -9));
  root.add(box(-5), box(5), hidden, own, always, instanced);
  root.updateMatrixWorld(true);
  expect(visibleTriangles(root, frustum, new Set([own]))).toBe(12 + 12 + 36);
});
