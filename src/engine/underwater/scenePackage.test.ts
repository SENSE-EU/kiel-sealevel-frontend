import { Matrix4, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import type { ModuleInstance } from './definition';
import { runModules } from './scenePackage';
import type { VegetationData } from './vegetation';

const named = (name: string, calls: string[]): ModuleInstance => ({
  update: () => void calls.push(`update ${name}`),
  setStage: () => void calls.push(`stage ${name}`),
  focus: (anchor) => void calls.push(`focus ${name} ${anchor}`),
  dispose: () => void calls.push(`dispose ${name}`),
});

it('updates every module in order', () => {
  const calls: string[] = [];
  const run = runModules([named('a', calls), named('b', calls)]);
  run.update(1, 0.1);
  run.setStage(new Vector3());
  run.focus('hs_x');
  expect(calls).toEqual([
    'update a',
    'update b',
    'stage a',
    'stage b',
    'focus a hs_x',
    'focus b hs_x',
  ]);
});

it('the first module that takes a camera shot owns it', () => {
  const a = {
    startCameraShot: vi.fn(() => false),
    updateCameraShot: vi.fn(() => true),
    cancelCameraShot: vi.fn(),
    dispose() {},
  };
  const b = {
    startCameraShot: vi.fn(() => true),
    updateCameraShot: vi.fn(() => true),
    cancelCameraShot: vi.fn(),
    dispose() {},
  };
  const c = { ...b, startCameraShot: vi.fn(() => true) };
  const run = runModules([a, b, c]);
  expect(run.startCameraShot('hs_survey', false)).toBe(true);
  expect(c.startCameraShot).not.toHaveBeenCalled();
  expect(run.updateCameraShot(1, 0.1)).toBe(true);
  run.cancelCameraShot();
  expect(a.updateCameraShot).not.toHaveBeenCalled();
  expect(b.updateCameraShot).toHaveBeenCalledOnce();
  expect(a.cancelCameraShot).not.toHaveBeenCalled();
  expect(b.cancelCameraShot).toHaveBeenCalledOnce();
});

it('reports no shot when no module takes it', () => {
  const run = runModules([named('a', [])]);
  expect(run.startCameraShot('hs_x', false)).toBe(false);
  expect(run.updateCameraShot(1, 0.1)).toBe(false);
});

it('disposes every module instance in reverse order', () => {
  const calls: string[] = [];
  runModules([
    named('a', calls),
    named('b', calls),
    named('c', calls),
  ]).dispose();
  expect(calls).toEqual(['dispose c', 'dispose b', 'dispose a']);
});

it('moves the plants a module settles, and nothing else of the package', () => {
  const at = (x: number) => new Matrix4().setPosition(x, 0, 0).toArray();
  const settle = vi.fn((placement: Matrix4) => {
    placement.elements[13]! += 1;
  });
  const instances = {
    VEG_Mussel_01: [...at(1), ...at(2)],
    PROP_Crate: at(3),
  };
  runModules([{ settle, dispose() {} }]).settle({
    instances,
  } as unknown as VegetationData);
  expect(settle).toHaveBeenCalledTimes(2);
  expect(instances.VEG_Mussel_01.slice(12, 15)).toEqual([1, 1, 0]);
  expect(instances.VEG_Mussel_01.slice(28, 31)).toEqual([2, 1, 0]);
  expect(instances.PROP_Crate).toEqual(at(3));
});
