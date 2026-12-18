import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveCityFiles } from './cityInfo';
import { cityFiles } from './files';
import { loadPack, PackMissingError } from './packs';

afterEach(() => vi.unstubAllGlobals());

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('cities built on demand', () => {
  it('have no fixed files: the pack is found through city.json', () => {
    expect(cityFiles('r5400890', '/')).toBeNull();
    expect(cityFiles('prague', '/')?.pack).toBe('/packs/prague.v1.json');
  });

  it('get an offline map only once their city.json names one', async () => {
    const info = { pack: 'cities/r1/a.v1.json' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ ...info, stage: 'quick' })));
    await expect(resolveCityFiles('r5400890', '/app/')).resolves.toEqual({
      pack: '/app/cities/r1/a.v1.json',
      tiles: null,
      walk: null,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json({
          ...info,
          stage: 'full',
          tiles: 'cities/r1/b.v1.pmtiles',
          walk: 'cities/r1/b.v1.walk.json',
        }),
      ),
    );
    await expect(resolveCityFiles('r5400890', '/app/')).resolves.toEqual({
      pack: '/app/cities/r1/a.v1.json',
      tiles: '/app/cities/r1/b.v1.pmtiles',
      walk: '/app/cities/r1/b.v1.walk.json',
    });
  });

  it('have no files while the city is not built', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })));
    await expect(resolveCityFiles('r5400890', '/')).resolves.toBeNull();
  });

  it('say the pack is missing when nobody has built the city', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })));
    await expect(loadPack('r5400890', '/')).rejects.toBeInstanceOf(PackMissingError);
  });

  it('read city.json, then fetch the pack it names', async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url);
        // A pack the app can't read: proves the second request went to the named file.
        return url.endsWith('city.json')
          ? json({ pack: 'cities/r5400890/20261217.v1.json' })
          : json({ nope: true });
      }),
    );
    await expect(loadPack('r5400890', '/app/')).rejects.toThrow();
    expect(calls).toEqual([
      '/app/cities/r5400890/city.json',
      '/app/cities/r5400890/20261217.v1.json',
    ]);
  });

  it('refuse a city.json that does not name a pack', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({})));
    await expect(loadPack('r5400890', '/')).rejects.toThrow(/damaged/);
  });
});
