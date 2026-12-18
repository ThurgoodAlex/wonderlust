import {
  addProtocol,
  Map as MapLibreMap,
  NavigationControl,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Protocol } from 'pmtiles';
import { hasTiles } from '../offline/offline';
import { resolveCityFiles } from '../solver/cityInfo';
import type { PackSource } from '../solver/protocol';
import { basemapStyle, ONLINE_TILES } from './basemapStyle';
import { cartoonStyle, MAP_COLORS } from './mapStyle';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

// MapLibre finds its worker next to its own module, which bundling breaks; point it at the copy
// Vite emits.
setWorkerUrl(mapWorkerUrl);

// A city's own tiles are one static PMTiles file, read by HTTP range requests, which the service
// worker can answer from the offline cache (docs/adr/0016-offline-map-tiles.md).
addProtocol('pmtiles', new Protocol().tile);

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
 * background, so stops and routes show at once; `showCity` then brings in the street map.
 * `onStyle` runs after each style load, to add the caller's own layers.
 */
export function createBaseMap(container: HTMLElement, onStyle: () => void): MapLibreMap {
  const instance = new MapLibreMap({
    container,
    style: OFFLINE_STYLE,
    center: [14.42, 50.087],
    zoom: 12,
    attributionControl: { compact: true },
    // Phones report 3x pixels; past 2x the map looks the same and the GPU fills over twice as
    // many pixels every frame.
    pixelRatio: Math.min(window.devicePixelRatio, 2),
  });
  instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
  instance.on('style.load', onStyle);
  instance.once('remove', () => shown.set(instance, REMOVED));
  return instance;
}

/** The city each map last asked for, so a slow answer for an earlier city is dropped. */
const shown = new WeakMap<MapLibreMap, string>();
const REMOVED = '#removed';

/**
 * Draw the street map for `city`: from its own tile file when it has one (works offline), else
 * from OpenFreeMap's online tiles (null: no one city, as on the travel board).
 */
export function showCity(instance: MapLibreMap, city: PackSource | null): void {
  const key = city ?? '';
  if (shown.get(instance) === key) return;
  shown.set(instance, key);
  void tileSource(city).then((tiles) => {
    if (shown.get(instance) !== key) return;
    const assets = new URL(import.meta.env.BASE_URL, window.location.href).href;
    instance.setStyle(cartoonStyle(basemapStyle(tiles, assets)), { diff: false });
  });
}

async function tileSource(city: PackSource | null): Promise<string> {
  const files = city && (await resolveCityFiles(city, import.meta.env.BASE_URL));
  if (files?.tiles && (await hasTiles(files.tiles))) {
    return `pmtiles://${new URL(files.tiles, window.location.href).href}`;
  }
  return ONLINE_TILES;
}
