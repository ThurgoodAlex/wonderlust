import { describe, expect, it } from 'vitest';
import {
  inferPreferences,
  SAMPLE_PROFILES,
  sampleRequest,
  centralMustSees,
  type SampleProfile,
} from './samples';

function profile(id: string): SampleProfile {
  const found = SAMPLE_PROFILES.find((p) => p.id === id);
  if (!found) throw new Error(`no profile ${id}`);
  return found;
}

describe('sampleRequest', () => {
  it('asks for one normal day on the trip’s first weekday, without the excluded places', () => {
    // 2027-09-14 is a Tuesday: weekday 1 with Monday = 0.
    const request = sampleRequest(profile('outdoors'), '2027-09-14', [4, 9]);
    expect(request).toMatchObject({ days: 1, firstWeekday: 1, exclude: [4, 9] });
    expect(request.preferences.pace).toBe('normal');
    expect(request.preferences.interests).toEqual({ parks: 3, viewpoints: 3 });
  });
});

describe('the big sights sample', () => {
  // Old town cluster around (50.087, 14.42); one far out.
  const mustSees = [
    { place: 1, lat: 50.087, lng: 14.42 },
    { place: 2, lat: 50.0865, lng: 14.4115 },
    { place: 3, lat: 50.0875, lng: 14.421 },
    { place: 4, lat: 50.089, lng: 14.425 },
    { place: 5, lat: 50.083, lng: 14.415 },
    { place: 6, lat: 50.064, lng: 14.418 },
  ];

  it('is built around the most central must-sees, up to four', () => {
    const picks = centralMustSees(mustSees);
    expect(picks).toHaveLength(4);
    expect(picks).not.toContain(6);
    expect(sampleRequest(profile('sights'), '2027-09-14', [], mustSees).mustInclude).toEqual(picks);
  });

  it('leaves out excluded must-sees, and other profiles ignore them', () => {
    expect(
      sampleRequest(profile('sights'), '2027-09-14', [1, 3], mustSees).mustInclude,
    ).not.toContain(1);
    expect(
      sampleRequest(profile('outdoors'), '2027-09-14', [], mustSees).mustInclude,
    ).toBeUndefined();
    expect(centralMustSees([])).toEqual([]);
  });
});

describe('inferPreferences', () => {
  it('takes the profile’s interests when one sample is liked', () => {
    const prefs = inferPreferences([profile('outdoors')]);
    expect(prefs.interests).toEqual({ parks: 3, viewpoints: 3 });
    expect(prefs.pace).toBe('normal');
  });

  it('keeps the highest weight across liked samples', () => {
    const prefs = inferPreferences([profile('sights'), profile('outdoors')]);
    expect(prefs.interests).toEqual({ history: 3, museums: 3, viewpoints: 3, parks: 3 });
  });

  it('goes off the beaten path only without the big sights', () => {
    expect(inferPreferences([profile('slow')]).offBeatenPath).toBe(true);
    expect(inferPreferences([profile('slow'), profile('sights')]).offBeatenPath).toBe(false);
  });

  it('avoids chains if any liked sample does', () => {
    expect(inferPreferences([profile('outdoors')]).noChains).toBe(false);
    expect(inferPreferences([profile('outdoors'), profile('evening')]).noChains).toBe(true);
  });

  it('plans a bit of everything when nothing is liked', () => {
    const prefs = inferPreferences([]);
    expect(Object.values(prefs.interests).every((w) => w === 1)).toBe(true);
    expect(prefs.offBeatenPath).toBe(false);
  });
});
