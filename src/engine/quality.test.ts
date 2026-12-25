import { expect, it } from 'vitest';
import { startQuality, watchFrame, type Quality } from './quality';

const run = (state: Quality, frames: (number | null)[], levels = 3) =>
  frames.reduce((at, ms) => watchFrame(at, ms, levels), state);
const frames = (count: number, ms: number) =>
  Array.from({ length: count }, () => ms);

it('steps down when most frames are slow, one level at a time', () => {
  const slow = run(startQuality(), frames(120, 55));
  expect(slow.level).toBe(1);
  expect(run(slow, frames(120, 55)).level).toBe(2);
});

it('stays put at the 30 fps phones idle at, and at anything faster', () => {
  expect(run(startQuality(), frames(2000, 33.4)).level).toBe(0);
  expect(run(startQuality(), frames(2000, 16.7)).level).toBe(0);
});

it('never steps back up', () => {
  const slow = run(startQuality(), frames(120, 55));
  expect(run(slow, frames(5000, 16)).level).toBe(1);
});
