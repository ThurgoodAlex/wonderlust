import { describe, expect, it } from 'vitest';
import { homeLegLabel, inCity, parseLocation } from './lodging';

describe('parseLocation', () => {
  it('reads plain coordinates', () => {
    expect(parseLocation('50.0875, 14.4213')).toEqual({ lat: 50.0875, lng: 14.4213 });
    expect(parseLocation('50.0875 14.4213')).toEqual({ lat: 50.0875, lng: 14.4213 });
    expect(parseLocation('40.7484° N, -73.9857° W')).toEqual({ lat: 40.7484, lng: -73.9857 });
  });

  it('takes the place, not the view, from a Google Maps place link', () => {
    const link =
      'https://www.google.com/maps/place/Somewhere/@50.08,14.41,17z/data=!3m1!4b1!4m9!3m8!1s0x0:0x0!8m2!3d50.0871!4d14.4202';
    expect(parseLocation(link)).toEqual({ lat: 50.0871, lng: 14.4202 });
    expect(parseLocation('https://www.google.com/maps/@48.2082,16.3738,15z')).toEqual({
      lat: 48.2082,
      lng: 16.3738,
    });
  });

  it('reads Apple Maps and OpenStreetMap links', () => {
    expect(parseLocation('https://maps.apple.com/?ll=47.8095,13.055&q=Pin')).toEqual({
      lat: 47.8095,
      lng: 13.055,
    });
    expect(
      parseLocation('https://www.openstreetmap.org/?mlat=48.137&mlon=11.575#map=17/48.137/11.575'),
    ).toEqual({
      lat: 48.137,
      lng: 11.575,
    });
    expect(parseLocation('https://www.openstreetmap.org/#map=18/48.1371/11.5754')).toEqual({
      lat: 48.1371,
      lng: 11.5754,
    });
    expect(parseLocation('https://www.google.com/maps/search/?api=1&query=50.1%2C14.4')).toEqual({
      lat: 50.1,
      lng: 14.4,
    });
  });

  it('finds nothing in a name or an address', () => {
    expect(parseLocation('Hotel Josef')).toBeNull();
    expect(parseLocation('Rybná 20, 110 00 Praha 1')).toBeNull();
    expect(parseLocation('95, 200')).toBeNull();
  });
});

describe('inCity', () => {
  it('accepts a lodging in the city and refuses one in another country', () => {
    const prague: [number, number] = [14.42, 50.08];
    expect(inCity({ lat: 50.1, lng: 14.45 }, prague)).toBe(true);
    expect(inCity({ lat: 48.2, lng: 16.37 }, prague)).toBe(false);
  });
});

describe('homeLegLabel', () => {
  it('says how long the way is, rounding rides since they are estimates', () => {
    expect(homeLegLabel({ minutes: 7.6, mode: 'walk' })).toBe('8 min walk');
    expect(homeLegLabel({ minutes: 22, mode: 'transit' })).toBe(
      'about 20 min by tram, metro or taxi',
    );
  });
});
