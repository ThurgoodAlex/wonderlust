import type {
  DataDrivenPropertyValueSpecification,
  LayerSpecification,
  StyleSpecification,
} from 'maplibre-gl';

/**
 * A cartoon street map: flat bright colours, chunky roads and buildings with a drop shadow, like
 * a theme-park map. Made by recolouring OpenFreeMap's Positron style (OpenMapTiles layer ids),
 * so it costs nothing extra and works for any city.
 */
export const MAP_COLORS = {
  land: '#f4f0e2',
  residential: '#efe9d6',
  park: '#a9de8e',
  wood: '#8ed27a',
  water: '#79c6f0',
  waterEdge: '#4fa8dc',
  building: '#f0e2c4',
  buildingEdge: '#c9ad7f',
  buildingShadow: '#d9c39c',
  road: '#ffffff',
  roadCasing: '#d6c7a6',
  path: '#d9b97a',
  rail: '#b9ae98',
  boundary: '#b9aa8c',
  label: '#3d3a35',
  waterLabel: '#1f5f94',
  halo: '#ffffff',
} as const;

/**
 * Detail drawn only from these zooms up. Buildings, their shadows and footpaths are most of what
 * the GPU fills on a city map, and below these zooms they're specks that cost frames when
 * panning. Residential tint stops where buildings take over.
 */
const MIN_ZOOM: Readonly<Record<string, number>> = {
  building: 14,
  'building-shadow': 15,
  highway_path: 14,
};
const MAX_ZOOM: Readonly<Record<string, number>> = { landuse_residential: 14 };

/** How much fatter roads are than in Positron. */
const ROAD_SCALE = 1.6;

export function cartoonStyle(style: StyleSpecification): StyleSpecification {
  const layers = style.layers
    .flatMap((layer): LayerSpecification[] => {
      const styled = restyle(layer);
      // Buildings get a flat shadow, nudged down and right, so the city looks raised.
      if (layer.type === 'fill' && layer.id === 'building') {
        const shadow: LayerSpecification = {
          ...layer,
          id: 'building-shadow',
          paint: { 'fill-color': MAP_COLORS.buildingShadow, 'fill-translate': [2, 3] },
        };
        return [shadow, styled];
      }
      return [styled];
    })
    .map((layer): LayerSpecification => {
      const minzoom = MIN_ZOOM[layer.id];
      const maxzoom = MAX_ZOOM[layer.id];
      return {
        ...layer,
        ...(minzoom !== undefined && { minzoom }),
        ...(maxzoom !== undefined && { maxzoom }),
      };
    });
  const result: StyleSpecification = { ...style, layers };
  // The style's own camera would yank the map away from the trip when the style arrives.
  delete result.center;
  delete result.zoom;
  delete result.bearing;
  delete result.pitch;
  return result;
}

function restyle(layer: LayerSpecification): LayerSpecification {
  const id = layer.id.toLowerCase();
  switch (layer.type) {
    case 'background':
      return { ...layer, paint: { ...layer.paint, 'background-color': MAP_COLORS.land } };
    case 'fill': {
      if (id.includes('water')) {
        return {
          ...layer,
          paint: {
            ...layer.paint,
            'fill-color': MAP_COLORS.water,
            'fill-outline-color': MAP_COLORS.waterEdge,
          },
        };
      }
      if (id.includes('building')) {
        return {
          ...layer,
          paint: {
            ...layer.paint,
            'fill-color': MAP_COLORS.building,
            'fill-outline-color': MAP_COLORS.buildingEdge,
          },
        };
      }
      return { ...layer, paint: { ...layer.paint, 'fill-color': fillColour(id) } };
    }
    case 'line': {
      const colour = lineColour(id);
      if (!colour) return layer;
      const road = /highway|road|bridge|tunnel/.test(id) && !id.includes('subtle');
      const paint = { ...layer.paint, 'line-color': colour };
      const width = layer.paint?.['line-width'];
      if (road && width !== undefined) paint['line-width'] = scaleWidth(width, ROAD_SCALE);
      if (id.includes('path')) paint['line-dasharray'] = [1.5, 1];
      return { ...layer, paint };
    }
    case 'symbol':
      return {
        ...layer,
        paint: {
          ...layer.paint,
          'text-color': id.includes('water') ? MAP_COLORS.waterLabel : MAP_COLORS.label,
          'text-halo-color': MAP_COLORS.halo,
          'text-halo-width': 2,
        },
      };
    default:
      return layer;
  }
}

function fillColour(id: string): string {
  if (/wood|forest/.test(id)) return MAP_COLORS.wood;
  if (/park|grass|landcover|green|cemetery|pitch/.test(id)) return MAP_COLORS.park;
  if (id.includes('residential')) return MAP_COLORS.residential;
  if (/highway|road|bridge|tunnel|aeroway|pier/.test(id)) return MAP_COLORS.road;
  return MAP_COLORS.land;
}

function lineColour(id: string): string | null {
  if (id.includes('water')) return MAP_COLORS.water;
  if (/rail|transit/.test(id)) return MAP_COLORS.rail;
  if (id.includes('boundary')) return MAP_COLORS.boundary;
  if (id.includes('path')) return MAP_COLORS.path;
  if (/casing|outline/.test(id)) return MAP_COLORS.roadCasing;
  if (/highway|road|street|bridge|tunnel|pier/.test(id)) return MAP_COLORS.road;
  return null;
}

/**
 * Multiply a line width by `k`. Zoom curves can't be wrapped in arithmetic, so their output
 * stops are scaled instead; anything else is left as it is.
 */
export function scaleWidth(
  width: DataDrivenPropertyValueSpecification<number>,
  k: number,
): DataDrivenPropertyValueSpecification<number> {
  if (typeof width === 'number') return width * k;
  if (Array.isArray(width) && width[0] === 'interpolate') {
    // ['interpolate', curve, input, stop1, value1, stop2, value2, …]: values sit at even indexes.
    const scaled: unknown[] = width.map((v: unknown, i) =>
      i >= 4 && i % 2 === 0 && typeof v === 'number' ? v * k : v,
    );
    return scaled as DataDrivenPropertyValueSpecification<number>;
  }
  return width;
}
