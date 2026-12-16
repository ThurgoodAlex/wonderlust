import { describe, expect, it } from 'vitest';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  cardPages,
  layoutCard,
  truncate,
  wrap,
  type DrawOp,
  type Font,
  type Measure,
} from './layout';
import type { CardDay, CardModel, CardStop } from './model';
import { cardFileName } from './render';

/** Every character is 0.55 em wide: close enough to a real font to test fitting. */
const measure: Measure = (text, font) => text.length * font.size * 0.55;
const font: Font = { size: 20 };

function cardStop(number: number, extra: Partial<CardStop> = {}): CardStop {
  return {
    number,
    time: '10am–11:30am',
    name: `Stop ${number}`,
    kind: 'museum · Staré Město',
    about: '',
    meal: null,
    why: `Picked because: a museum (+1.5), matches your interest in art (+2), well known (+0.8); open until 6pm on Tuesday (fits); ${number} min walk from Stop ${number - 1}.`,
    note: '',
    lat: 50.08 + number * 0.002,
    lng: 14.42 + (number % 3) * 0.003,
    ...extra,
  };
}

function day(dayIndex: number, stops: number): CardDay {
  return {
    dayIndex,
    date: 'Tuesday, Sep 14',
    color: '#00a161',
    area: 'Staré Město',
    ride: null,
    walkMinutes: 54,
    busyMinutes: 400,
    stops: Array.from({ length: stops }, (_, i) => cardStop(i + 1)),
  };
}

function model(days: CardDay[], extra: Partial<CardModel> = {}): CardModel {
  return {
    title: 'Prague, 3 days',
    city: 'Prague',
    route: '',
    dates: 'Sep 14 – 16, 2027',
    days,
    totalStops: days.reduce((n, d) => n + d.stops.length, 0),
    totalWalkMinutes: 160,
    attribution: '© OpenStreetMap contributors',
    demo: false,
    ...extra,
  };
}

function texts(ops: readonly DrawOp[]): Extract<DrawOp, { kind: 'text' }>[] {
  return ops.flatMap((op) =>
    op.kind === 'text' ? [op] : op.kind === 'group' ? texts(op.ops) : [],
  );
}

function allText(ops: readonly DrawOp[]): string {
  return texts(ops)
    .map((t) => t.text)
    .join('\n');
}

/** Text stays inside the card, whatever its alignment. */
function expectInside(ops: readonly DrawOp[]) {
  for (const t of texts(ops)) {
    const width = measure(t.text, t.font);
    const left = t.align === 'center' ? t.x - width / 2 : t.align === 'right' ? t.x - width : t.x;
    expect(left, t.text).toBeGreaterThanOrEqual(0);
    expect(left + width, t.text).toBeLessThanOrEqual(CARD_WIDTH);
    expect(t.y, t.text).toBeGreaterThanOrEqual(0);
    expect(t.y + t.font.size, t.text).toBeLessThanOrEqual(CARD_HEIGHT);
  }
}

describe('cardPages', () => {
  it('is a cover then one card per day', () => {
    expect(cardPages(model([day(0, 2), day(1, 3)]))).toEqual([
      { kind: 'cover' },
      { kind: 'day', dayIndex: 0 },
      { kind: 'day', dayIndex: 1 },
    ]);
  });
});

describe('layoutCard', () => {
  it('puts every stop of a normal day on its card, with its why', () => {
    const trip = model([day(0, 6)]);
    const card = layoutCard(trip, { kind: 'day', dayIndex: 0 }, measure);
    const text = allText(card.ops);
    for (const s of trip.days[0]?.stops ?? []) expect(text).toContain(s.name);
    expect(text).toContain('Picked because: a museum (+1.5)');
    expect(text).toContain('Day 1');
    expect(text).not.toContain('more stop');
    expectInside(card.ops);
  });

  it('shrinks a long day to fit, and says how many stops it left off if it must', () => {
    const full = layoutCard(model([day(0, 10)]), { kind: 'day', dayIndex: 0 }, measure);
    expect(allText(full.ops)).toContain('Stop 10');
    expectInside(full.ops);

    const crowded = layoutCard(model([day(0, 30)]), { kind: 'day', dayIndex: 0 }, measure);
    expect(allText(crowded.ops)).toMatch(/\+ \d+ more stops in the app/);
    expectInside(crowded.ops);
  });

  it("shows the user's notes and meal labels", () => {
    const d = {
      ...day(0, 2),
      stops: [cardStop(1, { note: 'Rooftop!' }), cardStop(2, { meal: 'Lunch' })],
    };
    const text = allText(layoutCard(model([d]), { kind: 'day', dayIndex: 0 }, measure).ops);
    expect(text).toContain('✎ Rooftop!');
    expect(text).toContain('LUNCH · MUSEUM · STARÉ MĚSTO');
  });

  it('lists every day on the cover with its highlights, not its meals', () => {
    const d = {
      ...day(1, 2),
      stops: [cardStop(1), cardStop(2, { meal: 'Dinner', name: 'Lokál' })],
    };
    const card = layoutCard(model([day(0, 3), d]), { kind: 'cover' }, measure);
    const text = allText(card.ops);
    expect(text).toContain('Prague, 3 days');
    expect(text).toContain('Sep 14 – 16, 2027');
    expect(text).toContain('Day 2 · Tuesday, Sep 14 · Staré Město');
    expect(text).toContain('Stop 1 · Stop 2 · Stop 3');
    expect(text).not.toContain('Lokál');
    expectInside(card.ops);
  });

  it('names the route on the cover and the ride on a travel day', () => {
    const travel = { ...day(1, 2), ride: 'Train to Vienna, 11am–3:15pm' };
    const trip = model([day(0, 3), travel], {
      title: 'Prague to Vienna, 3 days',
      route: 'Prague → Vienna',
    });
    const cover = allText(layoutCard(trip, { kind: 'cover' }, measure).ops);
    expect(cover).toContain('Prague → Vienna');
    expect(cover).toContain('Train to Vienna, 11am–3:15pm · Stop 1');
    const page = allText(layoutCard(trip, { kind: 'day', dayIndex: 1 }, measure).ops);
    expect(page).toContain('Train to Vienna, 11am–3:15pm');
  });

  it('fits a seven-day cover and a very long title', () => {
    const days = Array.from({ length: 7 }, (_, i) => day(i, 8));
    const title = 'A very long trip title that goes on and on about Prague and its many bridges';
    const card = layoutCard(model(days, { title }), { kind: 'cover' }, measure);
    expect(allText(card.ops)).toContain('Day 7');
    expectInside(card.ops);
  });

  it('credits OpenStreetMap on every card', () => {
    const trip = model([day(0, 3), day(1, 0)]);
    for (const page of cardPages(trip)) {
      expect(allText(layoutCard(trip, page, measure).ops)).toContain(
        'Places: © OpenStreetMap contributors',
      );
    }
  });

  it('stamps demo-pack cards as fictional', () => {
    const trip = model([day(0, 3)], { demo: true });
    for (const page of cardPages(trip)) {
      expect(allText(layoutCard(trip, page, measure).ops)).toContain('FICTIONAL PLACES');
    }
    expect(allText(layoutCard(model([day(0, 3)]), { kind: 'cover' }, measure).ops)).not.toContain(
      'FICTIONAL',
    );
  });

  it('copes with a day with no stops or no coordinates', () => {
    const empty = layoutCard(model([day(0, 0)]), { kind: 'day', dayIndex: 0 }, measure);
    expect(allText(empty.ops)).toContain('Nothing open fit this day.');
    const unplaced = { ...day(0, 1), stops: [cardStop(1, { lat: null, lng: null })] };
    const card = layoutCard(model([unplaced]), { kind: 'day', dayIndex: 0 }, measure);
    expect(allText(card.ops)).toContain('Stop 1');
  });
});

describe('wrap and truncate', () => {
  // 10 px per character, so widths are exact.
  const measure: Measure = (text) => text.length * 10;

  it('wraps words into lines that fit', () => {
    const lines = wrap('one two three four five six', font, 100, 5, measure);
    expect(lines).toEqual(['one two', 'three four', 'five six']);
  });

  it('cuts the last line with an ellipsis when there is more', () => {
    const lines = wrap('one two three four five six', font, 100, 2, measure);
    expect(lines).toEqual(['one two', 'three…']);
  });

  it('truncates only what is too wide', () => {
    expect(truncate('short', font, 1000, measure)).toBe('short');
    expect(truncate('a much longer line', font, 110, measure)).toBe('a much…');
    expect(truncate('unbreakable', font, 60, measure)).toBe('unbre…');
  });
});

describe('cardFileName', () => {
  it('makes a plain file name', () => {
    expect(cardFileName('Praha: Staré Město!', 'day 2')).toBe('praha-stare-mesto-day-2.png');
    expect(cardFileName('', '')).toBe('trip-card.png');
  });
});
