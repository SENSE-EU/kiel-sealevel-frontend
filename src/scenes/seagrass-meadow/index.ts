import type { SceneDefinition } from '@/engine/underwater/definition';
import { mussels } from '@/engine/underwater/modules/mussels';
import { LITTER_FADE, meadow } from './meadow';
import { rippleGround } from './rippleGround';
import { waterSurface } from './waterSurface';

export const definition: SceneDefinition = {
  // The `fjord` preset of the 3D team's S2 viewer (4 Dec 2026), and its LOOK. A starting point, still to be
  // tuned against meadow reference photos.
  look: {
    fogLow: '#3c6f53',
    fogHigh: '#8fd1ad',
    density: [0.17, 0.075, 0.15],
    silt: '#56624a',
    sun: '#fff1b8',
    sunI: 3.0,
    sky: '#a9c98f',
    ground: '#4a4630',
    hemiI: 1.15,
    exposure: 1.1,
    tm: 'agx',
    caustics: 0.85,
    shaft: '#a6e6c6',
    floc: '#61705b',
    sat: 1.05,
    bottomFog: [0.08, 0.5],
    causticScale: 2.4,
    shadowIntensity: 0.85,
    contrast: 1.3,
    visibility: 12.5,
  },
  stage: {
    sunDirection: [-0.42, 1.0, 0.2],
    caustics: { centre: [0.4, 0.3], size: 12 },
    // Inherited from S1. These sit above S2's water surface at 3.6 m: flag for the tuning session.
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
    // Each step gives up some of both, because either can be what holds a phone back.
    phoneQuality: [
      { detail: 1, maxPixelRatio: 1.5 },
      { detail: 0.7, maxPixelRatio: 1.25 },
      { detail: 0.45, maxPixelRatio: 1 },
    ],
    focus: [],
    ground: /^ENV_Seabed$/,
    vegetation: {
      cellSize: 4,
      lod: [[/^VEG_(Shell|EelgrassLitter)/, LITTER_FADE[1]]],
      // Simplified, these can stay in view until the water hides them.
      simplify: [
        [
          /^VEG_Mussel/,
          [
            { from: 1.5, ratio: 0.6 },
            { from: 3.5, ratio: 0.35 },
            { from: 7, ratio: 0.2 },
          ],
        ],
        [
          /^VEG_Bladderwrack/,
          [
            { from: 4, ratio: 0.5 },
            { from: 7, ratio: 0.25 },
          ],
        ],
      ],
    },
  },
  modules: [
    rippleGround({
      direction: [0.906, -0.423],
      musselBed: { centre: [4.5, 4.5], radius: 1.9 },
    }),
    meadow(),
    mussels(),
    waterSurface({ height: 3.6, size: 90 }),
  ],
};
