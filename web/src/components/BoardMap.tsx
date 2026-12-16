import type { Feature, FeatureCollection } from 'geojson';
import { LngLatBounds, type GeoJSONSource, type Map as MapLibreMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import type { BoardTrip } from '../board/board';
import type { ReplayState } from '../board/useReplay';
import { createBaseMap, showCity } from './baseMap';
import { PALETTE } from '../theme';
import { dayColor } from './dayColors';

interface Props {
  readonly trips: readonly BoardTrip[];
  readonly replay: ReplayState | null;
}

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };
const BOARD_LAYERS = ['board-routes', 'board-upcoming', 'board-pins'];
const REPLAY_LAYERS = ['replay-routes', 'replay-pins', 'replay-head'];

/**
 * The travel board map (PRD US-024, US-025, US-027): visited routes and pins, upcoming trips
 * dotted, or one trip's replay drawing itself.
 */
export function BoardMap({ trips, replay }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const data = useRef({ board: boardData(trips), replay: replayData(replay) });

  useEffect(() => {
    if (!container.current) return;
    const instance = createBaseMap(container.current, () => addLayers(instance, data.current));
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
    };
  }, []);

  // One city's own tiles work offline; a board spanning cities needs the online world map.
  const cities = new Set(trips.flatMap((t) => t.sources));
  const city = cities.size === 1 ? ([...cities][0] ?? null) : null;
  useEffect(() => {
    if (map.current) showCity(map.current, city);
  }, [city]);

  useEffect(() => {
    data.current = { ...data.current, board: boardData(trips) };
    const instance = map.current;
    instance?.getSource<GeoJSONSource>('board')?.setData(data.current.board);
    fit(
      instance,
      trips.flatMap((t) => t.route.flatMap((d) => d.stops)),
    );
  }, [trips]);

  const replayTrip = replay?.trip ?? null;
  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const visibility = (ids: string[], on: boolean) => {
      for (const id of ids) {
        if (instance.getLayer(id))
          instance.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
      }
    };
    visibility(BOARD_LAYERS, replayTrip === null);
    visibility(REPLAY_LAYERS, replayTrip !== null);
    if (replayTrip)
      fit(
        instance,
        replayTrip.route.flatMap((d) => d.stops),
      );
    else
      fit(
        instance,
        trips.flatMap((t) => t.route.flatMap((d) => d.stops)),
      );
    // Refit only when a replay starts or stops, not when the board list changes underneath.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayTrip]);

  // City by city: the camera follows the city being drawn, and pulls back for each ride.
  const replayDays = replayTrip?.route.filter((d) => d.stops.length > 0) ?? [];
  const scene = replayDays[replay?.frame.dayIndex ?? 0]?.scene ?? null;
  useEffect(() => {
    if (!replayTrip || scene === null || !replayTrip.sources.some((_, i) => i > 0)) return;
    const days = replayTrip.route.filter((d) => d.scene === scene);
    fit(
      map.current,
      days.flatMap((d) => d.stops),
    );
    // Refit only when the scene changes, not on every frame.
  }, [replayTrip, scene]);

  useEffect(() => {
    data.current = { ...data.current, replay: replayData(replay) };
    map.current?.getSource<GeoJSONSource>('replay')?.setData(data.current.replay);
  }, [replay]);

  return <div ref={container} className="h-full w-full" aria-label="Travel board map" />;
}

function fit(instance: MapLibreMap | null, points: readonly { lat: number; lng: number }[]) {
  if (!instance || points.length === 0) return;
  const bounds = new LngLatBounds();
  for (const p of points) bounds.extend([p.lng, p.lat]);
  instance.fitBounds(bounds, { padding: 70, maxZoom: 15, duration: 600 });
}

function boardData(trips: readonly BoardTrip[]): FeatureCollection {
  const features: Feature[] = [];
  for (const trip of trips) {
    for (const day of trip.route) {
      const coordinates = day.stops.map((s) => [s.lng, s.lat]);
      if (coordinates.length > 1) {
        features.push({
          type: 'Feature',
          properties: { color: day.color, upcoming: trip.upcoming },
          geometry: { type: 'LineString', coordinates },
        });
      }
      // Upcoming trips are routes only: pins mark where the user has actually been.
      if (trip.upcoming) continue;
      for (const stop of day.stops) {
        features.push({
          type: 'Feature',
          properties: { color: day.color, name: stop.name },
          geometry: { type: 'Point', coordinates: [stop.lng, stop.lat] },
        });
      }
    }
  }
  return { type: 'FeatureCollection', features };
}

function replayData(replay: ReplayState | null): FeatureCollection {
  if (!replay) return EMPTY;
  const { frame } = replay;
  const features: Feature[] = frame.lines
    .filter((line) => line.coordinates.length > 1)
    .map((line) => ({
      type: 'Feature',
      properties: { color: line.color, kind: 'route' },
      geometry: { type: 'LineString', coordinates: line.coordinates },
    }));
  const color = frame.lines[frame.dayIndex]?.color ?? dayColor(0);
  for (const stop of frame.reached) {
    features.push({
      type: 'Feature',
      properties: { color, kind: 'pin' },
      geometry: { type: 'Point', coordinates: [stop.lng, stop.lat] },
    });
  }
  // Earlier days' stops stay pinned once the replay moves on.
  replay.trip.route
    .filter((d) => d.stops.length > 0)
    .slice(0, frame.dayIndex)
    .forEach((day) => {
      for (const stop of day.stops) {
        features.push({
          type: 'Feature',
          properties: { color: day.color, kind: 'pin' },
          geometry: { type: 'Point', coordinates: [stop.lng, stop.lat] },
        });
      }
    });
  if (frame.head && !frame.done) {
    features.push({
      type: 'Feature',
      properties: { color, kind: 'head' },
      geometry: { type: 'Point', coordinates: frame.head },
    });
  }
  return { type: 'FeatureCollection', features };
}

function addLayers(
  instance: MapLibreMap,
  data: { board: FeatureCollection; replay: FeatureCollection },
) {
  if (instance.getSource('board')) return;
  instance.addSource('board', { type: 'geojson', data: data.board });
  instance.addSource('replay', { type: 'geojson', data: data.replay });
  const replaying = data.replay.features.length > 0;
  const show = (on: boolean) => (on ? 'visible' : 'none');
  instance.addLayer({
    id: 'board-routes',
    type: 'line',
    source: 'board',
    filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['get', 'upcoming']]],
    layout: { 'line-join': 'round', 'line-cap': 'round', visibility: show(!replaying) },
    paint: { 'line-color': ['get', 'color'], 'line-width': 5, 'line-opacity': 0.9 },
  });
  instance.addLayer({
    id: 'board-upcoming',
    type: 'line',
    source: 'board',
    filter: ['all', ['==', ['geometry-type'], 'LineString'], ['get', 'upcoming']],
    layout: { 'line-join': 'round', 'line-cap': 'round', visibility: show(!replaying) },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': 3,
      'line-opacity': 0.7,
      'line-dasharray': [0.5, 2],
    },
  });
  instance.addLayer({
    id: 'board-pins',
    type: 'circle',
    source: 'board',
    filter: ['==', ['geometry-type'], 'Point'],
    layout: { visibility: show(!replaying) },
    paint: {
      'circle-radius': 5,
      'circle-color': PALETTE.sheet,
      'circle-stroke-color': PALETTE.ink,
      'circle-stroke-width': 3,
    },
  });
  instance.addLayer({
    id: 'replay-routes',
    type: 'line',
    source: 'replay',
    filter: ['==', ['get', 'kind'], 'route'],
    layout: { 'line-join': 'round', 'line-cap': 'round', visibility: show(replaying) },
    paint: { 'line-color': ['get', 'color'], 'line-width': 6, 'line-opacity': 1 },
  });
  instance.addLayer({
    id: 'replay-pins',
    type: 'circle',
    source: 'replay',
    filter: ['==', ['get', 'kind'], 'pin'],
    layout: { visibility: show(replaying) },
    paint: {
      'circle-radius': 6,
      'circle-color': PALETTE.sheet,
      'circle-stroke-color': PALETTE.ink,
      'circle-stroke-width': 3.5,
    },
  });
  instance.addLayer({
    id: 'replay-head',
    type: 'circle',
    source: 'replay',
    filter: ['==', ['get', 'kind'], 'head'],
    layout: { visibility: show(replaying) },
    paint: {
      'circle-radius': 9,
      'circle-color': ['get', 'color'],
      'circle-stroke-color': PALETTE.ink,
      'circle-stroke-width': 4,
    },
  });
}
