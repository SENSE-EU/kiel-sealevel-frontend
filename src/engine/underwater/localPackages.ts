import type { ScenePackage } from './scenePackage';

/**
 * 3D team deliveries served with the app until the CMS can hold a multi-file scene. The files live in
 * `public/local/scenes/<slug>/`; when they are there, the app uses them for that scene instead of the CMS model.
 */
const LOCAL_PACKAGES: Record<string, ScenePackage> = {
  // S1 seabed viewer, version of 25 Nov 2026: the dump site and, 20 m away, the moored mine.
  munitions: {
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
    focus: [
      ['hs_pile', 1.7],
      ['hs_corrosion', 0.8],
      ['hs_lifting', 1.45],
    ],
    plume: {
      casing: 'PROP_Shell_155mm_01',
      hotspot: 'hs_corrosion',
      direction: [0.96, -0.27],
      width: 0.06,
      length: 3.0,
      label: {
        en: ['Dissolved TNT', 'made visible · invisible in reality'],
        de: ['Gelöstes TNT', 'sichtbar gemacht · in Wirklichkeit unsichtbar'],
      },
    },
    // Placeholder vehicle until GEOMAR provides a real model. Lane 2 passes the hotspot 3 view, lane 3
    // runs over the mine; 1.7 m up clears the mine's horns.
    survey: {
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
    },
  },
};

/**
 * The local package for a scene, if its files are on this machine. Asked once per scene and remembered, so
 * the check can start before the 3D code arrives (see preloadScene) and not run again when it does.
 */
const found = new Map<string, Promise<ScenePackage | null>>();
export function findLocalPackage(slug: string): Promise<ScenePackage | null> {
  let answer = found.get(slug);
  if (!answer) {
    answer = check(slug);
    found.set(slug, answer);
  }
  return answer;
}

async function check(slug: string): Promise<ScenePackage | null> {
  const pkg = LOCAL_PACKAGES[slug];
  if (!pkg) return null;
  try {
    const response = await fetch(pkg.root + pkg.base, { method: 'HEAD' });
    // The dev server and nginx answer a missing file with the app's index.html.
    const type = response.headers.get('content-type') ?? '';
    return response.ok && !type.includes('text/html') ? pkg : null;
  } catch {
    // A network blip shouldn't stick: ask again next time.
    found.delete(slug);
    return null;
  }
}
