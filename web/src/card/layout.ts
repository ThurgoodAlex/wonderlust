import { PALETTE } from '../theme';
import { dayTextColor } from '../components/dayColors';
import type { CardDay, CardModel, CardStop } from './model';

/**
 * Trip card layout (PRD US-017): turns a card model into plain drawing operations. Pure,
 * so it is unit-tested with a fake text measure; `render.ts` draws the operations on a canvas.
 */

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const MARGIN = 72;
const RIGHT = CARD_WIDTH - MARGIN;
const FOOTER_TOP = CARD_HEIGHT - 128;

export const INK = PALETTE.ink;
const MUTED = PALETTE.muted;
const PANEL = PALETTE.panel;
const SHEET = PALETTE.sheet;
const PLATE = PALETTE.plate;
const PLATE_TEXT = '#a6a9ac';
const STAMP = PALETTE.alert;
/** The dark band across the top of every card, like the app's top bar. */
const BAND_HEIGHT = 330;

/** Cards use the app's one typeface; only size and weight vary. */
export interface Font {
  readonly size: number;
  readonly weight?: 400 | 600 | 800;
}

/** Width of `text` in pixels when drawn in `font`. */
export type Measure = (text: string, font: Font) => number;

export type DrawOp =
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly fill: string;
      readonly stroke?: string;
    }
  | {
      readonly kind: 'text';
      readonly x: number;
      /** Top of the line. */
      readonly y: number;
      readonly text: string;
      readonly font: Font;
      readonly color: string;
      readonly align?: 'left' | 'center' | 'right';
    }
  | {
      readonly kind: 'circle';
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly fill: string;
      readonly stroke?: string;
      readonly strokeWidth?: number;
    }
  | {
      readonly kind: 'path';
      readonly points: readonly (readonly [number, number])[];
      readonly color: string;
      readonly width: number;
      readonly dash?: readonly number[];
    }
  | {
      /** Children drawn rotated by `rotate` radians around (cx, cy), like a sheet stuck on. */
      readonly kind: 'group';
      readonly cx: number;
      readonly cy: number;
      readonly rotate: number;
      readonly ops: readonly DrawOp[];
    };

export interface Card {
  readonly width: number;
  readonly height: number;
  readonly background: string;
  readonly ops: readonly DrawOp[];
}

export type CardPage = { readonly kind: 'cover' } | { readonly kind: 'day'; dayIndex: number };

export function cardPages(model: CardModel): CardPage[] {
  return [
    { kind: 'cover' },
    ...model.days.map((d): CardPage => ({ kind: 'day', dayIndex: d.dayIndex })),
  ];
}

export function layoutCard(model: CardModel, page: CardPage, measure: Measure): Card {
  if (page.kind === 'cover') return layoutCover(model, measure);
  const day = model.days.find((d) => d.dayIndex === page.dayIndex);
  if (!day) throw new Error(`The trip has no day ${page.dayIndex + 1}`);
  return layoutDay(model, day, measure);
}

/** The cover: title and dates on the dark band, every day's line, and each day's highlights. */
export function layoutCover(model: CardModel, measure: Measure): Card {
  const ops: DrawOp[] = [band()];
  ops.push(label('TRIP CARD', MARGIN, MARGIN, PLATE_TEXT));

  const titleFont = fitFont(model.title, { size: 96, weight: 800 }, measure, 60);
  const titleLines = wrap(model.title, titleFont, RIGHT - MARGIN, 2, measure);
  let y = MARGIN + 44;
  for (const line of titleLines) {
    ops.push(text(line, MARGIN, y, titleFont, SHEET));
    y += titleFont.size * 1.02;
  }
  y += 16;
  // A route of cities goes with the dates: `Sep 6 – 17, 2027 · Prague → Vienna → Munich`.
  const datesFont: Font = { size: 34, weight: 600 };
  const dates = model.route ? `${model.dates} · ${model.route}` : model.dates;
  ops.push(
    text(truncate(dates, datesFont, RIGHT - MARGIN, measure), MARGIN, y, datesFont, PLATE_TEXT),
  );
  y = Math.max(y + 34, BAND_HEIGHT) + 36;
  const stats = [
    plural(model.days.length, 'day'),
    plural(model.totalStops, 'stop'),
    `${duration(model.totalWalkMinutes)} on foot`,
  ].join(' · ');
  ops.push(text(stats.toUpperCase(), MARGIN, y, { size: 22, weight: 800 }, MUTED));
  y += 52;

  // Day list from the footer up, so the route sketch gets whatever height is left.
  const rowHeight = model.days.length > 5 ? 64 : 80;
  const listTop = FOOTER_TOP - 24 - model.days.length * rowHeight;
  const sketchBox = { x: MARGIN, y, w: RIGHT - MARGIN, h: Math.max(listTop - 32 - y, 120) };
  ops.push(...sketch(model.days, sketchBox));

  model.days.forEach((day, i) => {
    const rowY = listTop + i * rowHeight;
    ops.push(...badge(day, MARGIN + 20, rowY + 18, 20));
    const heading = [`Day ${day.dayIndex + 1}`, day.date, day.area].filter(Boolean).join(' · ');
    const headFont: Font = { size: rowHeight > 64 ? 27 : 24, weight: 800 };
    ops.push(
      text(
        truncate(heading, headFont, RIGHT - MARGIN - 56, measure),
        MARGIN + 56,
        rowY,
        headFont,
        INK,
      ),
    );
    const highlights = day.stops.filter((s) => !s.meal).map((s) => s.name);
    const highFont: Font = { size: rowHeight > 64 ? 23 : 20 };
    const line = [day.ride, ...highlights].filter(Boolean).join(' · ') || 'A free day';
    ops.push(
      text(
        truncate(line, highFont, RIGHT - MARGIN - 56, measure),
        MARGIN + 56,
        rowY + headFont.size + 8,
        highFont,
        MUTED,
      ),
    );
  });

  ops.push(...footer(model, measure, `${model.city} · ${model.dates}`));
  if (model.demo) ops.push(demoStamp(RIGHT - 210, sketchBox.y + 80));
  return { width: CARD_WIDTH, height: CARD_HEIGHT, background: PANEL, ops };
}

/** One day: its line on the band, then every stop as a station with its time and why. */
export function layoutDay(model: CardModel, day: CardDay, measure: Measure): Card {
  const ops: DrawOp[] = [band()];
  const sketchSize = 300;
  const sketchX = RIGHT - sketchSize;
  const headerWidth = sketchX - 40 - MARGIN;

  ops.push(label(model.title.toUpperCase(), MARGIN, MARGIN, PLATE_TEXT, headerWidth, measure));
  ops.push(...badge(day, MARGIN + 48, MARGIN + 106, 48));
  ops.push(
    text(`Day ${day.dayIndex + 1}`, MARGIN + 116, MARGIN + 52, { size: 100, weight: 800 }, SHEET),
  );
  const dateFont: Font = { size: 32, weight: 600 };
  ops.push(
    text(truncate(day.date, dateFont, headerWidth, measure), MARGIN, MARGIN + 182, dateFont, SHEET),
  );
  // A travel day says its ride where other days say their area.
  const under = day.ride ?? (day.area ? `around ${day.area}` : '');
  if (under) {
    const areaFont: Font = { size: 26, ...(day.ride ? { weight: 800 } : {}) };
    ops.push(
      text(
        truncate(under, areaFont, headerWidth, measure),
        MARGIN,
        MARGIN + 224,
        areaFont,
        PLATE_TEXT,
      ),
    );
  }
  ops.push(...sketch([day], { x: sketchX, y: 30, w: sketchSize, h: sketchSize - 30 }));
  if (model.demo) ops.push(demoStamp(sketchX + sketchSize / 2, MARGIN + sketchSize / 2));

  const listTop = BAND_HEIGHT + 40;
  const listBottom = FOOTER_TOP - 24;
  if (day.stops.length === 0) {
    ops.push(text('Nothing open fit this day.', MARGIN, listTop, { size: 30 }, MUTED));
  } else {
    ops.push(...stopList(day, listTop, listBottom - listTop, measure));
  }

  const stats = [
    plural(day.stops.length, 'stop'),
    `${duration(day.walkMinutes)} on foot`,
    `${duration(day.busyMinutes)} out`,
  ].join(' · ');
  ops.push(...footer(model, measure, stats));
  return { width: CARD_WIDTH, height: CARD_HEIGHT, background: PANEL, ops };
}

interface StopFit {
  readonly scale: number;
  readonly whyLines: number;
  /** No category line: for crowded days. */
  readonly compact: boolean;
}

/** Text sizes tried in order until every stop fits; the last one drops stops that don't. */
const STOP_FITS: readonly StopFit[] = [
  { scale: 1, whyLines: 3, compact: false },
  { scale: 1, whyLines: 2, compact: false },
  { scale: 0.9, whyLines: 2, compact: false },
  { scale: 0.82, whyLines: 2, compact: false },
  { scale: 0.9, whyLines: 2, compact: true },
  { scale: 0.8, whyLines: 2, compact: true },
  { scale: 0.82, whyLines: 1, compact: false },
  { scale: 0.8, whyLines: 1, compact: true },
  { scale: 0.7, whyLines: 1, compact: true },
];

function stopList(day: CardDay, top: number, height: number, measure: Measure): DrawOp[] {
  for (const fit of STOP_FITS) {
    const blocks = day.stops.map((s) => stopBlock(s, day.color, fit, measure));
    if (sum(blocks.map((b) => b.height)) <= height) {
      return withLine(
        place(fillSpareRoom(day, blocks, fit, height, measure), top, height),
        day,
        fit,
      );
    }
  }
  const last = STOP_FITS[STOP_FITS.length - 1] ?? { scale: 0.7, whyLines: 1, compact: true };
  const blocks = day.stops.map((s) => stopBlock(s, day.color, last, measure));
  const moreHeight = 40;
  const kept: StopBlock[] = [];
  let used = 0;
  for (const block of blocks) {
    if (used + block.height > height - moreHeight) break;
    kept.push(block);
    used += block.height;
  }
  const more = day.stops.length - kept.length;
  return [
    ...withLine(place(kept, top), day, last),
    text(
      `+ ${plural(more, 'more stop')} in the app`,
      MARGIN + 64,
      top + used,
      { size: 24, weight: 600 },
      MUTED,
    ),
  ];
}

/** The day's line behind its stations, from the first to the last. */
function withLine(placed: Placed, day: CardDay, { scale }: StopFit): DrawOp[] {
  const first = placed.tops[0];
  const last = placed.tops[placed.tops.length - 1];
  if (first === undefined || last === undefined || first === last) return placed.ops;
  const r = Math.round(STATION_R * scale);
  const width = Math.round(10 * scale);
  return [
    {
      kind: 'rect',
      x: MARGIN + r - width / 2,
      y: first + r,
      w: width,
      h: last - first,
      fill: day.color,
    },
    ...placed.ops,
  ];
}

interface StopBlock {
  readonly height: number;
  /** Positioned with the block's top at y = 0. */
  readonly ops: readonly DrawOp[];
}

const STATION_R = 20;

function stopBlock(
  stop: CardStop,
  color: string,
  { scale, whyLines, compact }: StopFit,
  measure: Measure,
): StopBlock {
  const s = (n: number) => Math.round(n * scale);
  const r = s(STATION_R);
  const x = MARGIN + s(64);
  const [start = stop.time, end = ''] = stop.time.split('–');
  const timeFont: Font = { size: s(32), weight: 800 };
  const timeWidth = measure(start, timeFont) + s(24);
  const ops: DrawOp[] = [
    {
      kind: 'circle',
      x: MARGIN + r,
      y: r,
      r: r - s(3),
      fill: stop.meal ? color : SHEET,
      stroke: INK,
      strokeWidth: s(7),
    },
    text(String(stop.number), MARGIN + r, r - s(10), { size: s(20), weight: 800 }, INK, 'center'),
    text(start, RIGHT, 0, timeFont, INK, 'right'),
  ];
  if (end && !compact) {
    ops.push(text(end, RIGHT, timeFont.size + s(6), { size: s(20), weight: 600 }, MUTED, 'right'));
  }
  let y = 0;
  const nameFont: Font = { size: s(34), weight: 800 };
  ops.push(
    text(truncate(stop.name, nameFont, RIGHT - timeWidth - x, measure), x, y, nameFont, INK),
  );
  y += nameFont.size + s(8);
  if (!compact) {
    const meta = [stop.meal, stop.kind].filter(Boolean).join(' · ').toUpperCase();
    const metaFont: Font = { size: s(19), weight: 800 };
    ops.push(text(truncate(meta, metaFont, RIGHT - timeWidth - x, measure), x, y, metaFont, MUTED));
    y += metaFont.size + s(10);
  }

  const width = RIGHT - x;
  const whyFont: Font = { size: s(23) };
  if (stop.about && !compact) {
    const aboutFont: Font = { size: s(23), weight: 600 };
    ops.push(text(truncate(stop.about, aboutFont, width, measure), x, y, aboutFont, INK));
    y += aboutFont.size * 1.3;
  }
  for (const line of wrap(stop.why, whyFont, width, whyLines, measure)) {
    ops.push(text(line, x, y, whyFont, INK));
    y += whyFont.size * 1.3;
  }
  if (stop.note) {
    const noteFont: Font = { size: s(21), weight: 600 };
    ops.push(
      text(truncate(`✎ ${stop.note}`, noteFont, width, measure), x, y + s(2), noteFont, MUTED),
    );
    y += noteFont.size * 1.4;
  }
  return { height: Math.max(y, 2 * r) + s(compact ? 14 : 22), ops };
}

/** Give stops whose why was cut another line, in order, while the room lasts. */
function fillSpareRoom(
  day: CardDay,
  blocks: readonly StopBlock[],
  fit: StopFit,
  height: number,
  measure: Measure,
): StopBlock[] {
  const result = [...blocks];
  let used = sum(result.map((b) => b.height));
  day.stops.forEach((stop, i) => {
    const current = result[i];
    if (!current) return;
    const longer = stopBlock(stop, day.color, { ...fit, whyLines: fit.whyLines + 1 }, measure);
    if (longer.height > current.height && used - current.height + longer.height <= height) {
      used += longer.height - current.height;
      result[i] = longer;
    }
  });
  return result;
}

interface Placed {
  readonly ops: DrawOp[];
  /** Where each block starts. */
  readonly tops: number[];
}

/** Stack blocks from `top`, spreading leftover height as extra gaps (up to a point). */
function place(blocks: readonly StopBlock[], top: number, height = 0): Placed {
  const spare = height - sum(blocks.map((b) => b.height));
  const gap = blocks.length > 1 ? Math.min(Math.max(spare, 0) / (blocks.length - 1), 18) : 0;
  const ops: DrawOp[] = [];
  const tops: number[] = [];
  let y = top;
  for (const block of blocks) {
    tops.push(y);
    ops.push(...block.ops.map((op) => shift(op, y)));
    y += block.height + gap;
  }
  return { ops, tops };
}

function shift(op: DrawOp, dy: number): DrawOp {
  switch (op.kind) {
    case 'path':
      return { ...op, points: op.points.map(([x, y]) => [x, y + dy] as const) };
    case 'group':
      return { ...op, cy: op.cy + dy, ops: op.ops.map((o) => shift(o, dy)) };
    default:
      return { ...op, y: op.y + dy };
  }
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * A route sketch like a transit map: each day's stops in visiting order on a line in its
 * colour, stations white with an ink ring, on a white plate. Positions are real coordinates;
 * there is no basemap.
 */
function sketch(days: readonly CardDay[], box: Box): DrawOp[] {
  const ops: DrawOp[] = [{ kind: 'rect', x: box.x, y: box.y, w: box.w, h: box.h, fill: SHEET }];
  const many = days.length > 1;
  const project = projector(days, box, many ? 34 : 40);
  for (const day of days) {
    const points = day.stops.flatMap((s) => {
      const p = project(s);
      return p ? [p] : [];
    });
    if (points.length > 1)
      ops.push({ kind: 'path', points, color: day.color, width: many ? 8 : 10 });
  }
  for (const day of days) {
    day.stops.forEach((stop) => {
      const p = project(stop);
      if (!p) return;
      ops.push({
        kind: 'circle',
        x: p[0],
        y: p[1],
        r: many ? 7 : 13,
        fill: SHEET,
        stroke: INK,
        strokeWidth: many ? 4 : 5,
      });
      if (!many) {
        ops.push(
          text(String(stop.number), p[0], p[1] - 8, { size: 15, weight: 800 }, INK, 'center'),
        );
      }
    });
  }
  return ops;
}

/** Fits stops into the box at one scale for both axes, with metres the same either way. */
function projector(days: readonly CardDay[], box: Box, padding: number) {
  const located = days.flatMap((d) => d.stops).filter((s) => s.lat !== null && s.lng !== null);
  const lats = located.map((s) => s.lat ?? 0);
  const lngs = located.map((s) => s.lng ?? 0);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const minX = Math.min(...lngs) * kx;
  const maxX = Math.max(...lngs) * kx;
  const minY = Math.min(...lats);
  const maxY = Math.max(...lats);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const innerW = box.w - 2 * padding;
  const innerH = box.h - 2 * padding;
  const k = Math.min(spanX > 0 ? innerW / spanX : Infinity, spanY > 0 ? innerH / spanY : Infinity);
  const scale = Number.isFinite(k) ? k : 0;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  return (stop: CardStop): readonly [number, number] | null => {
    if (stop.lat === null || stop.lng === null) return null;
    return [
      cx + (stop.lng * kx - (minX + maxX) / 2) * scale,
      cy - (stop.lat - (minY + maxY) / 2) * scale,
    ];
  };
}

/** The dark band across the top. */
function band(): DrawOp {
  return { kind: 'rect', x: 0, y: 0, w: CARD_WIDTH, h: BAND_HEIGHT, fill: PLATE };
}

/** A day's line badge: its number in a circle of its colour. */
function badge(day: CardDay, cx: number, cy: number, r: number): DrawOp[] {
  return [
    { kind: 'circle', x: cx, y: cy, r, fill: day.color },
    text(
      String(day.dayIndex + 1),
      cx,
      cy - r * 0.62,
      { size: Math.round(r * 1.2), weight: 800 },
      dayTextColor(day.dayIndex),
      'center',
    ),
  ];
}

function footer(model: CardModel, measure: Measure, stats: string): DrawOp[] {
  const statsFont: Font = { size: 26, weight: 800 };
  const creditFont: Font = { size: 18 };
  const credit = `Places: ${model.attribution || '© OpenStreetMap contributors'}`;
  const brand = 'WONDERLUST';
  const brandWidth = measure(brand, BRAND_FONT) + 60;
  return [
    { kind: 'rect', x: MARGIN, y: FOOTER_TOP, w: RIGHT - MARGIN, h: 4, fill: INK },
    text(
      truncate(stats, statsFont, RIGHT - MARGIN - brandWidth, measure),
      MARGIN,
      FOOTER_TOP + 24,
      statsFont,
      INK,
    ),
    text(
      truncate(credit, creditFont, RIGHT - MARGIN, measure),
      MARGIN,
      FOOTER_TOP + 66,
      creditFont,
      MUTED,
    ),
    {
      kind: 'circle',
      x: RIGHT - measure(brand, BRAND_FONT) - 26,
      y: FOOTER_TOP + 39,
      r: 16,
      fill: INK,
    },
    text(
      'W',
      RIGHT - measure(brand, BRAND_FONT) - 26,
      FOOTER_TOP + 29,
      { size: 19, weight: 800 },
      SHEET,
      'center',
    ),
    text(brand, RIGHT, FOOTER_TOP + 27, BRAND_FONT, INK, 'right'),
  ];
}

const BRAND_FONT: Font = { size: 24, weight: 800 };

/** Demo packs are fictional; a card must never pass them off as real places. */
function demoStamp(cx: number, cy: number): DrawOp {
  const font: Font = { size: 26, weight: 800 };
  return {
    kind: 'group',
    cx,
    cy,
    rotate: -0.18,
    ops: [
      {
        kind: 'rect',
        x: cx - 170,
        y: cy - 40,
        w: 340,
        h: 80,
        fill: 'rgba(255, 255, 255, 0.9)',
        stroke: STAMP,
      },
      text('DEMO DATA', cx, cy - 32, font, STAMP, 'center'),
      text('FICTIONAL PLACES', cx, cy + 4, font, STAMP, 'center'),
    ],
  };
}

function label(
  value: string,
  x: number,
  y: number,
  color: string,
  width?: number,
  measure?: Measure,
): DrawOp {
  const font: Font = { size: 22, weight: 800 };
  const fitted = width !== undefined && measure ? truncate(value, font, width, measure) : value;
  return text(fitted, x, y, font, color);
}

function text(
  value: string,
  x: number,
  y: number,
  font: Font,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
): DrawOp {
  return { kind: 'text', x, y, text: value, font, color, align };
}

/** The largest size, down to `min`, that fits `value` on one line, else on two. */
function fitFont(value: string, font: Font, measure: Measure, min: number): Font {
  const width = RIGHT - MARGIN;
  for (const lines of [1, 2]) {
    for (let size = font.size; size >= min; size -= 4) {
      const candidate = { ...font, size };
      if (measure(value, candidate) <= lines * width * (lines === 1 ? 1 : 0.92)) return candidate;
    }
  }
  return { ...font, size: min };
}

/** Greedy word wrap into at most `maxLines` lines; the last one ends in … if text is cut. */
export function wrap(
  value: string,
  font: Font,
  width: number,
  maxLines: number,
  measure: Measure,
): string[] {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  let i = 0;
  for (; i < words.length; i++) {
    const word = words[i] ?? '';
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate, font) <= width || !current) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines) {
    if (current) lines.push(current);
    return lines.map((l) => truncate(l, font, width, measure));
  }
  const cut = lines.length === maxLines && i < words.length;
  return lines.map((l, n) =>
    n === lines.length - 1 && cut
      ? ellipsis(l, font, width, measure)
      : truncate(l, font, width, measure),
  );
}

/** `value`, shortened with … if it is wider than `width`. */
export function truncate(value: string, font: Font, width: number, measure: Measure): string {
  return measure(value, font) <= width ? value : ellipsis(value, font, width, measure);
}

/** Cut at a word boundary when that keeps most of the line, else mid-word. */
function ellipsis(value: string, font: Font, width: number, measure: Measure): string {
  const fits = (s: string) => measure(`${s}…`, font) <= width;
  const tidy = (s: string) => s.replace(/[\s,;.:·–-]+$/, '');
  let cut = tidy(value);
  while (cut && !fits(cut)) cut = cut.slice(0, -1);
  const lastSpace = cut.lastIndexOf(' ');
  const atWord = cut.length < value.length && lastSpace > cut.length * 0.5;
  return `${tidy(atWord ? cut.slice(0, lastSpace) : cut)}…`;
}

function plural(n: number, noun: string): string {
  return `${n} ${n === 1 ? noun : `${noun}s`}`;
}

function duration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

function sum(values: readonly number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
