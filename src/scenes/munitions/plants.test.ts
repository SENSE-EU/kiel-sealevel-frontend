import { Mesh, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import type { VegetationRecipe } from '@/engine/underwater/definition';
import {
  bushes,
  LEAF_SWITCHES,
  RED_BUSH_SWITCHES,
  TWIG_SWITCHES,
  WRACK_SWITCHES,
} from './bushes';
import { kelp, KELP_SWITCHES } from './kelp';
import { MUSSEL_SWITCHES, singleMussels } from './mussels';

const recipes: VegetationRecipe[] = [
  ...singleMussels({ plumeK: 2.4 }).vegetation!,
  kelp,
  ...bushes,
];

/** The package's prototypes: the most triangles up close, and how far each may reach from its root (m). */
describe.each([
  ['VEG_Mussel_01_WEB', MUSSEL_SWITCHES, 200, 1.05],
  ['VEG_SugarKelp_01_WEB', KELP_SWITCHES, 1300, 1.5],
  ['VEG_MunBush_02_WEB', TWIG_SWITCHES, 800, 0.08],
  ['VEG_RedBush_03_WEB', RED_BUSH_SWITCHES, 3000, 0.16],
  ['VEG_RedAlgae_S01_WEB', LEAF_SWITCHES, 1050, 0.11],
  ['VEG_RedAlgae_P02_WEB', LEAF_SWITCHES, 900, 0.09],
  ['VEG_Bladderwrack_03_WEB', WRACK_SWITCHES, 7500, 0.4],
] as const)('%s', (name, switches, most, reach) => {
  const recipe = recipes.find(({ match }) => match.test(name))!;
  const prototype = new Mesh();
  prototype.name = name;
  const levels = [0, ...switches].map((_, level) =>
    recipe.geometry!(prototype, level),
  );
  const triangles = (geometry: BufferGeometry) => geometry.index!.count / 3;

  it('stands at every placement of the package', () => {
    expect(recipe.keep).toBeUndefined();
    expect(recipe.plant).toBeUndefined();
  });

  it('stays affordable, and turns into a much simpler copy with distance', () => {
    expect(triangles(levels[0]!)).toBeLessThan(most);
    for (let i = 1; i < levels.length; i++)
      expect(triangles(levels[i]!)).toBeLessThan(
        triangles(levels[i - 1]!) * 0.7,
      );
    for (const geometry of levels) {
      geometry.computeBoundingSphere();
      const { center, radius } = geometry.boundingSphere!;
      expect(center.length() + radius).toBeLessThan(reach * 1.6);
      for (const { array } of Object.values(geometry.attributes))
        expect(array.every(Number.isFinite)).toBe(true);
    }
  });
});
