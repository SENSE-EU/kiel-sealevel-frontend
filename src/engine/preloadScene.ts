import { findScenePackage } from '@/scenes/registry';

/**
 * Starts fetching what a scene needs, all at once rather than one after the other: the scene page, the 3D
 * code, the check for a local 3D team package and, when there is one, the code that loads it and the scene's
 * definition. Called when a visitor points at a scene card, when the scene page starts loading its text and
 * when the 3D view mounts; the browser fetches each file only once.
 */
export function preloadScene(slug: string) {
  void import('@/components/scene/SceneExperience').catch(() => {});
  void import('./SceneEngine').catch(() => {});
  void findScenePackage(slug).then((entry) => {
    if (!entry) return;
    void import('./underwater/scenePackage').catch(() => {});
    void entry.definition().catch(() => {});
  });
}
