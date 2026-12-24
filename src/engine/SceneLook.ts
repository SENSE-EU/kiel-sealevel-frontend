/** One step of quality: how much of the scene's detail to draw, and the sharpest it may be. */
export interface QualityLevel {
  /** Share of the usual detail, 0-1. */
  detail: number;
  maxPixelRatio: number;
}

/**
 * Everything around a scene's models: water, light, particles. The built-in scenes use the procedural
 * environment; scenes from the 3D team bring their own (see underwater/).
 */
export interface SceneLook {
  /** Called every frame, before rendering. */
  update(seconds: number, deltaSeconds: number): void;
  dispose(): void;
  /** Scales the camera's idle drift, for scenes built at close range. Default 1. */
  swayScale?: number;
  /** Pins further than this from the camera (m) are hidden, so another site's pins don't show through fog. */
  pinRange?: number;
  /** The framing the scene was composed for. */
  camera?: {
    near: number;
    far: number;
    /** Kept on landscape screens, up to `maxVerticalFov`. */
    horizontalFov: number;
    maxVerticalFov: number;
  };
  maxPixelRatio?: number;
  /** Most device pixels to draw per frame; big screens drop toward 1 device pixel per CSS pixel. */
  pixelBudget?: number;
  /**
   * What to fall back to, best first, on a device that can't keep up. The engine steps down when frames stay
   * slow and never back up. The first is how the scene starts.
   */
  qualityLevels?: readonly QualityLevel[];
  /** Draw with this share (0-1) of the usual detail. */
  setDetail?(share: number): void;
  /** Idle canvas refresh rate. Camera movement and scripted shots use the display rate. */
  idleFps?: number;
  /** The hotspot the camera is at (its model node name), or null. For effects tied to a hotspot. */
  focus?(anchor: string | null): void;
  /** Frames a hotspot with a scripted shot or its still pose for reduced motion. */
  startCameraShot?(anchor: string, reducedMotion: boolean): boolean;
  updateCameraShot?(seconds: number, deltaSeconds: number): boolean;
  cancelCameraShot?(): void;
}
