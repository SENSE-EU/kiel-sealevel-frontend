import type { PlumeConfig, SurveyConfig } from './effects';

/**
 * Everything the underwater runtime needs to know about one scene besides its files. Grown over the next
 * tasks: the look, the stage and the scene modules join the settings below.
 */
export interface SceneDefinition {
  /** The chapter subjects the light gathers on: anchor node and radius in metres. */
  focus: [anchor: string, radius: number][];
  /** The dissolving fill at an open casing, shown at its hotspot. */
  plume?: PlumeConfig;
  /** A survey AUV flying lanes over one chapter, featured at its hotspot. */
  survey?: SurveyConfig & { chapter: string };
}
