import type { Plan } from '@wonderlust/engine';
import type { Feature, FeatureCollection } from 'geojson';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  type ExpressionSpecification,
  type GeoJSONSource,
} from 'maplibre-gl';
import type { WalkGraph } from '@wonderlust/engine';
import { useEffect, useRef, useState } from 'react';
import type { PlaceInfo } from '../solver/protocol';
import type { PackSource } from '../solver/protocol';
import { loadWalkGraph, walkingPath } from '../solver/walkGraph';
import { createBaseMap, showCity } from './baseMap';
import { fitPadding, type Insets } from './fitPadding';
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
  /**
   * Changes when the layout around the map does (a panel closes, the day sheet is pulled up),
   * so the day is fitted again into the room that's left.
   */
  readonly layout: string;
  readonly onSelect: (selection: Selection) => void;
  /** The whole route at country zoom, instead of a day: its cities and the rides between. */
  readonly overview?: readonly OverviewCity[] | null;
  readonly onCity?: (legIndex: number) => void;
  /** Where the traveler stays in this city: a house sign, part of the day's fit. */
  readonly lodging?: { readonly name: string; readonly lat: number; readonly lng: number } | null;
  /**
   * Placing the lodging: the map jumps to `at` and reports its centre as it moves, under a pin
   * the app holds still in the middle of the screen.
   */
  readonly picking?: {
    readonly at: { readonly lat: number; readonly lng: number };
    readonly onMove: (center: { lat: number; lng: number }) => void;
  } | null;
}

/** A city on the trip overview. */
export interface OverviewCity {
  readonly name: string;
  /** e.g. `3 nights`. */
  readonly detail: string;
  readonly lat: number;
  readonly lng: number;
  readonly color: string;
}

/** Room for a city's name around its dot on the overview: half its width, and its height. */
const CITY_LABEL_PX = { x: 60, y: 40 };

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
  const { onSelect, overview = null, layout, lodging = null, picking = null } = props;
  const onCityRef = useRef(props.onCity);
  useEffect(() => {
    onCityRef.current = props.onCity;
  }, [props.onCity]);
  // The city's footpaths, once they have loaded: routes follow them instead of straight lines.
  const [loaded, setLoaded] = useState<{ city: PackSource; graph: WalkGraph } | null>(null);
  const graph = loaded && loaded.city === city ? loaded.graph : null;
  useEffect(() => {
    let current = true;
    if (city) {
      void loadWalkGraph(city, import.meta.env.BASE_URL).then((loadedGraph) => {
        if (current && loadedGraph) setLoaded({ city, graph: loadedGraph });
      });
    }
    return () => {
      current = false;
    };
  }, [city]);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const data = useRef<LayerData>({ routes: EMPTY, active: EMPTY, activeDay, overview: EMPTY });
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
      let before: ({ readonly id: number } & { lat: number; lng: number }) | null = null;
      day.stops.forEach((stop, i) => {
        const info = places[stop.place];
        if (!info) return;
        const lngLat: [number, number] = [info.lng, info.lat];
        const here = { id: stop.place, lat: info.lat, lng: info.lng };
        // Along the footpaths between stops when we have them, else a straight line.
        for (const point of before ? walkingPath(graph, before, here) : [here]) {
          const last = coordinates[coordinates.length - 1];
          if (!last || last[0] !== point.lng || last[1] !== point.lat) {
            coordinates.push([point.lng, point.lat]);
          }
        }
        before = here;
        // MapLibre positions the outer element with a transform, so style the inner one.
        const element = document.createElement('div');
        element.dataset['day'] = String(day.dayIndex);
        element.dataset['place'] = String(stop.place);
        // Only the active day's stations show; the day effect doesn't rerun when only these do.
        if (day.dayIndex !== data.current.activeDay) element.style.display = 'none';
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
    const route = features.find((f) => f.properties?.['day'] === data.current.activeDay);
    data.current = {
      ...data.current,
      routes: { type: 'FeatureCollection', features },
      // The footpaths can arrive after the day was drawn: swap the line without redrawing it.
      ...(graph && route
        ? { active: { type: 'FeatureCollection' as const, features: [route] } }
        : {}),
    };
    instance.getSource<GeoJSONSource>('routes')?.setData(data.current.routes);
    if (graph && route) instance.getSource<GeoJSONSource>('active')?.setData(data.current.active);
    if (features.length === 0 && markers.current.length === 0 && center) {
      instance.jumpTo({ center: [center[0], center[1]], zoom: 12 });
    }
  }, [plan, places, center, dayOffset, graph]);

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

  // Where the traveler stays: a house sign with its name.
  const homeMarker = useRef<Marker | null>(null);
  useEffect(() => {
    const instance = map.current;
    homeMarker.current?.remove();
    homeMarker.current = null;
    if (!instance || !lodging) return;
    const element = document.createElement('div');
    element.className = 'wl-train wl-home';
    element.title = lodging.name;
    element.innerHTML = `<span class="wl-home__sign" aria-hidden="true"></span><span class="wl-train__name"></span>`;
    const name = element.querySelector('.wl-train__name');
    if (name) name.textContent = lodging.name;
    homeMarker.current = new Marker({ element })
      .setLngLat([lodging.lng, lodging.lat])
      .addTo(instance);
  }, [lodging]);

  // Placing the lodging: start where asked, close in, and say where the middle is as it moves.
  const onPickMove = useRef(picking?.onMove);
  useEffect(() => {
    onPickMove.current = picking?.onMove;
  }, [picking?.onMove]);
  const pickingOn = picking !== null;
  const pickLat = picking?.at.lat;
  const pickLng = picking?.at.lng;
  useEffect(() => {
    const instance = map.current;
    if (!instance || pickLat === undefined || pickLng === undefined) return;
    instance.jumpTo({ center: [pickLng, pickLat], zoom: Math.max(instance.getZoom(), 16) });
    const report = () => {
      const c = instance.getCenter();
      onPickMove.current?.({ lat: c.lat, lng: c.lng });
    };
    instance.on('move', report);
    return () => {
      instance.off('move', report);
    };
  }, [pickLat, pickLng]);

  /** Set when a day fit has just started, so the current stop doesn't cut it short. */
  const fitting = useRef(false);

  // The active day: bold line that draws itself, its stations pop in along it, map fits to it.
  useEffect(() => {
    const instance = map.current;
    if (!instance || overview) return;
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

    if (pickingOn) return;
    const bounds = new LngLatBounds();
    if (stationMarker.current) bounds.extend(stationMarker.current.getLngLat());
    if (homeMarker.current) bounds.extend(homeMarker.current.getLngLat());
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
      const { width, height } = instance.getContainer().getBoundingClientRect();
      const padding = fitPadding(insets, width, height);
      // Null when even the clamped padding leaves no room: then at least go to the day.
      const camera = instance.cameraForBounds(bounds, { padding, maxZoom: 15.5 });
      if (camera) {
        instance.easeTo({ ...camera, duration: 800 });
        fitting.current = true;
      } else {
        instance.jumpTo({ center: bounds.getCenter() });
      }
    }
    return drawLine(instance, dayColor(activeDay + dayOffset));
    // Insets only matter for the next fit; small changes alone shouldn't refit, a new layout does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDay, plan, places, station, lodging, dayOffset, overview, layout, pickingOn]);

  // The trip overview: day stations and lines step aside for the cities and dashed rides.
  const cityMarkers = useRef<Marker[]>([]);
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    for (const marker of cityMarkers.current) marker.remove();
    cityMarkers.current = [];
    const on = overview !== null && overview.length > 0;
    for (const layer of ['routes', 'active']) {
      if (instance.getLayer(layer)) {
        instance.setLayoutProperty(layer, 'visibility', on ? 'none' : 'visible');
      }
    }
    const markerBox = container.current;
    markerBox?.classList.toggle('wl-overview', on);
    data.current = {
      ...data.current,
      overview: on
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: overview.map((c) => [c.lng, c.lat]) },
              },
            ],
          }
        : EMPTY,
    };
    instance.getSource<GeoJSONSource>('overview')?.setData(data.current.overview);
    if (!on) return;
    const bounds = new LngLatBounds();
    overview.forEach((c, i) => {
      const element = document.createElement('div');
      const button = document.createElement('button');
      button.type = 'button';
      // Names alternate above and below their dots, so cities close together don't collide.
      button.className = i % 2 === 0 ? 'wl-city' : 'wl-city wl-city--below';
      button.title = `Go to ${c.name}`;
      button.setAttribute('aria-label', `Go to ${c.name}, ${c.detail}`);
      button.innerHTML =
        '<span class="wl-city__dot" aria-hidden="true"></span><span class="wl-city__label"><span class="wl-city__name"></span> <span class="wl-city__detail"></span></span>';
      button.style.setProperty('--wl-city', c.color);
      const name = button.querySelector('.wl-city__name');
      const detail = button.querySelector('.wl-city__detail');
      if (name) name.textContent = c.name;
      if (detail) detail.textContent = c.detail;
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        onCityRef.current?.(i);
      });
      element.append(button);
      // The dot sits on the city; its name hangs above or below it.
      const marker = new Marker({ element });
      cityMarkers.current.push(marker.setLngLat([c.lng, c.lat]).addTo(instance));
      bounds.extend([c.lng, c.lat]);
    });
    const { width, height } = instance.getContainer().getBoundingClientRect();
    // Clear of the header and the day's sheet, with room around the dots for the city names.
    const padding = fitPadding(
      {
        top: insets.top + CITY_LABEL_PX.y,
        bottom: insets.bottom + CITY_LABEL_PX.y,
        left: insets.left + CITY_LABEL_PX.x,
        right: insets.right + CITY_LABEL_PX.x,
      },
      width,
      height,
    );
    const camera = instance.cameraForBounds(bounds, { padding, maxZoom: 9 });
    if (camera) instance.easeTo({ ...camera, duration: 900 });
    else instance.jumpTo({ center: bounds.getCenter(), zoom: 6 });
    // Insets only matter for the next fit; changing them alone shouldn't refit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overview]);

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
    else {
      // An offset, not padding: map padding would stay set and add to the next fit's.
      const { width, height } = instance.getContainer().getBoundingClientRect();
      const p = fitPadding(insets, width, height);
      const offset: [number, number] = [(p.left - p.right) / 2, (p.top - p.bottom) / 2];
      instance.easeTo({ center: target.getLngLat(), offset, duration: 700 });
    }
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
  readonly overview: FeatureCollection;
}

function addRouteLayers(instance: MapLibreMap, data: LayerData) {
  if (instance.getSource('routes')) return;
  // After a style change, the day's lines stay hidden while the overview is up.
  const visibility = data.overview.features.length > 0 ? 'none' : 'visible';
  // The rides between cities on the trip overview: dashed, like the route line in the top bar.
  instance.addSource('overview', { type: 'geojson', data: data.overview });
  instance.addLayer({
    id: 'overview',
    type: 'line',
    source: 'overview',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#1c1d1f', 'line-width': 4, 'line-dasharray': [0.1, 2] },
  });
  instance.addSource('routes', { type: 'geojson', data: data.routes });
  // Line metrics let the active line be drawn progressively with a gradient.
  instance.addSource('active', { type: 'geojson', data: data.active, lineMetrics: true });
  instance.addLayer({
    id: 'routes',
    type: 'line',
    source: 'routes',
    filter: ['!=', ['get', 'day'], data.activeDay],
    layout: { 'line-join': 'round', 'line-cap': 'round', visibility },
    paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': 0.25 },
  });
  instance.addLayer({
    id: 'active',
    type: 'line',
    source: 'active',
    layout: { 'line-join': 'round', 'line-cap': 'round', visibility },
    paint: { 'line-width': 7, 'line-gradient': lineProgress(dayColor(data.activeDay), 1) },
  });
}
