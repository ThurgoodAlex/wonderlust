import { describe, expect, it } from 'vitest';
import { h } from '../testing/fixtures';
import { PACES } from '../solver/rules';
import {
  estimateRideMinutes,
  NO_STOPS,
  rideTimes,
  TRANSFER_BUFFER_MINUTES,
  travelDayWindows,
  travelHalves,
  type TransferTimes,
} from './travel';

const PRAGUE = { lat: 50.0831, lng: 14.4353 };
const VIENNA = { lat: 48.1852, lng: 16.3781 };
const SALZBURG = { lat: 47.8128, lng: 13.0456 };
const MUNICH = { lat: 48.1402, lng: 11.56 };

const train = (t: Partial<TransferTimes> = {}): TransferTimes => ({
  mode: 'train',
  depart: null,
  arrive: null,
  morning: null,
  evening: null,
  ...t,
});

describe('estimateRideMinutes', () => {
  it('estimates a train from straight-line distance, rounded to 5 minutes', () => {
    // About 250 km: 30 + 0.9 × 250 ≈ 255 min.
    const minutes = estimateRideMinutes('train', PRAGUE, VIENNA);
    expect(minutes % 5).toBe(0);
    expect(minutes).toBeGreaterThan(230);
    expect(minutes).toBeLessThan(270);
  });

  it('gives flights a fixed overhead and a fast cruise', () => {
    const minutes = estimateRideMinutes('flight', PRAGUE, VIENNA);
    expect(minutes).toBeGreaterThan(140);
    expect(minutes).toBeLessThan(150);
  });
});

describe('rideTimes', () => {
  it('departs at 11:00 by default and arrives after the estimate', () => {
    const times = rideTimes(train(), PRAGUE, VIENNA);
    expect(times.depart).toBe(h(11));
    expect(times.estimated).toBe(true);
    expect(times.arrive - times.depart).toBe(estimateRideMinutes('train', PRAGUE, VIENNA));
  });

  it('uses typed times as they are', () => {
    const times = rideTimes(train({ depart: h(9, 12), arrive: h(13, 10) }), PRAGUE, VIENNA);
    expect(times).toMatchObject({
      depart: h(9, 12),
      arrive: h(13, 10),
      ride: 238,
      estimated: false,
    });
  });

  it('works back from a typed arrival', () => {
    const times = rideTimes(train({ arrive: h(15) }), SALZBURG, MUNICH);
    expect(times.arrive).toBe(h(15));
    expect(times.depart).toBe(h(15) - estimateRideMinutes('train', SALZBURG, MUNICH));
  });

  it('reads an arrival before the departure as overnight', () => {
    const times = rideTimes(train({ depart: h(22), arrive: h(7) }), PRAGUE, VIENNA);
    expect(times.overnight).toBe(true);
    expect(times.ride).toBe(h(9));
  });
});

describe('travelHalves', () => {
  it('plans both halves of a short ride', () => {
    const times = rideTimes(train(), SALZBURG, MUNICH);
    expect(travelHalves(train(), times)).toEqual({ morning: true, evening: true });
  });

  it('plans only the arrival of a 3 to 6 hour ride', () => {
    const times = rideTimes(train(), PRAGUE, VIENNA);
    expect(travelHalves(train(), times)).toEqual({ morning: false, evening: true });
  });

  it('plans nothing for a long, late or overnight ride', () => {
    const long = train({ depart: h(8), arrive: h(15) });
    expect(travelHalves(long, rideTimes(long, PRAGUE, VIENNA))).toEqual({
      morning: false,
      evening: false,
    });
    const late = train({ depart: h(18), arrive: h(20, 30) });
    expect(travelHalves(late, rideTimes(late, SALZBURG, MUNICH)).evening).toBe(false);
    const night = train({ depart: h(22), arrive: h(7) });
    expect(travelHalves(night, rideTimes(night, PRAGUE, VIENNA))).toEqual({
      morning: false,
      evening: false,
    });
  });

  it('lets the traveler add or clear a half', () => {
    const t = train({ morning: true, evening: false });
    expect(travelHalves(t, rideTimes(t, PRAGUE, VIENNA))).toEqual({
      morning: true,
      evening: false,
    });
  });
});

describe('travelDayWindows', () => {
  const pace = PACES.normal;

  it('ends the morning at the departure station and starts the arrival at the other', () => {
    const t = train({ depart: h(12), arrive: h(14) });
    const times = rideTimes(t, SALZBURG, MUNICH);
    const { morning, evening } = travelDayWindows(
      times,
      travelHalves(t, times),
      pace,
      SALZBURG,
      MUNICH,
    );
    expect(morning).toEqual({ dayEnd: h(12) - TRANSFER_BUFFER_MINUTES, endAt: SALZBURG });
    expect(evening).toEqual({
      dayStart: h(14) + TRANSFER_BUFFER_MINUTES,
      startAt: MUNICH,
      maxStops: Math.ceil(pace.maxStops / 2),
    });
  });

  it('starts the arrival at the lodging once the bags are dropped there', () => {
    const t = train({ depart: h(12), arrive: h(14) });
    const times = rideTimes(t, SALZBURG, MUNICH);
    const lodging = { lat: MUNICH.lat + 0.01, lng: MUNICH.lng };
    const { evening } = travelDayWindows(times, travelHalves(t, times), pace, SALZBURG, MUNICH, {
      at: lodging,
      minutes: 20,
    });
    // No startAt: the day leaves from the lodging, as every day there does.
    expect(evening).toEqual({
      dayStart: h(14) + 20 + TRANSFER_BUFFER_MINUTES,
      maxStops: Math.ceil(pace.maxStops / 2),
    });
  });

  it('gives a half that is off no stops and no meals', () => {
    const t = train({ depart: h(8), arrive: h(15) });
    const times = rideTimes(t, PRAGUE, VIENNA);
    const { morning, evening } = travelDayWindows(
      times,
      travelHalves(t, times),
      pace,
      PRAGUE,
      VIENNA,
    );
    expect(morning).toEqual(NO_STOPS);
    expect(evening).toEqual(NO_STOPS);
  });
});
