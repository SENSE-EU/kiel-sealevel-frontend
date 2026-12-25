import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { patchGeometry, type Patch } from './patches';

const arch: Patch = {
  grid: [[8, 4], [4, 2], null],
  at: (along, across, out) =>
    out.set(across, Math.sin(along * Math.PI), along * 3),
  colour: (along) => [along, 0, 0],
};

it('turns every corner into a place on the next level, so the switch changes nothing', () => {
  const near = patchGeometry([arch], 0, [2, 5]);
  const far = patchGeometry([arch], 1, [2, 5]);
  const next = near.getAttribute('nextPosition');
  const corners = far.getAttribute('position');
  const [point, a, b] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < next.count; i++) {
    point.fromBufferAttribute(next, i);
    // The next level is straight between its rows: find the two this corner lies between.
    const row = Math.min(3, Math.floor((point.z / 3) * 4 + 1e-6));
    a.fromBufferAttribute(corners, row * 3);
    b.fromBufferAttribute(corners, (row + 1) * 3);
    const share = (point.z - a.z) / (b.z - a.z);
    expect(point.y).toBeCloseTo(a.y + (b.y - a.y) * share, 5);
  }
  expect(near.getAttribute('nextUv').getZ(0)).toBe(2);
});

it('shrinks a patch into its root when the next level goes without it', () => {
  const next = patchGeometry([arch], 1, [2, 5]).getAttribute('nextPosition');
  for (let i = 0; i < next.count; i++)
    expect([next.getX(i), next.getY(i), next.getZ(i)]).toEqual([0, 0, 0]);
  expect(patchGeometry([arch], 2, [2, 5]).index!.count).toBe(0);
});
