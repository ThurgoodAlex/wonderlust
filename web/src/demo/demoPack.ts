import type { Category, CityPack, OpeningInterval, Place, Weekday } from '@wonderlust/engine';

/**
 * A fictional city for developing and demoing the plan view before a real pack is built. None
 * of these places exist: it sits in the open sea at 0°N 0°E so it can never be mistaken for a
 * real city, and the UI labels it as demo data everywhere it appears.
 */
export const DEMO_PACK_ID = 'demo@v1';

const CENTRE = { lat: 0.02, lng: 0.02 };
const METERS_PER_DEG = 111_195;
const PLACE_COUNT = 220;

const NEIGHBORHOODS = [
  { name: 'Old Quarter', x: 0, y: 0 },
  { name: 'Riverside', x: 1800, y: -900 },
  { name: 'Hilltop', x: -1600, y: 1300 },
  { name: 'Canal District', x: 1500, y: 1500 },
  { name: 'Market Side', x: -1400, y: -1400 },
] as const;

const KINDS: readonly { category: Category; noun: string; share: number }[] = [
  { category: 'museum', noun: 'Museum', share: 8 },
  { category: 'gallery', noun: 'Gallery', share: 7 },
  { category: 'viewpoint', noun: 'Lookout', share: 5 },
  { category: 'park', noun: 'Gardens', share: 7 },
  { category: 'castle', noun: 'Castle', share: 2 },
  { category: 'historic', noun: 'Old Mill', share: 4 },
  { category: 'church', noun: 'Chapel', share: 4 },
  { category: 'monument', noun: 'Monument', share: 3 },
  { category: 'market', noun: 'Market', share: 4 },
  { category: 'cafe', noun: 'Café', share: 12 },
  { category: 'restaurant', noun: 'Kitchen', share: 14 },
  { category: 'bar', noun: 'Tavern', share: 7 },
  { category: 'bookshop', noun: 'Books', share: 6 },
  { category: 'vintage', noun: 'Vintage', share: 3 },
  { category: 'records', noun: 'Records', share: 2 },
  { category: 'theatre', noun: 'Playhouse', share: 2 },
];

const PREFIXES = [
  'Copper',
  'Willow',
  'Lantern',
  'Harbor',
  'Juniper',
  'Saffron',
  'Marble',
  'Thistle',
  'Amber',
  'Cobalt',
  'Linden',
  'Quill',
  'Heron',
  'Bramble',
  'Ember',
  'Orchard',
];

const WEEK: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

/** Deterministic PRNG (mulberry32), so the demo city is the same on every load. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hoursFor(category: Category, roll: number): OpeningInterval[] | null {
  if (category === 'park' || category === 'viewpoint' || category === 'monument') return null;
  if (roll < 0.12) return null;
  const every = (opens: number, closes: number, days = WEEK) =>
    days.map((d) => [d, opens, closes] as const);
  switch (category) {
    case 'bar':
      return every(17 * 60, 26 * 60);
    case 'theatre':
      return every(18 * 60, 23 * 60);
    case 'restaurant':
      return every(11 * 60 + 30, 23 * 60);
    case 'cafe':
      return every(8 * 60, 19 * 60);
    case 'market':
      return every(8 * 60, 16 * 60, [1, 2, 3, 4, 5, 6]);
    case 'museum':
    case 'gallery':
      // Like many real museums, some close on Mondays.
      return roll < 0.5 ? every(10 * 60, 18 * 60, [1, 2, 3, 4, 5, 6]) : every(9 * 60, 18 * 60);
    default:
      return every(10 * 60, 18 * 60);
  }
}

function pickKind(roll: number): (typeof KINDS)[number] {
  const total = KINDS.reduce((s, k) => s + k.share, 0);
  let left = roll * total;
  for (const kind of KINDS) {
    left -= kind.share;
    if (left < 0) return kind;
  }
  return KINDS[KINDS.length - 1] ?? { category: 'park', noun: 'Gardens', share: 1 };
}

export function buildDemoPack(): CityPack {
  const random = seededRandom(2027);
  const used = new Set<string>();
  const places: Place[] = [];
  for (let i = 0; i < PLACE_COUNT; i++) {
    const neighborhood = Math.floor(random() * NEIGHBORHOODS.length);
    const centre = NEIGHBORHOODS[neighborhood] ?? NEIGHBORHOODS[0];
    const kind = pickKind(random());
    let name = `${PREFIXES[Math.floor(random() * PREFIXES.length)] ?? 'Copper'} ${kind.noun}`;
    if (used.has(name)) name = `${name} ${i}`;
    used.add(name);
    const x = centre.x + (random() * 2 - 1) * 700;
    const y = centre.y + (random() * 2 - 1) * 700;
    const hours = hoursFor(kind.category, random());
    const famous = random() < 0.08;
    places.push({
      osmId: `demo/${i}`,
      name,
      lat: CENTRE.lat + y / METERS_PER_DEG,
      lng: CENTRE.lng + x / METERS_PER_DEG,
      category: kind.category,
      neighborhood,
      chain: (kind.category === 'cafe' || kind.category === 'restaurant') && random() < 0.15,
      mustSee: false,
      fee: null,
      openingHours: hours === null ? null : 'demo',
      hours,
      signals: {
        wikidata: famous,
        wikipedia: famous,
        website: random() < 0.5,
        openingHours: hours !== null,
        heritage: kind.category === 'church' || kind.category === 'castle' || random() < 0.05,
        touristAttraction: famous,
        tagCount: 4 + Math.floor(random() * 10),
      },
      cuisine: [],
      // Made-up places get no made-up descriptions.
      kind: null,
      about: null,
      photo: null,
      walk: [],
    });
  }
  return {
    id: DEMO_PACK_ID,
    city: 'Demo city (fictional)',
    osmTimestamp: '',
    attribution: 'Fictional demo data, not real places',
    bbox: null,
    walking: { metersPerMinute: 75, detourFactor: 1.3, neighborsPerPlace: 0 },
    neighborhoods: NEIGHBORHOODS.map((n) => ({
      name: n.name,
      lat: CENTRE.lat + n.y / METERS_PER_DEG,
      lng: CENTRE.lng + n.x / METERS_PER_DEG,
    })),
    places,
    // The demo city is fictional, so it has no stations: travel days start at its centre.
    stations: [],
    country: null,
  };
}
