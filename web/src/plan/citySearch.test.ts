import { describe, expect, it, vi } from 'vitest';
import { nominatimUrl, parseNominatim, searchCities } from './citySearch';

const LISBON = {
  osm_type: 'relation',
  osm_id: 5400890,
  name: 'Lisbon',
  display_name: 'Lisbon, Portugal',
  category: 'boundary',
  address: { city: 'Lisbon', state: 'Lisbon', country: 'Portugal', country_code: 'pt' },
};

describe('city search', () => {
  it('asks Nominatim for cities in English', () => {
    const url = new URL(nominatimUrl(' Lisbon '));
    expect(url.origin + url.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(url.searchParams.get('q')).toBe('Lisbon');
    expect(url.searchParams.get('featuretype')).toBe('city');
    expect(url.searchParams.get('accept-language')).toBe('en');
  });

  it('keeps boundary relations and names them for the pack', () => {
    expect(parseNominatim([LISBON])).toEqual([
      { source: 'r5400890', name: 'Lisbon', detail: 'Portugal', country: 'PT' },
    ]);
  });

  it('drops points, ways, repeats and damaged entries', () => {
    const point = { ...LISBON, osm_type: 'node', osm_id: 1 };
    const way = { ...LISBON, osm_type: 'way', osm_id: 2 };
    const noName = { osm_type: 'relation', osm_id: 3 };
    const badId = { ...LISBON, osm_id: '4' };
    expect(parseNominatim([point, way, noName, badId, null, 7, LISBON, LISBON])).toHaveLength(1);
    expect(parseNominatim({ not: 'a list' })).toEqual([]);
  });

  it('tells namesakes apart by where they are', () => {
    const iowa = {
      ...LISBON,
      osm_id: 129082,
      address: { state: 'Iowa', country: 'United States', country_code: 'us' },
    };
    expect(parseNominatim([iowa])[0]).toMatchObject({
      detail: 'Iowa · United States',
      country: 'US',
    });
  });

  it('explains a failed or offline search', async () => {
    await expect(searchCities('x', { online: false })).rejects.toThrow('offline');
    const down = vi.fn().mockRejectedValue(new TypeError('network'));
    await expect(searchCities('x', { online: true, fetch: down })).rejects.toThrow('failed');
    const busy = vi.fn().mockResolvedValue(new Response('', { status: 429 }));
    await expect(searchCities('x', { online: true, fetch: busy })).rejects.toThrow('failed');
    const ok = vi.fn().mockResolvedValue(new Response(JSON.stringify([LISBON])));
    expect(await searchCities('x', { online: true, fetch: ok })).toHaveLength(1);
  });
});
