import { parseWalkGraph } from '@wonderlust/engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadWalkGraph, walkGraphUrl, walkingPath } from './walkGraph';

const GRAPH = {
  v: 1,
  scale: 100_000,
  nodes: [0, 0, 0, 1000, 500, -1000],
  edges: [0, 1, 0, 1, 2, 1, 200, 200],
};

afterEach(() => vi.unstubAllGlobals());

describe('walkGraphUrl', () => {
  it('sits beside the pack of a curated city', () => {
    expect(walkGraphUrl('prague', '/')).toBe('/packs/prague.v1.walk.json');
  });

  it('is none for the demo city and for cities built on demand', () => {
    expect(walkGraphUrl('demo', '/')).toBeNull();
    expect(walkGraphUrl('r5400890', '/')).toBeNull();
  });
});

describe('loadWalkGraph', () => {
  it('reads the file', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(GRAPH)),
    );
    expect((await loadWalkGraph('vienna', '/'))?.nodeCount).toBe(3);
  });

  it('gives null when the file is missing or is the app page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>', { headers: { 'content-type': 'text/html' } })),
    );
    expect(await loadWalkGraph('munich', '/')).toBeNull();
  });
});

describe('walkingPath', () => {
  const a = { id: 1, lat: 0.0001, lng: 0.0001 };
  const b = { id: 2, lat: 0.0049, lng: 0.0001 };

  it('follows the footpath when there is a graph', () => {
    expect(walkingPath(parseWalkGraph(GRAPH), a, b).length).toBe(6);
  });

  it('is the straight line without one', () => {
    expect(walkingPath(null, a, b)).toEqual([a, b]);
  });
});

describe('a city built on demand', () => {
  it('reads its graph from the path in city.json, and has none while it is a quick pack', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('city.json')
        ? Response.json({ pack: 'cities/r9/a.v1.json', walk: 'cities/r9/a.v1.walk.json' })
        : Response.json(GRAPH),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(await loadWalkGraph('r9', '/app/')).not.toBeNull();
    expect(fetchMock).toHaveBeenLastCalledWith('/app/cities/r9/a.v1.walk.json');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ pack: 'cities/r8/a.v1.json' })),
    );
    expect(await loadWalkGraph('r8', '/app/')).toBeNull();
  });
});
