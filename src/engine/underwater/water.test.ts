import { expect, it } from 'vitest';
import { definition } from '@/scenes/munitions';
import { createUniforms } from './water';

const { look, stage } = definition;

it("uniforms take the look's colours", () => {
  const uniforms = createUniforms(look, stage);
  expect(uniforms.uFogLow.value.getHexString()).toBe('2e573c');
  expect(uniforms.uFogDensity.value.toArray()).toEqual([0.22, 0.115, 0.24]);
  expect(uniforms.uFar.value.y).toBe(12.5);
});

it("uniforms take the stage's caustic window", () => {
  const uniforms = createUniforms(look, stage);
  expect(uniforms.uCausticCenter.value.toArray()).toEqual([0.4, 0.3]);
  expect(uniforms.uCausticSize.value).toBe(12);
});

it("two scenes don't share uniform objects", () => {
  const first = createUniforms(look, stage);
  const second = createUniforms(look, stage);
  expect(first.uFogLow.value).not.toBe(second.uFogLow.value);
  expect(first.uSunDir.value).not.toBe(second.uSunDir.value);
});

it('refuses more than four focus subjects', () => {
  const focus: [string, number][] = [
    ['a', 1],
    ['b', 1],
    ['c', 1],
    ['d', 1],
    ['e', 1],
  ];
  expect(() => createUniforms(look, { ...stage, focus })).toThrow(
    'at most 4 focus subjects',
  );
});
