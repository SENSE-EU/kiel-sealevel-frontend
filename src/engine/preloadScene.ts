import { findLocalPackage } from './underwater/localPackages';

/**
 * Starts fetching what a scene needs, all at once rather than one after the other: the scene page, the 3D
 * code, the check for a local 3D team package and, when there is one, the code that loads it. Called when a
 * visitor points at a scene card, when the scene page starts loading its text and when the 3D view mounts;
 * the browser fetches each file only once.
 */
export function preloadScene(slug: string) {
  void import('@/components/scene/SceneExperience').catch(() => {});
  void import('./SceneEngine').catch(() => {});
  void findLocalPackage(slug).then((pkg) => {
    if (pkg) void import('./underwater/scenePackage').catch(() => {});
  });
}
