import type { AboutSource, Category, Place } from '../pack/types';

/** What a stop card says a place is: never more than the pack's real data. */
export interface PlaceDescription {
  /** e.g. "Beer garden", else the category's label. */
  readonly kind: string;
  /** The description, else a line built from tags; null when there is nothing to say. */
  readonly text: string | null;
  readonly source: AboutSource | 'tags';
  /** English Wikipedia article the text comes from, for the link and attribution. */
  readonly wikipediaTitle: string | null;
}

export const CATEGORY_LABELS: Readonly<Record<Category, string>> = {
  museum: 'Museum',
  gallery: 'Gallery',
  zoo: 'Zoo',
  viewpoint: 'Viewpoint',
  castle: 'Castle',
  historic: 'Historic site',
  monument: 'Monument',
  theatre: 'Theatre',
  park: 'Park',
  market: 'Market',
  cafe: 'Café',
  restaurant: 'Restaurant',
  bar: 'Bar',
  nightclub: 'Club',
  bookshop: 'Bookshop',
  vintage: 'Vintage shop',
  records: 'Record shop',
  attraction: 'Sight',
  memorial: 'Memorial',
  church: 'Church',
};

/** Food and drink: an entry fee or heritage listing says nothing useful about these. */
const EATING: ReadonlySet<Category> = new Set(['cafe', 'restaurant', 'bar', 'nightclub']);

export function describePlace(place: Place): PlaceDescription {
  const kind = place.kind ?? CATEGORY_LABELS[place.category];
  if (place.about) {
    return {
      kind,
      text: place.about.text,
      source: place.about.source,
      wikipediaTitle: place.about.source === 'wikipedia' ? place.about.title : null,
    };
  }
  return { kind, text: tagLine(place), source: 'tags', wikipediaTitle: null };
}

/** e.g. "Serves Czech and Pizza", "Free entry · Listed heritage site". */
function tagLine(place: Place): string | null {
  const parts: string[] = [];
  if (place.cuisine.length > 0) parts.push(`Serves ${listOf(place.cuisine.map(cuisineLabel))}`);
  if (!EATING.has(place.category)) {
    if (place.fee === false) parts.push('Free entry');
    if (place.fee === true) parts.push('Paid entry');
    if (place.signals.heritage) parts.push('Listed heritage site');
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function cuisineLabel(cuisine: string): string {
  const words = cuisine.replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function listOf(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
}

export function wikipediaUrl(title: string): string {
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}
