import type { SceneDefinition } from '@/engine/underwater/definition';
import { boulders } from '@/engine/underwater/modules/boulders';
import {
  bushes,
  LEAF_SWITCHES,
  RED_BUSH_SWITCHES,
  TWIG_SWITCHES,
  WRACK_SWITCHES,
} from './bushes';
import { casing } from './casing';
import { fish } from './fish';
import { kelp, KELP_SWITCHES } from './kelp';
import { MUSSEL_SWITCHES, singleMussels } from './mussels';
import { pileShells } from './pileShells';
import { plume } from './plume';
import { shellFuzz } from './shellFuzz';
import { starfish } from './starfish';
import { survey } from './survey';
import { fuzzTurfVegetation, turfGround } from './turfGround';

const simpler = (switches: readonly number[]) =>
  switches.map((from) => ({ from }));

export const definition: SceneDefinition = {
  // The `baltic` preset of the 3D team's S1 viewer (25 Nov 2026), and its LOOK.
  look: {
    fogLow: '#2e573c',
    fogHigh: '#4c8160',
    density: [0.22, 0.115, 0.24],
    silt: '#33402a',
    sun: '#f0e294',
    sunI: 2.0,
    sky: '#8a9a52',
    ground: '#2a2a16',
    hemiI: 0.95,
    exposure: 1.05,
    tm: 'agx',
    caustics: 0.5,
    shaft: '#5fb3a3',
    floc: '#4d4f42',
    sat: 1.0,
    bottomFog: [0.22, 0.6],
    causticScale: 2.4,
    shadowIntensity: 0.85,
    contrast: 1.3,
    visibility: 12.5,
  },
  stage: {
    sunDirection: [-0.42, 1.0, 0.2],
    caustics: { centre: [0.4, 0.3], size: 12 },
    shafts: {
      height: 5.5,
      spots: [
        [1.6, 0.4, -1.2, 0.2],
        [0.6, 0.8, -2.2, 0.35],
        [2.4, 0.5, -0.4, 0.25],
        [-1.2, 0.6, -2.8, 0.3],
      ],
    },
    snow: { count: 3000, size: [12, 3, 12] },
    shadow: { halfSize: 5, far: 25 },
    camera: { near: 0.05, horizontalFov: 61.9, maxVerticalFov: 74 },
    swayScale: 0.25,
    focus: [
      ['hs_pile', 1.7],
      ['hs_corrosion', 0.8],
      ['hs_lifting', 1.45],
    ],
    vegetation: {
      simplify: [
        [/^VEG_Mussel/, simpler(MUSSEL_SWITCHES)],
        [/^VEG_SugarKelp/, simpler(KELP_SWITCHES)],
        [/^VEG_MunBush/, simpler(TWIG_SWITCHES)],
        [/^VEG_RedBush/, simpler(RED_BUSH_SWITCHES)],
        [/^VEG_RedAlgae/, simpler(LEAF_SWITCHES)],
        [/^VEG_Bladderwrack/, simpler(WRACK_SWITCHES)],
      ],
    },
    ground: /^ENV_(Seabed(_c\d)?|PileMound)$/,
  },
  modules: [
    turfGround,
    () =>
      boulders({
        stones: /^ENV_Stones/,
        // Most are only a hand wide, so each gets the detail its own size asks for.
        levels: (size) =>
          [7, 4, 2, 1]
            .map((detail, i) => ({ detail, from: size * [0, 13, 21, 36][i]! }))
            .slice(size > 0.25 ? 0 : 1)
            .map((level, i) => (i ? level : { ...level, from: 0 })),
        together: true,
        ground: /^ENV_Seabed_c/,
        settle: true,
        round: 0.8,
        broken: [0.88, 1.05],
        colours: {
          rock: [0.175, 0.165, 0.165],
          film: [0.055, 0.052, 0.014],
          sand: [0.17, 0.155, 0.11],
          contrast: 1.6,
        },
        floor: { centre: [0, -10], metres: [16, 36], cells: [256, 576] },
      }),
    shellFuzz,
    pileShells,
    () => casing('PROP_Shell_155mm_01'),
    plume({
      casing: 'PROP_Shell_155mm_01',
      hotspot: 'hs_corrosion',
      direction: [0.96, -0.27],
      width: 0.06,
      length: 3.0,
      label: {
        en: ['Dissolved TNT', 'made visible · invisible in reality'],
        de: ['Gelöstes TNT', 'sichtbar gemacht · in Wirklichkeit unsichtbar'],
      },
    }),
    // Placeholder vehicle until GEOMAR provides a real model. Lane 2 passes the hotspot 3 view, lane 3
    // runs over the mine; 1.7 m up clears the mine's horns.
    survey({
      chapter: 'mine',
      hotspot: 'hs_survey',
      subject: 'PROP_Mine_01',
      lanes: [-5.6, -3.1, -0.6, 1.9],
      from: -5.5,
      to: 5.5,
      height: 1.7,
      speed: 1.0,
      halfWidth: 1.6,
      label: {
        en: ['Multibeam sonar', 'sound, made visible · maps the seabed'],
        de: [
          'Fächerecholot',
          'Schall, sichtbar gemacht · kartiert den Meeresboden',
        ],
      },
    }),
    fish,
    () => singleMussels({ plumeK: 2.4 }),
    starfish,
    { name: 'seaweeds', vegetation: [kelp, ...bushes] },
    fuzzTurfVegetation,
  ],
};
