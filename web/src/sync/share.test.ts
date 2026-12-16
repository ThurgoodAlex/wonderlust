import { describe, expect, it } from 'vitest';
import { newTrip } from '../plan/trip';
import {
  forkTrip,
  loadShared,
  parseSnapshot,
  shareIdFrom,
  shareUrl,
  ShareGoneError,
} from './share';

const ID = 'abcdefghijklmnopqrstuv';
const trip = {
  ...newTrip('prague', 'owner-trip', new Date('2027-09-01T10:00:00Z')),
  title: 'Prague',
};
const snapshot = {
  format: 'wonderlust-share',
  version: 1,
  shareId: ID,
  sharedAt: '2026-12-15T10:00:00.000Z',
  trip,
};

describe('share links', () => {
  it('round-trips a share id through the app URL', () => {
    const url = new URL(shareUrl('https://app.example', ID));
    expect(shareIdFrom(url.search)).toBe(ID);
    expect(shareIdFrom('?s=../../etc')).toBeNull();
    expect(shareIdFrom('')).toBeNull();
  });

  it('accepts a snapshot and upgrades its trip', () => {
    const older: Record<string, unknown> = { ...trip };
    delete older.forkedFrom;
    const parsed = parseSnapshot({ ...snapshot, trip: older });
    expect(parsed?.trip.title).toBe('Prague');
    expect(parsed?.trip.forkedFrom).toBeNull();
  });

  it('rejects anything that is not a snapshot', () => {
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot({ ...snapshot, version: 2 })).toBeNull();
    expect(parseSnapshot({ ...snapshot, trip: { ...trip, legs: [] } })).toBeNull();
    const badLeg = { ...trip.legs[0], days: '3' };
    expect(parseSnapshot({ ...snapshot, trip: { ...trip, legs: [badLeg] } })).toBeNull();
    expect(parseSnapshot({ ...snapshot, trip: { ...trip, schemaVersion: 3 } })).toBeNull();
  });

  it('opens a one-city snapshot shared before multi-city trips', () => {
    const rest: Record<string, unknown> = { ...trip };
    delete rest.legs;
    delete rest.transfers;
    delete rest.schemaVersion;
    const old = { ...rest, ...trip.legs[0] };
    const parsed = parseSnapshot({ ...snapshot, trip: old });
    expect(parsed?.trip.legs).toEqual(trip.legs);
    expect(parsed?.trip.transfers).toEqual([]);
  });

  it('forks into a new trip that remembers its link', () => {
    const now = new Date('2026-12-16T09:00:00Z');
    const mine = forkTrip({ shareId: ID, sharedAt: snapshot.sharedAt, trip }, 'my-id', now);
    expect(mine).toMatchObject({
      id: 'my-id',
      title: 'Prague',
      forkedFrom: ID,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
  });

  it('loads a snapshot, and reports a revoked one as gone', async () => {
    const ok = (async () => Response.json(snapshot)) as unknown as typeof fetch;
    expect((await loadShared(ID, ok)).trip.title).toBe('Prague');
    const gone = (async () => new Response('', { status: 403 })) as unknown as typeof fetch;
    await expect(loadShared(ID, gone)).rejects.toBeInstanceOf(ShareGoneError);
  });
});
