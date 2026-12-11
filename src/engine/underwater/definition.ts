import type { PlumeConfig, SurveyConfig } from './effects';

/** '#rrggbb', sRGB as the reference viewer writes it. */
type Rgb = string;

/**
 * How a scene's water appears. The first group uses the verbatim keys of the reference viewer's `WATER`
 * presets, so a preset is pasted in, not translated; the rest come from the viewer's `LOOK`.
 */
export interface Look {
  fogLow: Rgb;
  fogHigh: Rgb;
  /** Absorption per metre for red, green and blue. */
  density: [number, number, number];
  silt: Rgb;
  sun: Rgb;
  sunI: number;
  sky: Rgb;
  ground: Rgb;
  hemiI: number;
  exposure: number;
  tm?: 'agx' | 'neutral';
  caustics: number;
  shaft: Rgb;
  floc: Rgb;
  sat: number;
  /** Extra murk at the floor: density per metre, scale height in metres. */
  bottomFog: [density: number, height: number];
  /** Caustic cells per metre before warping. */
  causticScale: number;
  shadowIntensity: number;
  contrast: number;
  /** Full fog by this distance (m): nothing past it is drawn. */
  visibility: number;
}

/** Where a scene's water effects sit, fixed by the model's layout. */
export interface Stage {
  /** Towards the sun; normalised by the runtime. */
  sunDirection: [number, number, number];
  caustics: { centre: [x: number, z: number]; size: number };
  shafts: {
    height: number;
    spots: [x: number, rTop: number, z: number, rBottom: number][];
  };
  snow: { count: number; size: [number, number, number] };
  shadow: { halfSize: number; far: number };
  camera: { near: number; horizontalFov: number; maxVerticalFov: number };
  swayScale: number;
  /** The subjects the light gathers on: anchor node and radius in metres. At most 4. */
  focus: [anchor: string, radius: number][];
  /** Meshes that get the sand shader and the ground module's hooks. */
  ground: RegExp;
}

/** An optional piece of behaviour a scene switches on. Grown in the module contract task. */
export interface SceneModule {
  name: string;
}

export interface SceneDefinition {
  look: Look;
  stage: Stage;
  modules: SceneModule[];
  /** The dissolving fill at an open casing, shown at its hotspot. Moves into a module with the plume. */
  plume?: PlumeConfig;
  /** A survey AUV flying lanes over one chapter, featured at its hotspot. Moves into a module with the survey. */
  survey?: SurveyConfig & { chapter: string };
}
