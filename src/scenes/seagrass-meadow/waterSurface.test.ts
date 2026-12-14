import { Group } from 'three';
import { expect, it } from 'vitest';
import type { ModuleContext } from '@/engine/underwater/definition';
import { createUniforms } from '@/engine/underwater/water';
import { definition } from './index';
import { waterSurface } from './waterSurface';

it('the surface sits at the given height and is removed on dispose', () => {
  const root = new Group();
  const uniforms = createUniforms(
    definition.look,
    definition.stage,
  ) as ModuleContext['uniforms'];
  const instance = waterSurface({ height: 3.6, size: 90 }).setup!({
    root,
    uniforms,
    waterGlsl: '// water',
  } as unknown as ModuleContext);
  const surface = root.getObjectByName('FX_WaterSurface')!;
  expect(surface.position.y).toBe(3.6);
  instance.dispose();
  expect(root.getObjectByName('FX_WaterSurface')).toBeUndefined();
});
