import { SphereGeometry } from 'three';
import { expect, it } from 'vitest';
import { simplifyGeometry } from './simplify';

it('keeps about the asked share of a sphere and leaves the original alone', async () => {
  const sphere = new SphereGeometry(1, 16, 12);
  const before = sphere.index!.count;
  const low = await simplifyGeometry(sphere, 0.35);
  expect(low.index!.count / before).toBeLessThan(0.45);
  expect(low.index!.count).toBeGreaterThan(0);
  expect(low.getAttribute('position')).toBe(sphere.getAttribute('position'));
  expect(sphere.index!.count).toBe(before);
});
