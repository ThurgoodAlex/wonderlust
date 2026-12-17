import { describe, expect, it, vi } from 'vitest';
import { parsePhoton, photonUrl, searchAddress } from './geocode';

const PRAGUE: [number, number] = [14.4213, 50.0875];

/** A response in Photon's GeoJSON shape (https://github.com/komoot/photon#search-api). */
function photon(...properties: Record<string, unknown>[]) {
  return {
    type: 'FeatureCollection',
    features: properties.map(({ lat, lng, ...props }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lng ?? 14.43, lat ?? 50.08] },
      properties: props,
    })),
  };
}

describe('photonUrl', () => {
  it('asks near the city, inside a box about 40 km across', () => {
    const url = new URL(photonUrl('  Vinohradská 50 ', PRAGUE));
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api/');
    expect(url.searchParams.get('q')).toBe('Vinohradská 50');
    expect(url.searchParams.get('lat')).toBe('50.0875');
    expect(url.searchParams.get('lon')).toBe('14.4213');
    expect(url.searchParams.get('limit')).toBe('6');
    const [west = 0, south = 0, east = 0, north = 0] = (url.searchParams.get('bbox') ?? '')
      .split(',')
      .map(Number);
    expect(north - south).toBeCloseTo(0.72);
    // Wider in longitude at Prague's latitude, so it is about as wide as it is tall on the ground.
    expect(east - west).toBeGreaterThan(1.1);
    expect(west).toBeLessThan(PRAGUE[0]);
    expect(east).toBeGreaterThan(PRAGUE[0]);
  });
});

describe('parsePhoton', () => {
  it('shows a plain address as street and number, then district and town', () => {
    const hits = parsePhoton(
      photon({
        street: 'Vinohradská',
        housenumber: '1511/50',
        postcode: '120 00',
        city: 'Prague',
        district: 'Vinohrady',
        lat: 50.0771,
        lng: 14.4421,
      }),
      PRAGUE,
    );
    expect(hits).toEqual([
      {
        name: null,
        title: 'Vinohradská 1511/50',
        detail: 'Vinohrady · 120 00 Prague',
        lat: 50.0771,
        lng: 14.4421,
      },
    ]);
  });

  it('leads with a building’s name and keeps its street in the detail', () => {
    const [hit] = parsePhoton(
      photon({ name: 'Hotel Example', street: 'Rybná', housenumber: '20', city: 'Prague' }),
      PRAGUE,
    );
    expect(hit).toMatchObject({
      name: 'Hotel Example',
      title: 'Hotel Example',
      detail: 'Rybná 20 · Prague',
    });
  });

  it('drops hits far from the city, without a title, malformed or repeated', () => {
    const hits = parsePhoton(
      {
        features: [
          ...photon(
            { street: 'Hauptstraße', housenumber: '1', city: 'Vienna', lat: 48.2, lng: 16.37 },
            { city: 'Prague' },
            { street: 'Dlouhá', housenumber: '1', city: 'Prague' },
            { street: 'Dlouhá', housenumber: '1', city: 'Prague' },
          ).features,
          { geometry: { coordinates: ['x', 50] }, properties: { name: 'Bad' } },
          null,
          { properties: { name: 'No geometry' } },
        ],
      },
      PRAGUE,
    );
    expect(hits.map((h) => h.title)).toEqual(['Dlouhá 1']);
  });

  it('gives nothing for a response that isn’t GeoJSON', () => {
    expect(parsePhoton(null, PRAGUE)).toEqual([]);
    expect(parsePhoton({ message: 'rate limited' }, PRAGUE)).toEqual([]);
  });
});

describe('searchAddress', () => {
  it('does not call out when offline', async () => {
    const fetch = vi.fn();
    await expect(searchAddress('Dlouhá 1', PRAGUE, { fetch, online: false })).rejects.toThrow(
      'offline',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns the parsed hits', async () => {
    const fetch = vi.fn(async () =>
      Response.json(photon({ street: 'Dlouhá', housenumber: '1', city: 'Prague' })),
    );
    const hits = await searchAddress('Dlouhá 1', PRAGUE, { fetch, online: true });
    expect(hits.map((h) => h.title)).toEqual(['Dlouhá 1']);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('fails plainly when Photon can’t be reached or says no', async () => {
    const down = vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(searchAddress('x', PRAGUE, { fetch: down, online: true })).rejects.toThrow(
      'failed',
    );
    const busy = vi.fn(async () => new Response('slow down', { status: 429 }));
    await expect(searchAddress('x', PRAGUE, { fetch: busy, online: true })).rejects.toThrow(
      'failed',
    );
  });
});
