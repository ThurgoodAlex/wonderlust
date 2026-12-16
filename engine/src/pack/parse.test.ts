import { describe, expect, it } from 'vitest';
import { PackFormatError, parsePack } from './parse';

/** A minimal valid pack in the on-disk JSON shape (flat `walk` arrays, optional `cuisine`). */
function rawPack(): Record<string, unknown> {
  return {
    id: 'testville@v1',
    city: 'Testville',
    osmTimestamp: '2026-12-14T21:00:00Z',
    attribution: '© OpenStreetMap contributors, available under the ODbL 1.0',
    bbox: [50.0, 14.0, 50.1, 14.1],
    walking: { metersPerMinute: 75, detourFactor: 1.3, neighborsPerPlace: 30 },
    neighborhoods: [{ name: 'Old Town', lat: 50.05, lng: 14.05 }],
    places: [
      {
        osmId: 'node/1',
        name: 'Book Nook',
        lat: 50.05,
        lng: 14.05,
        category: 'bookshop',
        neighborhood: 0,
        chain: false,
        openingHours: 'Mo-Fr 10:00-18:00',
        hours: [
          [0, 600, 1080],
          [4, 600, 1080],
        ],
        signals: {
          wikidata: false,
          wikipedia: false,
          website: true,
          openingHours: true,
          heritage: false,
          touristAttraction: false,
          tagCount: 9,
        },
        walk: [1, 140],
      },
      {
        osmId: 'way/2',
        name: 'Hill Lookout',
        lat: 50.051,
        lng: 14.051,
        category: 'viewpoint',
        neighborhood: 0,
        chain: false,
        openingHours: null,
        hours: null,
        signals: {
          wikidata: true,
          wikipedia: true,
          website: false,
          openingHours: false,
          heritage: false,
          touristAttraction: true,
          tagCount: 5,
        },
        cuisine: ['czech', 'coffee_shop'],
        walk: [0, 140],
      },
    ],
  };
}

function placeAt(pack: Record<string, unknown>, i: number): Record<string, unknown> {
  return (pack['places'] as Record<string, unknown>[])[i] as Record<string, unknown>;
}

describe('parsePack', () => {
  it('parses a valid pack and unpacks walking legs', () => {
    const pack = parsePack(rawPack());
    expect(pack.id).toBe('testville@v1');
    expect(pack.places).toHaveLength(2);
    expect(pack.places[0]?.walk).toEqual([{ to: 1, meters: 140 }]);
    expect(pack.places[0]?.hours).toEqual([
      [0, 600, 1080],
      [4, 600, 1080],
    ]);
  });

  it('defaults a missing cuisine to an empty list', () => {
    const pack = parsePack(rawPack());
    expect(pack.places[0]?.cuisine).toEqual([]);
    expect(pack.places[1]?.cuisine).toEqual(['czech', 'coffee_shop']);
  });

  it('reads the must-see flag, defaulting to false', () => {
    const raw = rawPack();
    placeAt(raw, 1)['mustSee'] = true;
    const pack = parsePack(raw);
    expect(pack.places[0]?.mustSee).toBe(false);
    expect(pack.places[1]?.mustSee).toBe(true);
  });

  it('reads the entry fee flag, defaulting to unknown', () => {
    const raw = rawPack();
    placeAt(raw, 1)['fee'] = false;
    const pack = parsePack(raw);
    expect(pack.places[0]?.fee).toBeNull();
    expect(pack.places[1]?.fee).toBe(false);
    placeAt(raw, 1)['fee'] = null;
    expect(parsePack(raw).places[1]?.fee).toBeNull();
    placeAt(raw, 1)['fee'] = 'no';
    expect(() => parsePack(raw)).toThrow(/places\[1\]\.fee/);
  });

  it('reads kind and description, defaulting to none', () => {
    const raw = rawPack();
    placeAt(raw, 1)['kind'] = 'Beer garden';
    placeAt(raw, 1)['about'] = { text: 'A garden.', source: 'wikipedia', title: 'A Garden' };
    const pack = parsePack(raw);
    expect(pack.places[0]?.kind).toBeNull();
    expect(pack.places[0]?.about).toBeNull();
    expect(pack.places[1]?.kind).toBe('Beer garden');
    expect(pack.places[1]?.about).toEqual({
      text: 'A garden.',
      source: 'wikipedia',
      title: 'A Garden',
    });
    placeAt(raw, 1)['about'] = { text: 'Big church', source: 'osm' };
    expect(parsePack(raw).places[1]?.about).toEqual({
      text: 'Big church',
      source: 'osm',
      title: null,
    });
    placeAt(raw, 1)['about'] = { text: 'x', source: 'blog' };
    expect(() => parsePack(raw)).toThrow(/places\[1\]\.about\.source/);
  });

  it('reads a Wikimedia Commons photo with its credit, defaulting to none', () => {
    const raw = rawPack();
    const photo = {
      url: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Bridge.jpg/640px-Bridge.jpg',
      file: 'Bridge.jpg',
      credit: 'A. Photographer',
      license: 'CC BY-SA 4.0',
    };
    placeAt(raw, 1)['photo'] = photo;
    const pack = parsePack(raw);
    expect(pack.places[0]?.photo).toBeNull();
    expect(pack.places[1]?.photo).toEqual(photo);
    placeAt(raw, 1)['photo'] = { ...photo, url: 'https://example.com/Bridge.jpg' };
    expect(() => parsePack(raw)).toThrow(/places\[1\]\.photo\.url/);
    placeAt(raw, 1)['photo'] = { ...photo, credit: '' };
    expect(() => parsePack(raw)).toThrow(/places\[1\]\.photo\.credit/);
  });

  it('keeps null hours as unknown and [] as always closed', () => {
    const raw = rawPack();
    placeAt(raw, 0)['hours'] = [];
    const pack = parsePack(raw);
    expect(pack.places[0]?.hours).toEqual([]);
    expect(pack.places[1]?.hours).toBeNull();
  });

  it('reads stations and country, defaulting to none', () => {
    const raw = rawPack();
    expect(parsePack(raw).stations).toEqual([]);
    expect(parsePack(raw).country).toBeNull();
    raw['country'] = 'CZ';
    raw['stations'] = [{ osmId: 'node/9000000100', name: 'Central', lat: 50.08, lng: 14.43 }];
    const pack = parsePack(raw);
    expect(pack.country).toBe('CZ');
    expect(pack.stations).toEqual([
      { osmId: 'node/9000000100', name: 'Central', lat: 50.08, lng: 14.43 },
    ]);
    raw['stations'] = [{ osmId: '', name: 'Central', lat: 50.08, lng: 14.43 }];
    expect(() => parsePack(raw)).toThrow(/stations\[0\]\.osmId/);
  });

  it('rejects input that is not an object', () => {
    expect(() => parsePack('nope')).toThrow(PackFormatError);
    expect(() => parsePack(null)).toThrow(PackFormatError);
  });

  it('rejects an unknown category, naming the path', () => {
    const raw = rawPack();
    placeAt(raw, 1)['category'] = 'spaceport';
    expect(() => parsePack(raw)).toThrow(/places\[1\]\.category/);
  });

  it('rejects a place without an OSM id', () => {
    const raw = rawPack();
    placeAt(raw, 0)['osmId'] = '';
    expect(() => parsePack(raw)).toThrow(/places\[0\]\.osmId/);
  });

  it('rejects a walk array of odd length', () => {
    const raw = rawPack();
    placeAt(raw, 0)['walk'] = [1, 140, 1];
    expect(() => parsePack(raw)).toThrow(/places\[0\]\.walk/);
  });

  it('rejects a walk leg pointing outside the place list', () => {
    const raw = rawPack();
    placeAt(raw, 0)['walk'] = [7, 140];
    expect(() => parsePack(raw)).toThrow(/places\[0\]\.walk/);
  });

  it('rejects a neighborhood index outside the list', () => {
    const raw = rawPack();
    placeAt(raw, 0)['neighborhood'] = 3;
    expect(() => parsePack(raw)).toThrow(/places\[0\]\.neighborhood/);
  });

  it('rejects malformed opening intervals', () => {
    const raw = rawPack();
    placeAt(raw, 0)['hours'] = [[7, 600, 1080]];
    expect(() => parsePack(raw)).toThrow(/places\[0\]\.hours/);
    placeAt(raw, 0)['hours'] = [[1, 1080, 600]];
    expect(() => parsePack(raw)).toThrow(/places\[0\]\.hours/);
  });

  it('rejects a non-positive walking speed', () => {
    const raw = rawPack();
    raw['walking'] = { metersPerMinute: 0, detourFactor: 1.3, neighborsPerPlace: 30 };
    expect(() => parsePack(raw)).toThrow(/walking\.metersPerMinute/);
  });
});
