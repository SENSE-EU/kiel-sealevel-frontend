import { expect, it } from 'vitest';
import { MEADOW, nextScale, PLANTED } from './detail';

it.each([MEADOW.desktop, MEADOW.phone, PLANTED.desktop, PLANTED.phone])(
  'each level can morph into the next: $blades',
  (detail) => {
    const { blades, segments, switches } = detail;
    expect(switches).toHaveLength(segments.length - 1);
    expect(blades).toHaveLength(segments.length);
    segments.slice(1).forEach((s, i) => expect(s * 2).toBe(segments[i]));
    blades
      .slice(1)
      .forEach((b, i) => expect(b).toBeLessThanOrEqual(blades[i]!));
    // A level only starts to change (at 0.65 of its switch) after the one before has finished.
    switches
      .slice(1)
      .forEach((s, i) => expect(s * 0.65).toBeGreaterThanOrEqual(switches[i]!));
  },
);

it('eases towards its goal but never goes over the budget', () => {
  const grass = (s: number) => 100_000 * s;
  const recovering = nextScale(0.3, 80_000, grass, 0.016);
  expect(recovering).toBeGreaterThan(0.3);
  expect(recovering).toBeLessThan(0.35);
  // Comfortable at 0.76, allowed up to 0.8: from 0.79 it eases, from 1 it is cut to what fits.
  const easing = nextScale(0.79, 80_000, grass, 0.016);
  expect(easing).toBeGreaterThan(0.78);
  expect(easing).toBeLessThan(0.79);
  expect(grass(nextScale(1, 80_000, grass, 0.016))).toBeLessThanOrEqual(80_000);
});
