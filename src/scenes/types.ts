/**
 * What the 3D team delivers for one scene: where the files are and how they are laid out. No three.js
 * imports, so the registry and preloading stay out of the 3D chunk.
 */
export interface ScenePackage {
  /** Folder the files are served from, ending in `/`. */
  root: string;
  /** Sea floor, props and every viewpoint and hotspot node. */
  base: string;
  /** Sites along one seabed, far enough apart that the fog hides one from the other. */
  chapters: { id: string; centre: [number, number, number]; pack?: string }[];
  vegetation?: { meshes: string; instances: string };
  detail: { file: string; objects: string[]; radius: number }[];
}

export interface SceneEntry {
  package: ScenePackage;
  /** A lazy import, so a scene's settings and modules download with the 3D code, not with the app. */
  definition: () => Promise<
    import('@/engine/underwater/definition').SceneDefinition
  >;
}
