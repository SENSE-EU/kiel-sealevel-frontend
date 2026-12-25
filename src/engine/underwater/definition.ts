import type {
  BufferGeometry,
  Group,
  IUniform,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { QualityLevel } from '../SceneLook';
import type { Overlay } from './effects';
import type { VegetationData } from './vegetation';
import type { WaterizeOptions, WaterUniforms } from './water';

export type { WaterizeOptions };

/** The materials the water code can patch: the two of three.js that share its lighting hooks. */
export type WaterMaterial = MeshStandardMaterial | MeshLambertMaterial;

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

export interface SimplifyLevel {
  from: number;
  /** Share of the triangles to keep. Not for plants whose recipe shapes its own copies (`geometry`). */
  ratio?: number;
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
  /** For phones that can't keep up: see `SceneLook.qualityLevels`. */
  phoneQuality?: readonly QualityLevel[];
  /** Meshes that get the sand shader and the ground module's hooks. */
  ground: RegExp;
  vegetation?: {
    /** Metres. Instances are batched per cell of this size, not per chapter. */
    cellSize?: number;
    /** Prototypes matching a pattern are hidden beyond this camera distance (m). */
    lod?: [pattern: RegExp, metres: number][];
    /**
     * Plants matching a pattern are drawn with simplified copies further out: from each `from` (metres from
     * the camera, nearest first), a copy with about `ratio` of the triangles. Not with `instanceColour`.
     */
    simplify?: [pattern: RegExp, levels: SimplifyLevel[]][];
  };
}

/**
 * GLSL a module adds to the shared water shader, at named hook points. Hooks are compiled in only for scenes
 * that switch the module on, and the module's name is part of the program cache key.
 */
export interface ShaderHooks {
  /** Merged into every water material. */
  uniforms?: Record<string, IUniform>;
  /** Fragment, after the core water code. */
  declarations?: string;
  vertexDeclarations?: string;
  /** After the core sway in `begin_vertex`. */
  vertex?: string;
  /** Every material, after `<color_fragment>`. */
  albedo?: string;
  /** Sand materials only (see `Stage.ground`). */
  ground?: {
    declarations?: string;
    /** After `<color_fragment>`, after every module's `albedo`. */
    albedo?: string;
    /** After `<normal_fragment_maps>`. */
    normal?: string;
  };
  /** On `outgoingLight`, before `grade(applyWater(...))`. */
  tint?: string;
  /**
   * Per-material float uniforms, declared in both shaders and filled when the material compiles: from the
   * `waterize` options, overridable through `material.userData`.
   */
  perMaterial?: Record<
    string,
    (
      options: WaterizeOptions,
      data: Record<string, number | undefined>,
    ) => number
  >;
}

/** How one species of instanced vegetation is drawn. The first recipe that matches a prototype wins. */
export interface VegetationRecipe {
  match: RegExp;
  /**
   * The module draws this species itself: no batch is built, and it gets the placements instead, before
   * `ready`.
   */
  plant?: (source: {
    prototype: Mesh;
    name: string;
    matrices: Matrix4[];
  }) => void;
  /** Whether to draw the plant at a placement. Without it, all are. Not used with `plant`. */
  keep?: (placement: Matrix4) => boolean;
  /**
   * Another shape for this prototype, at the same placements: level 0, and one for each level the stage's
   * `simplify` lists for it, in place of the simplifier's. The vegetation disposes them.
   */
  geometry?: (prototype: Mesh, level: number) => BufferGeometry;
  /**
   * The material for this prototype, already waterized. Without it, or when it returns null, the generic
   * path applies: clone the GLB material, DoubleSide, waterize with the JSON sway.
   */
  material?: (
    prototype: Mesh,
    sway: number,
    waterize: (
      material: MeshStandardMaterial,
      options?: WaterizeOptions,
    ) => void,
    data: VegetationData,
  ) => MeshStandardMaterial | null;
  /** Called for each batch built, for animation or bookkeeping. */
  instanced?: (
    mesh: InstancedMesh,
    source: { name: string; data: VegetationData; matrices: Matrix4[] },
  ) => void;
  /** Default true. */
  castShadow?: boolean;
  /** Never split by chapter or cell (the herring school). */
  oneBatch?: boolean;
  /** A per-instance tint. */
  instanceColour?: (index: number) => [number, number, number];
}

/** What a module sees of the scene being built. */
export interface ModuleContext {
  root: Group;
  scene: Scene;
  renderer: WebGLRenderer;
  camera: PerspectiveCamera;
  uniforms: WaterUniforms;
  waterGlsl: string;
  phone: boolean;
  overlay: Overlay;
  look: Look;
  stage: Stage;
  packageRoot: string;
  chapters: readonly { id: string; centre: Vector3 }[];
  findObject(name: string): Object3D | null;
  /** Adds an object to the chapter at `at`, so it hides with it. */
  assignChapter(object: Object3D, at: Vector3): void;
  /** Patches a material with the shared water code and every module's hooks. */
  waterize(material: WaterMaterial, options?: WaterizeOptions): void;
}

/** A module's working state for one loaded scene. */
export interface ModuleInstance {
  update?(seconds: number, delta: number): void;
  /** The camera moved into another chapter. */
  setStage?(centre: Vector3): void;
  /**
   * Runs for every freshly loaded pack, after the core has prepared its materials and before its meshes
   * are assigned to chapters. `kind` is 'detail' for close-up packs, whose meshes are swapped onto the base
   * ones afterwards.
   */
  prepare?(pack: Object3D, kind?: 'pack' | 'detail'): void;
  /**
   * Runs for every plant and mussel once the packs are in, before they are drawn: moves one (a world matrix)
   * that stands on something the module rebuilt onto its new surface. Returns false to leave it out.
   */
  settle?(placement: Matrix4): boolean | void;
  /** Runs once, after every pack and the vegetation are in. */
  ready?(): void;
  /** Draw with this share (0-1) of the usual detail, because the device can't keep up. */
  setDetail?(share: number): void;
  focus?(anchor: string | null): void;
  startCameraShot?(anchor: string, reducedMotion: boolean): boolean;
  updateCameraShot?(seconds: number, delta: number): boolean;
  cancelCameraShot?(): void;
  dispose(): void;
}

/** An optional piece of behaviour a scene switches on. */
export interface SceneModule {
  /** Also part of the shader program cache key. */
  name: string;
  shader?: ShaderHooks;
  vegetation?: VegetationRecipe[];
  /** Creates the instance before any pack loads, so `prepare` sees every pack. */
  setup?(context: ModuleContext): ModuleInstance;
}

export interface SceneDefinition {
  look: Look;
  stage: Stage;
  /**
   * This definition outlives a visit, and a visit left early goes on loading into the next one. A module that
   * keeps anything between its hooks is given as a function, called once per visit.
   */
  modules: (SceneModule | (() => SceneModule))[];
}
