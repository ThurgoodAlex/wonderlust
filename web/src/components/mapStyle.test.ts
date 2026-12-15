import type { StyleSpecification } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { cartoonStyle, MAP_COLORS, scaleWidth } from './mapStyle';

const style: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
    {
      id: 'water',
      type: 'fill',
      source: 'x',
      paint: { 'fill-color': '#00f', 'fill-opacity': 0.5 },
    },
    { id: 'park', type: 'fill', source: 'x', paint: { 'fill-color': '#0f0' } },
    { id: 'building', type: 'fill', source: 'x', paint: { 'fill-color': '#eee' } },
    { id: 'highway_major_casing', type: 'line', source: 'x', paint: { 'line-color': '#999' } },
    {
      id: 'highway_major_inner',
      type: 'line',
      source: 'x',
      paint: {
        'line-color': '#fff',
        'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 10, 2, 20, 20],
      },
    },
    { id: 'something_else', type: 'line', source: 'x', paint: { 'line-color': '#123456' } },
    { id: 'label_city', type: 'symbol', source: 'x', paint: { 'text-color': '#000' } },
    { id: 'poi', type: 'circle', source: 'x', paint: { 'circle-color': '#f00' } },
  ],
};

describe('cartoonStyle', () => {
  const layers = cartoonStyle(style).layers;
  const paint = (id: string) => layers.find((l) => l.id === id)?.paint as Record<string, unknown>;

  it('paints land, water and parks in flat bright colours and keeps other paint', () => {
    expect(paint('background')['background-color']).toBe(MAP_COLORS.land);
    expect(paint('water')['fill-color']).toBe(MAP_COLORS.water);
    expect(paint('water')['fill-opacity']).toBe(0.5);
    expect(paint('park')['fill-color']).toBe(MAP_COLORS.park);
  });

  it('gives buildings a shadow layer underneath', () => {
    const ids = layers.map((l) => l.id);
    expect(ids.indexOf('building-shadow')).toBe(ids.indexOf('building') - 1);
    expect(paint('building-shadow')['fill-translate']).toEqual([2, 3]);
  });

  it('draws fatter white roads with casings, and labels with a halo', () => {
    expect(paint('highway_major_inner')['line-color']).toBe(MAP_COLORS.road);
    expect(paint('highway_major_inner')['line-width']).toEqual([
      'interpolate',
      ['exponential', 1.3],
      ['zoom'],
      10,
      3.2,
      20,
      32,
    ]);
    expect(paint('highway_major_casing')['line-color']).toBe(MAP_COLORS.roadCasing);
    expect(paint('label_city')['text-color']).toBe(MAP_COLORS.label);
  });

  it('leaves layers it does not recognise alone, and does not change the input', () => {
    expect(paint('something_else')['line-color']).toBe('#123456');
    expect(paint('poi')['circle-color']).toBe('#f00');
    expect((style.layers[0]?.paint as Record<string, unknown>)['background-color']).toBe('#fff');
  });
});

it("drops the style's own camera so the map stays on the trip", () => {
  const styled = cartoonStyle({ ...style, center: [0, 0], zoom: 2, bearing: 10, pitch: 5 });
  expect([styled.center, styled.zoom, styled.bearing, styled.pitch]).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});

describe('scaleWidth', () => {
  it('scales numbers and zoom curves, and leaves other expressions alone', () => {
    expect(scaleWidth(2, 1.5)).toBe(3);
    expect(scaleWidth(['get', 'width'], 2)).toEqual(['get', 'width']);
  });
  it('leaves buildings, their shadows and footpaths out at low zooms, where they cost frames', () => {
    const zoom = (id: string) => cartoonStyle(style).layers.find((l) => l.id === id);
    expect(zoom('building')?.minzoom).toBe(14);
    expect(zoom('building-shadow')?.minzoom).toBe(15);
    expect(zoom('park')?.minzoom).toBeUndefined();
  });
});
