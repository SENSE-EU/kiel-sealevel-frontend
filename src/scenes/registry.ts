import type { SceneEntry } from './types';

/**
 * 3D team deliveries served with the app until the CMS can hold a multi-file scene, keyed by the exact scene
 * slug. The files live in `public/local/scenes/<slug>/`; when they are there, the app uses them for that scene
 * instead of the CMS model.
 */
const ENTRIES: Record<string, SceneEntry> = {
  // S1 seabed viewer, version of 25 Nov 2026: the dump site and, 20 m away, the moored mine.
  munitions: {
    package: {
      root: '/local/scenes/munitions/',
      base: 'seabed_scene.glb',
      chapters: [
        { id: 'dump-site', centre: [0, 0, 0] },
        { id: 'mine', centre: [0, 0, -20], pack: 'chapter_mine.glb' },
      ],
      vegetation: {
        meshes: 'vegetation.glb',
        instances: 'vegetation_instances.json',
      },
      detail: [
        { file: 'detail_mine.glb', objects: ['PROP_Mine_01'], radius: 2.2 },
        {
          file: 'detail_casing.glb',
          objects: ['PROP_Shell_155mm_01'],
          radius: 1.4,
        },
      ],
    },
    definition: () => import('./munitions').then((module) => module.definition),
  },
  // S2 seagrass meadow viewer, version of 4 Dec 2026: one site, 3-4 m deep.
  'seagrass-meadow': {
    package: {
      root: '/local/scenes/seagrass-meadow/',
      base: 'seabed_scene.glb',
      chapters: [{ id: 'meadow', centre: [0, 0, 0] }],
      vegetation: {
        meshes: 'vegetation.glb',
        instances: 'vegetation_instances.json',
      },
      detail: [],
    },
    definition: () =>
      import('./seagrass-meadow').then((module) => module.definition),
  },
};

/** Every slug that has an entry, whether or not its files are on this machine. */
export const registeredSlugs = (): string[] => Object.keys(ENTRIES);

/**
 * The entry for a scene, if its files are on this machine. Asked once per scene and remembered, so the check
 * can start before the 3D code arrives (see preloadScene) and not run again when it does.
 */
const found = new Map<string, Promise<SceneEntry | null>>();
export function findScenePackage(slug: string): Promise<SceneEntry | null> {
  let answer = found.get(slug);
  if (!answer) {
    answer = check(slug);
    found.set(slug, answer);
  }
  return answer;
}

async function check(slug: string): Promise<SceneEntry | null> {
  if (!Object.hasOwn(ENTRIES, slug)) return null;
  const entry = ENTRIES[slug]!;
  try {
    const response = await fetch(entry.package.root + entry.package.base, {
      method: 'HEAD',
    });
    // The dev server and nginx answer a missing file with the app's index.html.
    const type = response.headers.get('content-type') ?? '';
    return response.ok && !type.includes('text/html') ? entry : null;
  } catch {
    // A network blip shouldn't stick: ask again next time.
    found.delete(slug);
    return null;
  }
}
