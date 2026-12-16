import type { Plan } from '@wonderlust/engine';
import type { Feature, FeatureCollection } from 'geojson';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  type ExpressionSpecification,
  type GeoJSONSource,
  type PaddingOptions,
} from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import type { PlaceInfo } from '../solver/protocol';
import type { PackSource } from '../solver/protocol';
import { createBaseMap, showCity } from './baseMap';
import { dayColor } from './dayColors';

export interface Selection {
  readonly dayIndex: number;
  readonly place: number;
}

interface Props {
  /** The trip's city, whose own map tiles work offline. */
  readonly city: PackSource | null;
  readonly plan: Plan | null;
  readonly places: Readonly<Record<number, PlaceInfo>>;
  readonly center: readonly [number, number] | null;
  /** The day being looked at, of this city's plan: drawn as a bold line, the others faded. */
  readonly activeDay: number;
  /** Calendar day of the plan's first day, so each day keeps its trip-wide colour. */
  readonly dayOffset: number;
  /** On a travel day, the station the day starts or ends at. */
  readonly station: { readonly name: string; readonly lat: number; readonly lng: number } | null;
  /** The stop whose card is open. */
  readonly current: number | null;
  /** Play the day: a walker strolls from stop to stop. */
  readonly walking: boolean;
  /** Room taken by what floats over the map, so routes fit in what's left. */
  readonly insets: Insets;
  readonly onSelect: (selection: Selection) => void;
}

/** How long the active day's line takes to draw itself. */
const DRAW_MS = 900;
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * The plan on a MapLibre map, like a transit map: one line per day, stations numbered, the day
 * open in the list drawn bold. In sync with the list both ways.
 */
export function MapView(props: Props) {
  const { city, plan, places, center, activeDay, dayOffset, station, current, walking, insets } =
    props;
  const { onSelect } = props;
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const data = useRef<LayerData>({ routes: EMPTY, active: EMPTY, activeDay });
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!container.current) return;
    const instance = createBaseMap(container.current, () => addRouteLayers(instance, data.current));
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (map.current) showCity(map.current, city);
  }, [city]);

  // Stations: one marker per stop, rebuilt when the plan changes.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    for (const marker of markers.current) marker.remove();
    markers.current = [];
    const features: Feature[] = [];
    for (const day of plan?.days ?? []) {
      const coordinates: [number, number][] = [];
      day.stops.forEach((stop, i) => {
        const info = places[stop.place];
        if (!info) return;
        const lngLat: [number, number] = [info.lng, info.lat];
        coordinates.push(lngLat);
        // MapLibre positions the outer element with a transform, so style the inner one.
        const element = document.createElement('div');
        element.dataset['day'] = String(day.dayIndex);
        element.dataset['place'] = String(stop.place);
        element.dataset['order'] = String(i / Math.max(day.stops.length - 1, 1));
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'wl-station';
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
          properties: { day: day.dayIndex, color: dayColor(day.dayIndex + dayOffset) },
          geometry: { type: 'LineString', coordinates },
        });
      }
    }
    data.current = { ...data.current, routes: { type: 'FeatureCollection', features } };
    instance.getSource<GeoJSONSource>('routes')?.setData(data.current.routes);
    if (features.length === 0 && markers.current.length === 0 && center) {
      instance.jumpTo({ center: [center[0], center[1]], zoom: 12 });
    }
  }, [plan, places, center, dayOffset]);

  // The station of a travel day: a dark train sign, part of the day's fit.
  const stationMarker = useRef<Marker | null>(null);
  useEffect(() => {
    const instance = map.current;
    stationMarker.current?.remove();
    stationMarker.current = null;
    if (!instance || !station) return;
    const element = document.createElement('div');
    element.className = 'wl-train';
    element.title = station.name;
    element.innerHTML = `<span class="wl-train__sign" aria-hidden="true"></span><span class="wl-train__name"></span>`;
    const name = element.querySelector('.wl-train__name');
    if (name) name.textContent = station.name;
    stationMarker.current = new Marker({ element })
      .setLngLat([station.lng, station.lat])
      .addTo(instance);
  }, [station]);

  /** Set when a day fit has just started, so the current stop doesn't cut it short. */
  const fitting = useRef(false);

  // The active day: bold line that draws itself, its stations pop in along it, map fits to it.
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const route = data.current.routes.features.find((f) => f.properties?.['day'] === activeDay);
    data.current = {
      ...data.current,
      activeDay,
      active: { type: 'FeatureCollection', features: route ? [route] : [] },
    };
    instance.getSource<GeoJSONSource>('active')?.setData(data.current.active);
    if (instance.getLayer('routes')) {
      instance.setFilter('routes', ['!=', ['get', 'day'], activeDay]);
    }

    const bounds = new LngLatBounds();
    if (stationMarker.current) bounds.extend(stationMarker.current.getLngLat());
    for (const marker of markers.current) {
      const element = marker.getElement();
      const button = element.firstElementChild as HTMLElement | null;
      const day = Number(element.dataset['day']);
      const on = day === activeDay;
      // Only this day's stations show; other days stay as faint lines, so pins don't pile up.
      element.style.display = on ? '' : 'none';
      button?.classList.remove('wl-station--arrive');
      if (on && button) {
        bounds.extend(marker.getLngLat());
        // Restart the pop-in animation for this day's stations.
        void button.offsetWidth;
        button.style.setProperty('--wl-delay', `${Number(element.dataset['order']) * DRAW_MS}ms`);
        button.classList.add('wl-station--arrive');
      }
      element.style.zIndex = on ? '1' : '';
    }
    if (!bounds.isEmpty()) {
      instance.fitBounds(bounds, { padding: pad(insets), maxZoom: 15.5, duration: 800 });
      fitting.current = true;
    }
    return drawLine(instance, dayColor(activeDay + dayOffset));
    // Insets only matter for the next fit; changing them alone shouldn't refit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDay, plan, places, station, dayOffset]);

  // The current stop: bigger, inked, bouncing, and brought into view above the cards.
  const lastCurrent = useRef<Marker | null>(null);
  const walker = useRef<Marker | null>(null);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    let target: Marker | null = null;
    for (const marker of markers.current) {
      const element = marker.getElement();
      const isCurrent = Number(element.dataset['place']) === current;
      element.firstElementChild?.classList.toggle('wl-station--selected', isCurrent);
      if (isCurrent) {
        element.style.zIndex = '2';
        target = marker;
      }
    }
    const from = lastCurrent.current;
    lastCurrent.current = target;
    if (!target) return;
    if (fitting.current) fitting.current = false;
    else instance.easeTo({ center: target.getLngLat(), padding: pad(insets), duration: 700 });
    if (walking && from && from !== target) return walk(instance, walker, from, target);
    walker.current?.remove();
    walker.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, plan, walking]);

  useEffect(() => {
    if (walking) return;
    walker.current?.remove();
    walker.current = null;
  }, [walking]);

  return <div ref={container} className="h-full w-full" aria-label="Map of the plan" />;
}

/** Padding for fits: what floats over the map plus a margin. */
export interface Insets {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

function pad(insets: Insets): PaddingOptions {
  return {
    top: insets.top + 40,
    bottom: insets.bottom + 40,
    left: insets.left + 40,
    right: insets.right + 40,
  };
}

/** How long the walker takes between two stops. */
const WALK_MS = 1300;

/** Move the walker from one stop to the next; returns a cancel. */
function walk(
  instance: MapLibreMap,
  walker: { current: Marker | null },
  from: Marker,
  to: Marker,
): () => void {
  if (!walker.current) {
    const element = document.createElement('div');
    element.className = 'wl-walker';
    element.innerHTML =
      '<span class="wl-walker__body"><span class="wl-walker__eye"></span><span class="wl-walker__eye"></span></span><span class="wl-walker__shadow"></span>';
    walker.current = new Marker({ element, anchor: 'bottom' }).setLngLat(from.getLngLat());
    walker.current.addTo(instance);
  }
  const marker = walker.current;
  const a = from.getLngLat();
  const b = to.getLngLat();
  marker.getElement().classList.toggle('wl-walker--left', b.lng < a.lng);
  const start = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    const t = Math.min((now - start) / WALK_MS, 1);
    const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    marker.setLngLat([a.lng + (b.lng - a.lng) * e, a.lat + (b.lat - a.lat) * e]);
    if (t < 1) frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}

/** Animate the active line from its first station to its last; returns a cancel. */
function drawLine(instance: MapLibreMap, color: string): () => void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const paint = (progress: number) => {
    if (!instance.getLayer('active')) return;
    instance.setPaintProperty('active', 'line-gradient', lineProgress(color, progress));
  };
  if (reduced) {
    paint(1);
    return () => undefined;
  }
  const start = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    const t = Math.min((now - start) / DRAW_MS, 1);
    paint(1 - (1 - t) ** 3);
    if (t < 1) frame = requestAnimationFrame(step);
  });
  return () => cancelAnimationFrame(frame);
}

/** A line gradient that is `color` up to `progress` along the line and clear after it. */
function lineProgress(color: string, progress: number): ExpressionSpecification {
  if (progress >= 0.999) return ['interpolate', ['linear'], ['line-progress'], 0, color, 1, color];
  const p = Math.max(progress, 0.001);
  return [
    'interpolate',
    ['linear'],
    ['line-progress'],
    0,
    color,
    p,
    color,
    p + 0.0005,
    'rgba(0,0,0,0)',
  ];
}

interface LayerData {
  readonly routes: FeatureCollection;
  readonly active: FeatureCollection;
  readonly activeDay: number;
}

function addRouteLayers(instance: MapLibreMap, data: LayerData) {
  if (instance.getSource('routes')) return;
  instance.addSource('routes', { type: 'geojson', data: data.routes });
  // Line metrics let the active line be drawn progressively with a gradient.
  instance.addSource('active', { type: 'geojson', data: data.active, lineMetrics: true });
  instance.addLayer({
    id: 'routes',
    type: 'line',
    source: 'routes',
    filter: ['!=', ['get', 'day'], data.activeDay],
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.25 },
  });
  instance.addLayer({
    id: 'active',
    type: 'line',
    source: 'active',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-width': 7, 'line-gradient': lineProgress(dayColor(data.activeDay), 1) },
  });
}
