import { MeshStandardMaterial, ShaderLib } from 'three';
import { describe, expect, it } from 'vitest';
import { definition } from '@/scenes/munitions';
import type { SceneModule } from './definition';
import { createUniforms, waterize, type WaterizeOptions } from './water';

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

describe('waterize hook points', () => {
  const compile = (
    options: WaterizeOptions,
    modules: SceneModule[],
    data: Record<string, number> = {},
  ) => {
    const material = new MeshStandardMaterial();
    Object.assign(material.userData, data);
    waterize(material, createUniforms(look, stage), options, modules);
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    };
    material.onBeforeCompile(shader as never, undefined as never);
    return { material, shader };
  };
  const probe: SceneModule = { name: 'probe', shader: { tint: '/*probe*/' } };

  it("a module's tint is compiled in only when the module is on", () => {
    expect(compile({}, [probe]).shader.fragmentShader).toContain('/*probe*/');
    expect(compile({}, []).shader.fragmentShader).not.toContain('/*probe*/');
  });

  it('the tint lands before the water is applied', () => {
    const { fragmentShader } = compile({}, [probe]).shader;
    expect(fragmentShader.indexOf('/*probe*/')).toBeLessThan(
      fragmentShader.indexOf('grade(applyWater'),
    );
  });

  it('ground hooks apply to sand only', () => {
    const ground: SceneModule = {
      name: 'ground',
      shader: {
        ground: {
          declarations: '/*decl*/',
          albedo: '/*ground*/',
          normal: '/*normal*/',
        },
      },
    };
    const sand = compile({ sand: true }, [ground]).shader.fragmentShader;
    const other = compile({}, [ground]).shader.fragmentShader;
    for (const marker of ['/*decl*/', '/*ground*/', '/*normal*/']) {
      expect(sand).toContain(marker);
      expect(other).not.toContain(marker);
    }
  });

  it('every-material albedo and vertex hooks are added after their core chunks', () => {
    const hooks: SceneModule = {
      name: 'hooks',
      shader: { albedo: '/*albedo*/', vertex: '/*vertex*/' },
    };
    const { shader } = compile({}, [hooks]);
    expect(shader.fragmentShader).toContain(
      '#include <color_fragment>\n/*albedo*/',
    );
    expect(shader.vertexShader).toContain('/*vertex*/');
  });

  it('program cache key names the modules', () => {
    const key = (modules: SceneModule[]) =>
      compile({}, modules).material.customProgramCacheKey();
    expect(key([])).not.toBe(key([probe]));
    expect(key([probe])).toBe(key([probe]));
  });

  it('per-material weights default from options', () => {
    const weighted: SceneModule = {
      name: 'weighted',
      shader: {
        perMaterial: {
          uProbeK: (options, data) => data.probeK ?? (options.sand ? 1 : 0),
        },
      },
    };
    const uniform = (options: WaterizeOptions, data?: Record<string, number>) =>
      compile(options, [weighted], data).shader.uniforms.uProbeK?.value;
    expect(uniform({ sand: true })).toBe(1);
    expect(uniform({})).toBe(0);
    expect(uniform({ sand: true }, { probeK: 2.4 })).toBe(2.4);
  });

  it('module uniforms are merged and declared', () => {
    const uniforms = { uProbe: { value: 3 } };
    const { shader } = compile({}, [
      {
        name: 'u',
        shader: { uniforms, declarations: 'uniform float uProbe;' },
      },
    ]);
    expect(shader.uniforms.uProbe).toBe(uniforms.uProbe);
    expect(shader.fragmentShader).toContain('uniform float uProbe;');
  });
});
