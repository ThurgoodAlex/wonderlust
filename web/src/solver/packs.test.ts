import { afterEach, describe, expect, it, vi } from 'vitest';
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
  it('have no static files: no offline map yet, and the pack is found through city.json', () => {
    expect(cityFiles('r5400890', '/')).toBeNull();
    expect(cityFiles('prague', '/')?.pack).toBe('/packs/prague.v1.json');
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
