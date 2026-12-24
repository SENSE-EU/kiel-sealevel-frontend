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

it('relieves a very slow device within seconds, not after so many frames', () => {
  // Five frames a second: down one level in under six seconds.
  expect(run(startQuality(), frames(28, 200)).level).toBe(1);
});

it('stays put at the 30 fps phones idle at, and at anything faster', () => {
  expect(run(startQuality(), frames(2000, 33.4)).level).toBe(0);
  expect(run(startQuality(), frames(2000, 16.7)).level).toBe(0);
});

it('one long stall, or a few, changes nothing', () => {
  const stalls = Array.from({ length: 600 }, (_, i) => (i % 20 ? 33 : 900));
  expect(run(startQuality(), stalls).level).toBe(0);
});

it('never steps back up', () => {
  const slow = run(startQuality(), frames(120, 55));
  expect(run(slow, frames(5000, 16)).level).toBe(1);
});

it('gives a new level time to settle before judging it', () => {
  let state = startQuality();
  let first = 0;
  while (state.level === 0) {
    state = watchFrame(state, 55, 3);
    first++;
  }
  let second = 0;
  while (state.level === 1) {
    state = watchFrame(state, 55, 3);
    second++;
  }
  expect(first).toBeGreaterThan(30);
  expect(second).toBeGreaterThanOrEqual(first);
});

it('stops at the last level', () => {
  expect(run(startQuality(), frames(5000, 90)).level).toBe(2);
  expect(run(startQuality(), frames(5000, 90), 1).level).toBe(0);
});

it('a frozen clock or a hidden tab gives no frame time and does nothing', () => {
  const state = startQuality();
  expect(
    run(
      state,
      Array.from({ length: 500 }, () => null),
    ),
  ).toEqual(state);
});
