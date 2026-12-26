import {
  CylinderGeometry,
  Group,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { expect, it, vi } from 'vitest';
import type { ModuleContext } from '@/engine/underwater/definition';
import { starfish } from './starfish';

it('keeps every starfish, lays it on what is below, and frees everything', () => {
  const pack = new Group();
  const floor = new Mesh(new PlaneGeometry(4, 4).rotateX(-Math.PI / 2));
  floor.name = 'ENV_Seabed_c1';
  const star = (x: number) =>
    new CylinderGeometry(0.04, 0.05, 0.01, 10, 1).translate(x, 0.008, 0);
  const stars = new Mesh(mergeGeometries([star(-1), star(0), star(1)]));
  stars.name = 'VEG_Starfish_Draped_Seabed';
  pack.add(floor, stars);
  const camera = new PerspectiveCamera();
  camera.position.set(0, 0.3, 0);
  const instance = starfish().setup!({
    camera,
    waterize: () => {},
  } as unknown as ModuleContext);
  instance.prepare!(pack, 'pack');
  instance.ready!();
  instance.update!(0, 0);

  const position = stars.geometry.getAttribute('position');
  const seen = new Set<number>();
  for (let i = 0; i < position.count; i++) {
    seen.add(Math.round(position.getX(i)));
    expect(position.getY(i)).toBeGreaterThan(-0.004);
    expect(position.getY(i)).toBeLessThan(0.02);
  }
  expect(seen).toEqual(new Set([-1, 0, 1]));
  expect(stars.geometry.drawRange.count / 3).toBeLessThan(3500);

  const freed = vi.fn();
  stars.geometry.addEventListener('dispose', freed);
  instance.dispose();
  expect(freed).toHaveBeenCalledOnce();
});
