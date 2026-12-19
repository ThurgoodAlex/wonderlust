import type { Budget, Interest, Pace, Weekday } from '@wonderlust/engine';

/** A pin or exclusion names its place by OSM id, so cases survive pack rebuilds that reorder. */
export interface CasePin {
  readonly osmId: string;
  readonly dayIndex: number;
}

export interface EvalCase {
  /** Stable, kebab-case; results are keyed by it. */
  readonly id: string;
  /** What the case is checking, in a few words. */
  readonly about: string;
  /** Pack file name without `.json` under web/public/packs/. */
  readonly pack: string;
  readonly days: number;
  readonly firstWeekday: Weekday;
  readonly pace: Pace;
  readonly interests: Readonly<Partial<Record<Interest, number>>>;
  readonly noChains?: boolean;
  readonly offBeatenPath?: boolean;
  readonly budget?: Budget;
  readonly pins?: readonly CasePin[];
  /** Must-sees the traveler picked, by OSM id; the planner chooses their days. */
  readonly mustSees?: readonly string[];
  readonly exclude?: readonly string[];
  /** One city of a multi-city trip (ADR-017): the ride that brings the traveler in. */
  readonly arrives?: Ride;
  /** The ride out, at the end of the city's last day. */
  readonly departs?: Ride;
  /**
   * Where the traveler stays: a point the traveler placed, not a pack place (packs have no
   * lodgings). Days leave from it and come back to it.
   */
  readonly lodging?: { readonly lat: number; readonly lng: number };
}

/** A ride with typed times, minutes from midnight, at one of this pack's stations. */
export interface Ride {
  readonly depart: number;
  readonly arrive: number;
  /** OSM id of a station in this pack; null: its main station. */
  readonly station: string | null;
}

const at = (hours: number, minutes = 0) => hours * 60 + minutes;

export const MON = 0;
export const TUE = 1;
export const WED = 2;
export const THU = 3;
export const FRI = 4;
export const SAT = 5;
export const SUN = 6;

/** Real Prague places used as pins (OSM ids from prague.v1). */
const PRAGUE_CASTLE = 'way/1568419131';
const CHARLES_BRIDGE = 'way/4053134';
const OLD_TOWN_HALL = 'way/255771323';
const NATIONAL_MUSEUM = 'relation/85291';
const STRAHOV_GALLERY = 'node/3920219971';
const RIEGER_GARDENS = 'relation/7455148';
/** Tagged `opening_hours=closed`, so a pin on it must come back as a warning. */
const CLOSED_CHURCH = 'way/51506334';

/**
 * The fixed test set (PRD §6): the full set on Prague, plus `cityCases` on every other pack.
 * Ids are stable: change a case's inputs only together with a new id.
 */
const PRAGUE_CASES: readonly EvalCase[] = [
  {
    id: 'first-timer-weekend',
    about: 'No interests set, a Sat–Sun weekend',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: SAT,
    pace: 'normal',
    interests: {},
  },
  {
    id: 'history-3d',
    about: 'History and museums, starting Monday',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: MON,
    pace: 'normal',
    interests: { history: 3, museums: 2 },
  },
  {
    id: 'museums-monday',
    about: 'Museum day on a Monday (many museums close)',
    pack: 'prague.v1',
    days: 1,
    firstWeekday: MON,
    pace: 'normal',
    interests: { museums: 3, art: 2 },
  },
  {
    id: 'museums-tuesday',
    about: 'Same as museums-monday on a Tuesday, for comparison',
    pack: 'prague.v1',
    days: 1,
    firstWeekday: TUE,
    pace: 'normal',
    interests: { museums: 3, art: 2 },
  },
  {
    id: 'art-relaxed',
    about: 'Galleries at a relaxed pace',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: WED,
    pace: 'relaxed',
    interests: { art: 3, cafes: 1 },
  },
  {
    id: 'views-and-parks',
    about: 'Viewpoints and parks',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: THU,
    pace: 'normal',
    interests: { viewpoints: 3, parks: 2 },
  },
  {
    id: 'bookish-offbeat',
    about: 'Bookshops and vintage, off the beaten path, no chains',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: FRI,
    pace: 'normal',
    interests: { bookshops: 3, vintage: 3, cafes: 1 },
    noChains: true,
    offBeatenPath: true,
  },
  {
    id: 'cafe-hopper',
    about: 'Cafés, relaxed, off the beaten path, starting Sunday',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: SUN,
    pace: 'relaxed',
    interests: { cafes: 3, parks: 1 },
    offBeatenPath: true,
  },
  {
    id: 'foodie',
    about: 'Food and markets, no chains',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: SAT,
    pace: 'normal',
    interests: { food: 3, markets: 2 },
    noChains: true,
  },
  {
    id: 'nightlife-friday',
    about: 'Nightlife on a packed Friday',
    pack: 'prague.v1',
    days: 1,
    firstWeekday: FRI,
    pace: 'packed',
    interests: { nightlife: 3 },
  },
  {
    id: 'offbeat-explorer',
    about: 'Off the beaten path with mixed interests',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: TUE,
    pace: 'normal',
    interests: { history: 2, parks: 2, cafes: 1 },
    offBeatenPath: true,
  },
  {
    id: 'packed-5d',
    about: 'Five packed days, broad interests',
    pack: 'prague.v1',
    days: 5,
    firstWeekday: MON,
    pace: 'packed',
    interests: { museums: 2, history: 2, viewpoints: 2, parks: 1, food: 1 },
  },
  {
    id: 'relaxed-5d',
    about: 'Five relaxed days, broad interests',
    pack: 'prague.v1',
    days: 5,
    firstWeekday: WED,
    pace: 'relaxed',
    interests: { art: 2, cafes: 2, parks: 2, viewpoints: 1 },
  },
  {
    id: 'week-long',
    about: 'Seven days: does quality hold up late in a long trip?',
    pack: 'prague.v1',
    days: 7,
    firstWeekday: MON,
    pace: 'normal',
    interests: { history: 2, museums: 2, parks: 1, cafes: 1, food: 1 },
  },
  {
    id: 'sunday-only',
    about: 'A single Sunday',
    pack: 'prague.v1',
    days: 1,
    firstWeekday: SUN,
    pace: 'normal',
    interests: { museums: 2, markets: 2 },
  },
  {
    id: 'sparse-markets',
    about: 'Markets only: a sparse category (16 in Prague)',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: THU,
    pace: 'normal',
    interests: { markets: 3 },
  },
  {
    id: 'sparse-vinyl',
    about: 'Vintage and records only, off the beaten path: sparse categories',
    pack: 'prague.v1',
    days: 1,
    firstWeekday: SAT,
    pace: 'relaxed',
    interests: { vintage: 3 },
    offBeatenPath: true,
  },
  {
    id: 'defaults-3d',
    about: 'Default preferences, three days',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: THU,
    pace: 'normal',
    interests: {},
  },
  {
    id: 'classic-pins',
    about: 'Landmarks pinned across three days',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: FRI,
    pace: 'normal',
    interests: { history: 2 },
    pins: [
      { osmId: PRAGUE_CASTLE, dayIndex: 0 },
      { osmId: CHARLES_BRIDGE, dayIndex: 0 },
      { osmId: OLD_TOWN_HALL, dayIndex: 1 },
      { osmId: NATIONAL_MUSEUM, dayIndex: 2 },
    ],
  },
  {
    id: 'must-see-picks',
    about: 'Five picked must-sees spread over three days',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: MON,
    pace: 'normal',
    interests: {},
    mustSees: [PRAGUE_CASTLE, CHARLES_BRIDGE, OLD_TOWN_HALL, NATIONAL_MUSEUM, STRAHOV_GALLERY],
  },
  {
    id: 'many-pins-one-day',
    about: 'Six far-apart pins on one packed day',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: SAT,
    pace: 'packed',
    interests: { history: 1, viewpoints: 1 },
    pins: [
      { osmId: PRAGUE_CASTLE, dayIndex: 0 },
      { osmId: STRAHOV_GALLERY, dayIndex: 0 },
      { osmId: CHARLES_BRIDGE, dayIndex: 0 },
      { osmId: OLD_TOWN_HALL, dayIndex: 0 },
      { osmId: NATIONAL_MUSEUM, dayIndex: 0 },
      { osmId: RIEGER_GARDENS, dayIndex: 0 },
    ],
  },
  {
    // Was Vyšehrad casemates, until its `PH,Mo-Su 10:00-18:00` hours parsed as open daily.
    id: 'pin-closed-church',
    about: 'Pin on a place whose hours say always closed',
    pack: 'prague.v1',
    days: 1,
    firstWeekday: WED,
    pace: 'normal',
    interests: { museums: 2 },
    pins: [{ osmId: CLOSED_CHURCH, dayIndex: 0 }],
  },
  {
    id: 'exclude-landmarks',
    about: 'History lover who removed the castle and Charles Bridge',
    pack: 'prague.v1',
    days: 2,
    firstWeekday: TUE,
    pace: 'normal',
    interests: { history: 3 },
    exclude: [PRAGUE_CASTLE, CHARLES_BRIDGE, OLD_TOWN_HALL],
  },
  {
    id: 'independent-food',
    about: 'Food and cafés, relaxed, no chains',
    pack: 'prague.v1',
    days: 1,
    firstWeekday: WED,
    pace: 'relaxed',
    interests: { food: 3, cafes: 3 },
    noChains: true,
  },
  {
    id: 'every-interest',
    about: 'Every interest at weight 1',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: THU,
    pace: 'normal',
    interests: {
      museums: 1,
      art: 1,
      history: 1,
      viewpoints: 1,
      parks: 1,
      bookshops: 1,
      vintage: 1,
      markets: 1,
      cafes: 1,
      food: 1,
      nightlife: 1,
    },
  },
  {
    id: 'budget-free-3d',
    about: 'defaults-3d on a free-leaning budget: fewer paid sights',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: THU,
    pace: 'normal',
    interests: {},
    budget: 'free',
  },
  {
    id: 'budget-free-museums',
    about: 'history-3d on a free-leaning budget: interests still win',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: MON,
    pace: 'normal',
    interests: { history: 3, museums: 2 },
    budget: 'free',
  },
  {
    id: 'budget-splurge-3d',
    about: 'defaults-3d on a splurge budget: a nudge towards paid sights',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: THU,
    pace: 'normal',
    interests: {},
    budget: 'splurge',
  },
];

/**
 * The same few trips on each newer city: a first-timer weekend, a Monday (closures) of history
 * and museums, food off the beaten path, and two of the city's landmarks pinned.
 */
function cityCases(city: string, pack: string, landmarks: readonly [string, string]): EvalCase[] {
  return [
    {
      id: `${city}-first-timer-weekend`,
      about: 'No interests set, a Sat–Sun weekend',
      pack,
      days: 2,
      firstWeekday: SAT,
      pace: 'normal',
      interests: {},
    },
    {
      id: `${city}-history-monday`,
      about: 'History and museums, starting Monday (many museums close)',
      pack,
      days: 2,
      firstWeekday: MON,
      pace: 'normal',
      interests: { history: 3, museums: 2 },
    },
    {
      id: `${city}-food-offbeat`,
      about: 'Food, cafés and markets, off the beaten path, no chains',
      pack,
      days: 2,
      firstWeekday: THU,
      pace: 'relaxed',
      interests: { food: 3, cafes: 2, markets: 1 },
      noChains: true,
      offBeatenPath: true,
    },
    {
      id: `${city}-pins`,
      about: 'Two landmarks pinned on a three-day trip',
      pack,
      days: 3,
      firstWeekday: WED,
      pace: 'normal',
      interests: { viewpoints: 2, parks: 1 },
      pins: [
        { osmId: landmarks[0], dayIndex: 0 },
        { osmId: landmarks[1], dayIndex: 2 },
      ],
    },
  ];
}

/**
 * Cities of the Prague → Vienna → Salzburg → Munich trip with real train times typed in
 * (ADR-017). Each checks the travel day's halves: a ride of 3 to 6 hours leaves no morning; a
 * short one leaves both; a late one leaves no arrival evening. Stops must end in time to walk to
 * the departure station and start after the walk from the arrival station.
 */
const ROUTE_CASES: readonly EvalCase[] = [
  {
    id: 'route-prague-early-train-out',
    about: 'Prague, 3 days; 8:12 train to Vienna on day 3 (4 h: no morning stops)',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: MON,
    pace: 'normal',
    interests: { history: 2, museums: 1 },
    departs: { depart: at(8, 12), arrive: at(12, 10), station: null },
  },
  {
    id: 'route-vienna-early-train-in',
    about: 'Vienna, 3 days; in from Prague at 12:10, out to Salzburg at 12:55 (both halves)',
    pack: 'vienna.v1',
    days: 3,
    firstWeekday: WED,
    pace: 'normal',
    interests: { art: 2, cafes: 2 },
    arrives: { depart: at(8, 12), arrive: at(12, 10), station: null },
    departs: { depart: at(12, 55), arrive: at(15, 17), station: null },
  },
  {
    id: 'route-vienna-late-train-in',
    about: 'Vienna, 2 days; in from Prague at 20:20 (late: no arrival stops)',
    pack: 'vienna.v1',
    days: 2,
    firstWeekday: WED,
    pace: 'normal',
    interests: { art: 2, cafes: 2 },
    arrives: { depart: at(16, 22), arrive: at(20, 20), station: null },
  },
  {
    id: 'route-salzburg-short-trains',
    about: 'Salzburg, 3 days; in from Vienna at 15:17, out to Munich at 14:02 (both halves)',
    pack: 'salzburg.v1',
    days: 3,
    firstWeekday: SAT,
    pace: 'relaxed',
    interests: { history: 2, viewpoints: 2 },
    arrives: { depart: at(12, 55), arrive: at(15, 17), station: null },
    departs: { depart: at(14, 2), arrive: at(15, 30), station: null },
  },
  {
    id: 'route-munich-afternoon-in',
    about: 'Munich, 3 days; in from Salzburg at 15:30, at München Ost',
    pack: 'munich.v1',
    days: 3,
    firstWeekday: TUE,
    pace: 'packed',
    interests: { food: 2, parks: 1 },
    arrives: { depart: at(14, 2), arrive: at(15, 30), station: 'node/2465304880' },
  },
];

/**
 * Days built around where the traveler stays. The points are ordinary residential streets, the
 * kind of spot an apartment or small hotel is on; the plan must leave from and return there.
 */
const LODGING_CASES: readonly EvalCase[] = [
  {
    id: 'lodging-prague-vinohrady',
    about: 'Prague, 3 days, staying in Vinohrady (2 km east of the old town)',
    pack: 'prague.v1',
    days: 3,
    firstWeekday: THU,
    pace: 'normal',
    interests: { history: 2, food: 2, cafes: 1 },
    // Around Náměstí Míru.
    lodging: { lat: 50.0752, lng: 14.4386 },
  },
  {
    id: 'lodging-salzburg-nonntal-relaxed',
    about: 'Salzburg, 2 days relaxed, staying in Nonntal below the fortress',
    pack: 'salzburg.v1',
    days: 2,
    firstWeekday: SAT,
    pace: 'relaxed',
    interests: { viewpoints: 2, parks: 2, history: 1 },
    lodging: { lat: 47.7938, lng: 13.0508 },
  },
  {
    id: 'lodging-vienna-arrival-westbahnhof',
    about: 'Vienna, 3 days; in at 12:10, staying near Westbahnhof (bags dropped first)',
    pack: 'vienna.v1',
    days: 3,
    firstWeekday: WED,
    pace: 'normal',
    interests: { art: 2, cafes: 2 },
    arrives: { depart: at(8, 12), arrive: at(12, 10), station: null },
    lodging: { lat: 48.1965, lng: 16.3395 },
  },
  {
    id: 'lodging-munich-departure-schwabing',
    about: 'Munich, 2 days; staying in Schwabing, 11:00 train out on day 2',
    pack: 'munich.v1',
    days: 2,
    firstWeekday: FRI,
    pace: 'normal',
    interests: { food: 2, museums: 1 },
    departs: { depart: at(11, 0), arrive: at(12, 30), station: null },
    lodging: { lat: 48.1606, lng: 11.5856 },
  },
];

/** Statue of Liberty: reached by ferry, so its leg is a boat ride, not a long walk. */
const NEW_YORK_FERRY_CASE: EvalCase = {
  id: 'new-york-ferry-sight',
  about: 'New York, 2 days, the Statue of Liberty pinned (a ferry from the mainland)',
  pack: 'new-york.v1',
  days: 2,
  firstWeekday: SAT,
  pace: 'normal',
  interests: { history: 2 },
  pins: [{ osmId: 'way/32965412', dayIndex: 0 }],
};

export const CASES: readonly EvalCase[] = [
  ...PRAGUE_CASES,
  ...ROUTE_CASES,
  ...LODGING_CASES,
  // Schönbrunn Palace, Stephansdom
  ...cityCases('vienna', 'vienna.v1', ['way/8756754', 'way/212496461']),
  // Festung Hohensalzburg, Schloss Hellbrunn
  ...cityCases('salzburg', 'salzburg.v1', ['way/58379993', 'way/255591474']),
  // Schloss Nymphenburg, Frauenkirche
  ...cityCases('munich', 'munich.v1', ['node/3189375851', 'way/225698612']),
  // Metropolitan Museum of Art, Brooklyn Bridge
  ...cityCases('new-york', 'new-york.v1', ['relation/3698894', 'way/375157262']),
  NEW_YORK_FERRY_CASE,
];
