import {
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { cartoonStyle, MAP_COLORS } from './mapStyle';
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
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': MAP_COLORS.land } },
  ],
};

/**
 * A MapLibre map on the shared basemap, recoloured to the app's palette. It starts on a blank
 * background, so stops and routes show at once and offline, and swaps in the street map once
 * the style arrives. `onStyle` runs after each style load, to add the caller's own layers.
 */
export function createBaseMap(container: HTMLElement, onStyle: () => void): MapLibreMap {
  const instance = new MapLibreMap({
    container,
    style: OFFLINE_STYLE,
    center: [14.42, 50.087],
    zoom: 12,
    attributionControl: { compact: true },
  });
  instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  instance.on('style.load', onStyle);
  let removed = false;
  instance.once('remove', () => {
    removed = true;
  });
  fetch(STYLE_URL)
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error('No style'))))
    .then((style: StyleSpecification) => {
      if (!removed) instance.setStyle(cartoonStyle(style), { diff: false });
    })
    .catch(() => {
      // Offline or blocked: keep the blank background.
    });
  return instance;
}
