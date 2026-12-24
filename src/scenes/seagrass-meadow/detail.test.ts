import { expect, it } from 'vitest';
import {
  fitScale,
  levelFor,
  MEADOW,
  MIN_SCALE,
  nextScale,
  PLANTED,
} from './detail';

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

it('a level starts exactly at its switch', () => {
  expect([0.99, 1, 2.4, 5].map((d) => levelFor(d, [1, 2.4, 5], 1))).toEqual([
    0, 1, 2, 3,
  ]);
  expect(levelFor(1.3, [1, 2.4, 5], 0.5)).toBe(2);
});

it('pulls detail in only as far as the budget needs', () => {
  expect(fitScale(78_000, () => 60_000)).toBe(1);
  const scale = fitScale(68_000, (s) => 100_000 * s);
  expect(scale).toBeGreaterThan(0.675);
  expect(scale).toBeLessThanOrEqual(0.68);
  expect(fitScale(0, () => 60_000)).toBe(MIN_SCALE);
});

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

it('settles at once when the clock is frozen', () => {
  const grass = (s: number) => 100_000 * s;
  expect(nextScale(1, 80_000, grass, 0)).toBeCloseTo(0.76, 1);
  expect(nextScale(0.3, 200_000, grass, 0)).toBe(1);
});

it('a device that cannot keep up gets a lower ceiling, reached gently', () => {
  const grass = (s: number) => 10_000 * s;
  expect(nextScale(1, 80_000, grass, 0, 0.5)).toBe(0.5);
  const first = nextScale(1, 80_000, grass, 0.033, 0.5);
  expect(first).toBeGreaterThan(0.9);
  expect(first).toBeLessThan(1);
});
