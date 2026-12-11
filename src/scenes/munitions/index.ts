import type { SceneDefinition } from '@/engine/underwater/definition';

export const definition: SceneDefinition = {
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
};
