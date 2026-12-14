import { Vector2, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { rippleGround } from './rippleGround';

const module = rippleGround({
  direction: [0.906, -0.423],
  musselBed: { centre: [4.5, 4.5], radius: 1.9 },
});

it('ripple ground puts the mussel bed where the stage says', () => {
  const bed = module.shader!.uniforms!.uMusselBed!.value as Vector3;
  expect([bed.x, bed.y, bed.z]).toEqual([4.5, 4.5, 1.9]);
  const direction = module.shader!.uniforms!.uRippleDir!.value as Vector2;
  expect([direction.x, direction.y]).toEqual([0.906, -0.423]);
});

it('does not inline the bed position or the ripple direction in the GLSL', () => {
  const { declarations, albedo, normal } = module.shader!.ground!;
  const glsl = [declarations, albedo, normal].join('\n');
  expect(glsl).not.toContain('4.5');
  expect(glsl).not.toContain('0.906');
  expect(glsl).not.toContain('1.9)');
});

it('only touches the ground hooks', () => {
  const { ground, ...others } = module.shader!;
  expect(ground).toBeDefined();
  expect(Object.keys(others)).toEqual(['uniforms']);
});
