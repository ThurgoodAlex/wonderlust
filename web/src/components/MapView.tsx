import type { Plan } from '@wonderlust/engine';
import type { Feature, FeatureCollection } from 'geojson';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useEffect, useRef } from 'react';
import type { PlaceInfo } from '../solver/protocol';
import { dayColor } from './dayColors';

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

export interface Selection {
  readonly dayIndex: number;
  readonly place: number;
}

interface Props {
  readonly plan: Plan | null;
  readonly places: Readonly<Record<number, PlaceInfo>>;
  readonly center: readonly [number, number] | null;
  readonly selected: Selection | null;
  readonly onSelect: (selection: Selection) => void;
}

/** The plan on a MapLibre map: one coloured, numbered route per day, in sync with the list. */
export function MapView({ plan, places, center, selected, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const routes = useRef<FeatureCollection>({ type: 'FeatureCollection', features: [] });
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!container.current) return;
    const instance = new MapLibreMap({
      container: container.current,
      style: STYLE_URL,
      center: [14.42, 50.087],
      zoom: 12,
      attributionControl: { compact: true },
    });
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    let styled = false;
    instance.on('style.load', () => {
      styled = true;
      addRouteLayer(instance, routes.current);
    });
    instance.on('error', () => {
      if (!styled) {
        styled = true;
        instance.setStyle(OFFLINE_STYLE);
      }
    });
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
    };
  }, []);

  // Draw the plan: routes as a GeoJSON layer, stops as numbered markers.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    for (const marker of markers.current) marker.remove();
    markers.current = [];
    const bounds = new LngLatBounds();
    const features: Feature[] = [];

    for (const day of plan?.days ?? []) {
      const coordinates: [number, number][] = [];
      day.stops.forEach((stop, i) => {
        const info = places[stop.place];
        if (!info) return;
        const lngLat: [number, number] = [info.lng, info.lat];
        coordinates.push(lngLat);
        bounds.extend(lngLat);
        // MapLibre positions the outer element with a transform, so style the inner one.
        const element = document.createElement('div');
        element.dataset['day'] = String(day.dayIndex);
        element.dataset['place'] = String(stop.place);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'wl-marker';
        button.style.background = dayColor(day.dayIndex);
        button.textContent = String(i + 1);
        button.title = `Day ${day.dayIndex + 1}, stop ${i + 1}: ${stop.name}`;
        element.append(button);
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          onSelectRef.current({ dayIndex: day.dayIndex, place: stop.place });
        });
        markers.current.push(new Marker({ element }).setLngLat(lngLat).addTo(instance));
      });
      if (coordinates.length > 1) {
        features.push({
          type: 'Feature',
          properties: { day: day.dayIndex, color: dayColor(day.dayIndex) },
          geometry: { type: 'LineString', coordinates },
        });
      }
    }
    routes.current = { type: 'FeatureCollection', features };
    const source = instance.getSource<GeoJSONSource>('routes');
    source?.setData(routes.current);

    if (!bounds.isEmpty()) {
      instance.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 600 });
    } else if (center) {
      instance.jumpTo({ center: [center[0], center[1]], zoom: 12 });
    }
  }, [plan, places, center]);

  // Emphasise the selected day and stop.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    for (const marker of markers.current) {
      const element = marker.getElement();
      const day = Number(element.dataset['day']);
      const place = Number(element.dataset['place']);
      const button = element.firstElementChild;
      button?.classList.toggle('wl-marker--faded', selected !== null && day !== selected.dayIndex);
      button?.classList.toggle('wl-marker--selected', selected?.place === place);
      element.style.zIndex = selected?.place === place ? '2' : '';
      if (selected?.place === place) {
        instance.easeTo({ center: marker.getLngLat(), duration: 400 });
      }
    }
    if (instance.getLayer('routes')) {
      instance.setPaintProperty('routes', 'line-opacity', [
        'case',
        ['any', selected === null, ['==', ['get', 'day'], selected?.dayIndex ?? -1]],
        0.85,
        0.2,
      ]);
    }
  }, [selected, plan]);

  return <div ref={container} className="h-full w-full" aria-label="Map of the plan" />;
}

function addRouteLayer(instance: MapLibreMap, data: FeatureCollection) {
  if (instance.getSource('routes')) return;
  instance.addSource('routes', { type: 'geojson', data });
  instance.addLayer({
    id: 'routes',
    type: 'line',
    source: 'routes',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': 3,
      'line-opacity': 0.85,
      'line-dasharray': [2, 1.5],
    },
  });
}
