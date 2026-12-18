import type { ContentSource, Hotspot, RichText, Scene } from '@/content/types';
import type { Locale } from '@/i18n/locales';

type Localised = Record<Locale, string>;

const paragraph = (text: string): RichText => [
  { type: 'paragraph', children: [{ type: 'text', text }] },
];

const placeholderBody: Localised = {
  de: 'Platzhaltertext. Der endgültige Text kommt aus dem CMS, sobald er freigegeben ist.',
  en: 'Placeholder text. The final copy comes from the CMS once it has been cleared.',
};

interface MockHotspot {
  anchor?: string;
  title: Localised;
  body?: Localised;
  video?: boolean;
  /** Pictures with their captions and descriptions in both languages (the hero photo stands in for each). */
  images?: { caption: Localised; alt: Localised }[];
}

// Captions from the GEOMAR media inventory, plus a long one to check that captions wrap instead of being cut.
const munitionImages: MockHotspot['images'] = [
  {
    caption: {
      de: 'Nicht explodierte Seemine am Meeresboden',
      en: 'Unexploded sea mine on the seabed',
    },
    alt: {
      de: 'Eine runde, bewachsene Seemine liegt auf sandigem Grund.',
      en: 'A round, overgrown sea mine lies on sandy ground.',
    },
  },
  {
    caption: {
      de: 'Korrodierte Fi-103-(V1-)Gefechtsköpfe – Sprengstoff löst sich im Wasser',
      en: 'Corroded Fi 103 (V1) warheads — explosive dissolving into the water',
    },
    alt: {
      de: 'Aufgerissene, rostige Gefechtsköpfe zwischen Muscheln.',
      en: 'Split, rusted warheads among mussels.',
    },
  },
  {
    caption: {
      de: 'Ein Forschungstaucher dokumentiert eine korrodierte Granathülse in der Kolberger Heide, in etwa 12 m Tiefe und bei schlechter Sicht',
      en: 'A research diver documents a corroded shell casing at Kolberger Heide, at about 12 m depth and in poor visibility',
    },
    alt: {
      de: 'Ein Taucher mit Lampe neben einer Granathülse am Meeresgrund.',
      en: 'A diver with a lamp next to a shell casing on the seabed.',
    },
  },
];

type MockViewpoint = Localised & { anchor?: string };

interface MockScene {
  slug: string;
  active?: boolean;
  title: Localised;
  teaser: Localised;
  credits?: Localised;
  viewpoints: MockViewpoint[];
  hotspots: MockHotspot[];
}

const numbered = (from: number, to: number): MockHotspot[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    title: { de: `Station ${from + i}`, en: `Hotspot ${from + i}` },
  }));

const scenes: MockScene[] = [
  {
    slug: 'munitions',
    title: { de: 'Munition im Meer', en: 'Munitions in the sea' },
    teaser: {
      de: 'Kolberger Heide · Kieler Außenförde',
      en: 'Kolberger Heide · Kiel outer fjord',
    },
    credits: {
      de: '3D-Modell: Platzhalter · Texte: SENSE-Projekt',
      en: '3D model: placeholder · Text: SENSE project',
    },
    viewpoints: [
      {
        anchor: 'vp_pile',
        de: 'Über einem Munitionshaufen',
        en: 'Above a munition pile',
      },
      {
        anchor: 'vp_casing',
        de: 'Nahaufnahme einer Granathülle',
        en: 'Close on a single casing',
      },
      {
        anchor: 'vp_survey',
        de: 'Ein Vermessungsfahrzeug im Einsatz',
        en: 'A survey vehicle at work',
      },
      { de: 'Der Blasenschleier', en: 'The bubble curtain' },
    ],
    hotspots: [
      {
        anchor: 'hs_pile',
        title: { de: 'Was hier unten liegt', en: "What's down here" },
        body: {
          de: placeholderBody.de,
          en: 'Around 1.6 million tonnes of conventional ammunition — and up to 5,000 tonnes of chemical ammunition — lie in the North Sea and the Baltic: sea mines, bombs, grenades, phosphorus. Most dates from the two world wars. Some was deliberately dumped, some lost in accidents. It has rested on the seabed ever since.',
        },
        images: munitionImages,
      },
      {
        anchor: 'hs_corrosion',
        title: { de: 'Es bleibt nicht dicht', en: "It doesn't stay sealed" },
        video: true,
        body: {
          de: placeholderBody.de,
          en: 'The casings are rusting through. As they corrode, the sunken munitions release harmful substances into the water and sediment, year after year — a danger to marine life, plants and possibly people. The threat is no longer only an explosion; it is slow, spreading contamination.',
        },
      },
      {
        anchor: 'hs_survey',
        title: { de: 'Finden', en: 'Finding it' },
      },
      {
        anchor: 'hs_lifting',
        title: { de: 'Bergen', en: 'Lifting it out' },
      },
      {
        title: {
          de: 'Das Meer bei der Arbeit schützen',
          en: 'Protecting the sea while you work',
        },
      },
      {
        title: {
          de: 'Jemand kümmert sich darum',
          en: 'Someone is dealing with it',
        },
      },
    ],
  },
  {
    slug: 'seagrass-meadow',
    title: {
      de: 'Meeresbiodiversität & Wassertemperatur',
      en: 'Marine biodiversity & water temperature',
    },
    teaser: {
      de: 'Kieler Förde · flache Seegraswiese',
      en: 'Kiel Fjord · shallow seagrass meadow',
    },
    viewpoints: [
      {
        anchor: 'vp_meadow',
        de: 'In der Seegraswiese',
        en: 'Inside the seagrass meadow',
      },
      {
        anchor: 'vp_restoration',
        de: 'Die Renaturierungsfläche',
        en: 'The restoration plot',
      },
      {
        anchor: 'vp_monitor',
        de: 'Die Messstation',
        en: 'The monitoring station on the pier',
      },
      {
        anchor: 'vp_mussel',
        de: 'Die Muschelbank am Rand',
        en: "The mussel bed at the meadow's edge",
      },
    ],
    // The S2 panel texts (CT-07 to CT-12). German copies the English until the translations are signed off.
    hotspots: [
      {
        anchor: 'hs_seagrass',
        title: { de: 'Seagrass: a super plant', en: 'Seagrass: a super plant' },
        body: {
          de: 'Seagrass meadows are all-rounders. Their root and rhizome systems stabilise the seafloor and help protect coastlines from erosion. They provide shelter and food for juvenile fish and many other marine organisms, improve water quality and store large amounts of carbon, particularly in the sediment beneath them. Seagrass grows in shallow, sunlit coastal waters around the world. Yet meadows are declining in many regions. Major causes include excessive nutrient inputs, rising water temperatures and coastal development.',
          en: 'Seagrass meadows are all-rounders. Their root and rhizome systems stabilise the seafloor and help protect coastlines from erosion. They provide shelter and food for juvenile fish and many other marine organisms, improve water quality and store large amounts of carbon, particularly in the sediment beneath them. Seagrass grows in shallow, sunlit coastal waters around the world. Yet meadows are declining in many regions. Major causes include excessive nutrient inputs, rising water temperatures and coastal development.',
        },
      },
      {
        anchor: 'hs_warming',
        title: { de: 'A warming fjord', en: 'A warming fjord' },
        body: {
          de: 'Kiel Fjord has always experienced cold winters and warm summers. But alongside these natural seasonal variations, it also experiences short-term temperature extremes. During marine heatwaves, surface water temperatures can rise by more than one degree Celsius in a single day. Such rapid temperature changes can put marine organisms under considerable stress.',
          en: 'Kiel Fjord has always experienced cold winters and warm summers. But alongside these natural seasonal variations, it also experiences short-term temperature extremes. During marine heatwaves, surface water temperatures can rise by more than one degree Celsius in a single day. Such rapid temperature changes can put marine organisms under considerable stress.',
        },
      },
      {
        anchor: 'hs_heat',
        title: {
          de: 'The effects of rising temperatures',
          en: 'The effects of rising temperatures',
        },
        body: {
          de: 'Rising temperatures are changing life beneath the surface, but not all species respond in the same way. Mussels react to heat stress by closing their shells. Fish move into cooler waters at greater depths whenever possible. Repeated marine heatwaves can impair the growth and recovery of seagrass and seaweed. While cold-adapted species may increasingly lose suitable habitats, some warm-water species are expanding their range. Gradually, the composition of marine communities in Kiel Fjord is changing.',
          en: 'Rising temperatures are changing life beneath the surface, but not all species respond in the same way. Mussels react to heat stress by closing their shells. Fish move into cooler waters at greater depths whenever possible. Repeated marine heatwaves can impair the growth and recovery of seagrass and seaweed. While cold-adapted species may increasingly lose suitable habitats, some warm-water species are expanding their range. Gradually, the composition of marine communities in Kiel Fjord is changing.',
        },
      },
      {
        anchor: 'hs_arrivals',
        title: {
          de: 'New arrivals and range-expanding species',
          en: 'New arrivals and range-expanding species',
        },
        body: {
          de: 'Milder winters are disrupting the seasonal rhythms of the sea. Herring begin spawning earlier, their larvae hatch sooner and need food earlier in the year. But food availability does not necessarily follow the same schedule: shifts in plankton blooms can mean that suitable food is scarce when young herring need it most. Marine communities are changing, too, as new species arrive. One example is the brush-clawed shore crab (Hemigrapsus takanoi), originally from the northwest Pacific, which was first recorded in Kiel Fjord in 2014.',
          en: 'Milder winters are disrupting the seasonal rhythms of the sea. Herring begin spawning earlier, their larvae hatch sooner and need food earlier in the year. But food availability does not necessarily follow the same schedule: shifts in plankton blooms can mean that suitable food is scarce when young herring need it most. Marine communities are changing, too, as new species arrive. One example is the brush-clawed shore crab (Hemigrapsus takanoi), originally from the northwest Pacific, which was first recorded in Kiel Fjord in 2014.',
        },
      },
      {
        anchor: 'hs_planting',
        title: { de: 'Putting it back by hand', en: 'Putting it back by hand' },
        body: {
          de: 'Lost seagrass meadows can be restored. Individual shoots are collected from healthy meadows and planted by hand into the seabed at suitable locations. Another method is to sow seagrass seeds, which can also be done by divers. Restoration takes time and patience: when light conditions, water quality and seabed characteristics are favourable, the plants can gradually spread through their underground rhizomes and new shoots. Over time, individual plants can grow into a continuous seagrass meadow.',
          en: 'Lost seagrass meadows can be restored. Individual shoots are collected from healthy meadows and planted by hand into the seabed at suitable locations. Another method is to sow seagrass seeds, which can also be done by divers. Restoration takes time and patience: when light conditions, water quality and seabed characteristics are favourable, the plants can gradually spread through their underground rhizomes and new shoots. Over time, individual plants can grow into a continuous seagrass meadow.',
        },
      },
      {
        anchor: 'hs_actionplan',
        title: {
          de: 'Working together (Action Plan)',
          en: 'Working together (Action Plan)',
        },
        body: {
          de: 'The Baltic Sea is an integral part of Schleswig-Holstein’s identity and shapes life throughout the region. It is also home to countless species, yet its ecological condition gives cause for concern. With its Baltic Sea Protection Action Plan 2030, the state sets out how it intends to better protect the sea and safeguard its future together with everyone who cares about it.',
          en: 'The Baltic Sea is an integral part of Schleswig-Holstein’s identity and shapes life throughout the region. It is also home to countless species, yet its ecological condition gives cause for concern. With its Baltic Sea Protection Action Plan 2030, the state sets out how it intends to better protect the sea and safeguard its future together with everyone who cares about it.',
        },
      },
    ],
  },
  {
    slug: 'stone-reefs',
    title: { de: 'Steinfischerei & Riffe', en: 'Stone fishing & reefs' },
    teaser: {
      de: 'Kieler Bucht · flaches Steinriff',
      en: 'Kiel Bay · shallow stone reef',
    },
    viewpoints: [
      { de: 'Das Blockfeld', en: 'The boulder field' },
      { de: 'Ein einzelner Findling', en: 'A single glacial erratic' },
      {
        de: 'Kahler Grund, wo Steine entnommen wurden',
        en: 'Bare seabed where stones were taken',
      },
      { de: 'Eine Renaturierungsfläche', en: 'A restoration plot' },
    ],
    hotspots: numbered(1, 6),
  },
];

function buildScene(mock: MockScene, locale: Locale): Scene {
  const hotspots = mock.hotspots.map((h, index): Hotspot => ({
    id: `${mock.slug}-hs-${index + 1}`,
    anchor: h.anchor ?? `hs_${index + 1}`,
    order: index + 1,
    title: h.title[locale],
    body: paragraph((h.body ?? placeholderBody)[locale]),
    images: (h.images ?? []).map((image) => ({
      url: '/hero/seabed-1600.webp',
      width: 1600,
      height: 900,
      alt: image.alt[locale],
      caption: image.caption[locale],
    })),
    image: null,
    video: h.video
      ? { url: '/placeholders/hotspot-video.webm', alt: '' }
      : null,
  }));
  if (mock.slug === 'munitions') {
    // Deliberately points at a node that doesn't exist: it must be hidden, with a console warning.
    hotspots.push({
      id: 'missing',
      anchor: 'hs_does_not_exist',
      order: 99,
      title: 'Missing anchor',
      body: '',
      images: [],
      image: null,
      video: null,
    });
  }
  return {
    id: mock.slug,
    slug: mock.slug,
    active: mock.active ?? true,
    title: mock.title[locale],
    teaser: mock.teaser[locale],
    cardImage: null,
    model: null,
    startViewpointId: `${mock.slug}-vp-1`,
    viewpoints: mock.viewpoints.map((label, index) => ({
      id: `${mock.slug}-vp-${index + 1}`,
      name: label.en,
      anchor: label.anchor ?? `vp_${index + 1}`,
      order: index + 1,
      label: label[locale],
    })),
    hotspots,
    credits: mock.credits?.[locale] ?? '',
  };
}

/** Lets the app run with no backend. Not part of production builds. */
export const mockSource: ContentSource = {
  listScenes: async (locale) =>
    scenes.map((scene) => buildScene(scene, locale)),
  getScene: async (slug, locale) => {
    const scene = scenes.find((candidate) => candidate.slug === slug);
    return scene ? buildScene(scene, locale) : null;
  },
  getSite: async () => null,
  getPage: async () => null,
};
