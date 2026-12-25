import {
  InstancedMesh,
  Matrix4,
  Mesh,
  Raycaster,
  TorusKnotGeometry,
  Vector3,
} from 'three';
import { expect, it } from 'vitest';
import { seededRandom } from '../random';
import { createTriangleFinder, surfaceOf } from './trianglesNear';

it('finds what a three.js raycaster finds, on a geometry and near a point', () => {
  const geometry = new TorusKnotGeometry(1, 0.3, 40, 8);
  const mesh = new Mesh(geometry);
  const surface = surfaceOf(geometry);
  const copies = new InstancedMesh(geometry, undefined, 1);
  copies.setMatrixAt(0, new Matrix4().makeTranslation(5, 0, 0));
  const near = createTriangleFinder([copies])(new Vector3(5, 0, 0), 2);
  const random = seededRandom(3);
  const point = () =>
    new Vector3(random() - 0.5, random() - 0.5, random() - 0.5);
  let found = 0;
  for (let i = 0; i < 60; i++) {
    const from = point().setLength(3);
    const way = point().sub(from).normalize();
    const expected = new Raycaster(from, way).intersectObject(mesh);
    found += expected.length;
    const hits = surface(from, way);
    expect(hits).toHaveLength(expected.length);
    hits.forEach(({ distance, normal }, k) => {
      expect(distance).toBeCloseTo(expected[k]!.distance, 5);
      expect(normal.distanceTo(expected[k]!.normal!)).toBeLessThan(1e-5);
    });
    const [there] = near(from.clone().setX(from.x + 5), way);
    expect(there?.distance ?? 0).toBeCloseTo(expected[0]?.distance ?? 0, 5);
  }
  expect(found).toBeGreaterThan(50);
});
