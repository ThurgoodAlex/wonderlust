import { haversineMeters, type LatLng } from '@wonderlust/engine';
import type { Trip } from './trip';

/** What the app calls the lodging when the traveler hasn't named it. */
export const UNNAMED_LODGING = 'Where you’re staying';

/** The lodging being set for one city, kept while the traveler moves the map to place it. */
export interface LodgingDraft {
  readonly leg: number;
  readonly name: string;
  readonly point: LatLng | null;
}

export function lodgingDraft(trip: Trip, leg: number): LodgingDraft {
  const lodging = trip.legs[leg]?.lodging ?? null;
  return {
    leg,
    name: lodging?.name ?? '',
    point: lodging && { lat: lodging.lat, lng: lodging.lng },
  };
}

/** A lodging further than this from the city's centre is probably a typo or the wrong city. */
export const MAX_LODGING_KM = 40;

const NUMBER = String.raw`(-?\d{1,3}(?:\.\d+)?)`;

/**
 * Coordinates in what the traveler pasted: a map app's share link (Google Maps, Apple Maps,
 * OpenStreetMap) or plain `50.087, 14.421`. Null when there are none. A Google place link gives
 * the place itself (`!3d…!4d…`), not where the map was looking (`@…`).
 */
export function parseLocation(text: string): LatLng | null {
  let input = text.trim();
  try {
    input = decodeURIComponent(input);
  } catch {
    // Not URL-encoded; use as typed.
  }
  const patterns: RegExp[] = [
    new RegExp(String.raw`!3d${NUMBER}!4d${NUMBER}`),
    new RegExp(String.raw`mlat=${NUMBER}&mlon=${NUMBER}`),
    new RegExp(String.raw`[?&](?:q|query|ll|sll|daddr|center|destination)=${NUMBER},\s*${NUMBER}`),
    new RegExp(String.raw`#map=\d+(?:\.\d+)?/${NUMBER}/${NUMBER}`),
    new RegExp(String.raw`@${NUMBER},${NUMBER}`),
    new RegExp(String.raw`^${NUMBER}°?\s*[NS]?\s*[,;\s]\s*${NUMBER}°?\s*[EW]?$`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(input);
    if (!match) continue;
    const lat = Number(match[1]);
    const lng = Number(match[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }
  return null;
}

/** Whether a point is close enough to a city (centre as `[lng, lat]`) to be lodging there. */
export function inCity(point: LatLng, center: readonly [number, number]): boolean {
  return haversineMeters(point, { lat: center[1], lng: center[0] }) <= MAX_LODGING_KM * 1000;
}

/** How long the way from the lodging takes, e.g. `8 min walk` or `about 20 min by tram or taxi`. */
export function homeLegLabel(leg: { minutes: number; mode: 'walk' | 'transit' }): string {
  const minutes = Math.max(1, Math.round(leg.minutes));
  if (leg.mode === 'walk') return `${minutes} min walk`;
  return `about ${Math.round(minutes / 5) * 5 || 5} min by tram, metro or taxi`;
}
