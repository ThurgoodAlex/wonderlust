import {
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

// OpenFreeMap: free, keyless vector tiles from OpenStreetMap, so the map adds no per-user cost
// (docs/adr/0014-openfreemap-tiles.md). Self-hosted PMTiles for offline use come with M7.
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

// MapLibre finds its worker next to its own module, which bundling breaks; point it at the copy
// Vite emits.
setWorkerUrl(mapWorkerUrl);

/** Used when the tile server can't be reached: stops and routes on a blank background. */
const OFFLINE_STYLE: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f5f5f4' } }],
};

/**
 * A MapLibre map on the shared basemap, falling back to a blank one offline. `onStyle` runs
 * once the style (either one) has loaded, to add the caller's own sources and layers.
 */
export function createBaseMap(container: HTMLElement, onStyle: () => void): MapLibreMap {
  const instance = new MapLibreMap({
    container,
    style: STYLE_URL,
    center: [14.42, 50.087],
    zoom: 12,
    attributionControl: { compact: true },
  });
  instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  let styled = false;
  instance.on('style.load', () => {
    styled = true;
    onStyle();
  });
  instance.on('error', () => {
    if (!styled) {
      styled = true;
      instance.setStyle(OFFLINE_STYLE);
    }
  });
  return instance;
}
