import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_METERS, haversineMeters } from './haversine';

const oldTownSquare = { lat: 50.0875, lng: 14.4213 }; // Prague
const charlesBridge = { lat: 50.0865, lng: 14.4114 }; // Prague

describe('haversineMeters', () => {
  it('is zero for the same point', () => {
    expect(haversineMeters(oldTownSquare, oldTownSquare)).toBe(0);
  });

  it('is symmetric', () => {
    expect(haversineMeters(oldTownSquare, charlesBridge)).toBeCloseTo(
      haversineMeters(charlesBridge, oldTownSquare),
      9,
    );
  });

  it('measures a short walk in Prague (~715 m)', () => {
    expect(haversineMeters(oldTownSquare, charlesBridge)).toBeGreaterThan(700);
    expect(haversineMeters(oldTownSquare, charlesBridge)).toBeLessThan(730);
  });

  it('gives a quarter of the circumference from equator to pole', () => {
    const d = haversineMeters({ lat: 0, lng: 0 }, { lat: 90, lng: 0 });
    expect(d).toBeCloseTo((Math.PI / 2) * EARTH_RADIUS_METERS, 3);
  });

  it('handles antipodal points', () => {
    const d = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
    expect(d).toBeCloseTo(Math.PI * EARTH_RADIUS_METERS, 3);
  });
});
