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

export const INK = '#292524';
const MUTED = '#78716c';
const PAPER = '#f5efe2';
const SHEET = '#fffdf7';
const TAPE = 'rgba(226, 205, 140, 0.78)';
const STAMP = '#b91c1c';

export interface Font {
  readonly family: 'serif' | 'mono' | 'sans';
  readonly size: number;
  readonly weight?: 400 | 700;
  readonly italic?: boolean;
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
  /** Seeds the paper texture, so the same card always looks the same. */
  readonly seed: number;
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

/** The cover: title, dates, every day's route and its highlights. */
export function layoutCover(model: CardModel, measure: Measure): Card {
  const ops: DrawOp[] = [];
  ops.push(tape(150, 34, -0.12), tape(CARD_WIDTH - 150, 34, 0.1));
  ops.push(label('TRIP CARD', MARGIN, MARGIN, MUTED));

  const titleFont = fitFont(model.title, { family: 'serif', size: 96, weight: 700 }, measure, 64);
  const titleLines = wrap(model.title, titleFont, RIGHT - MARGIN, 2, measure);
  let y = MARGIN + 52;
  for (const line of titleLines) {
    ops.push(text(line, MARGIN, y, titleFont, INK));
    y += titleFont.size * 1.08;
  }
  y += 14;
  ops.push(text(model.dates, MARGIN, y, { family: 'sans', size: 34 }, INK));
  y += 50;
  const stats = [
    plural(model.days.length, 'day'),
    plural(model.totalStops, 'stop'),
    `${duration(model.totalWalkMinutes)} walking`,
  ].join(' · ');
  ops.push(text(stats, MARGIN, y, { family: 'mono', size: 24 }, MUTED));
  y += 64;

  // Day list from the footer up, so the route sketch gets whatever height is left.
  const rowHeight = model.days.length > 5 ? 64 : 80;
  const listTop = FOOTER_TOP - 24 - model.days.length * rowHeight;
  const sketchBox = { x: MARGIN, y, w: RIGHT - MARGIN, h: Math.max(listTop - 32 - y, 120) };
  ops.push(sketch(model.days, sketchBox, 0.012));

  model.days.forEach((day, i) => {
    const rowY = listTop + i * rowHeight;
    ops.push({ kind: 'circle', x: MARGIN + 12, y: rowY + 16, r: 12, fill: day.color });
    const heading = [`Day ${day.dayIndex + 1}`, day.date, day.area].filter(Boolean).join(' · ');
    const headFont: Font = { family: 'sans', size: rowHeight > 64 ? 26 : 23, weight: 700 };
    ops.push(
      text(
        truncate(heading, headFont, RIGHT - MARGIN - 40, measure),
        MARGIN + 40,
        rowY,
        headFont,
        INK,
      ),
    );
    const highlights = day.stops.filter((s) => !s.meal).map((s) => s.name);
    const highFont: Font = { family: 'serif', size: rowHeight > 64 ? 24 : 21, italic: true };
    const line = highlights.length ? highlights.join(' · ') : 'A free day';
    ops.push(
      text(
        truncate(line, highFont, RIGHT - MARGIN - 40, measure),
        MARGIN + 40,
        rowY + headFont.size + 8,
        highFont,
        MUTED,
      ),
    );
  });

  ops.push(...footer(model, measure, `${model.city} · ${model.dates}`));
  if (model.demo) ops.push(demoStamp(RIGHT - 210, sketchBox.y + 80));
  return { width: CARD_WIDTH, height: CARD_HEIGHT, background: PAPER, seed: 1, ops };
}

/** One day: its route sketch and every stop with its time and why. */
export function layoutDay(model: CardModel, day: CardDay, measure: Measure): Card {
  const ops: DrawOp[] = [];
  const sketchSize = 270;
  const sketchX = RIGHT - sketchSize;
  const headerWidth = sketchX - 40 - MARGIN;

  ops.push(tape(MARGIN + 110, 30, -0.06));
  ops.push(label(model.title.toUpperCase(), MARGIN, MARGIN, MUTED, headerWidth, measure));
  ops.push(
    text(
      `Day ${day.dayIndex + 1}`,
      MARGIN,
      MARGIN + 40,
      { family: 'serif', size: 110, weight: 700 },
      day.color,
    ),
  );
  const dateFont: Font = { family: 'sans', size: 32 };
  ops.push(
    text(truncate(day.date, dateFont, headerWidth, measure), MARGIN, MARGIN + 170, dateFont, INK),
  );
  if (day.area) {
    const areaFont: Font = { family: 'serif', size: 28, italic: true };
    ops.push(
      text(
        truncate(`around ${day.area}`, areaFont, headerWidth, measure),
        MARGIN,
        MARGIN + 214,
        areaFont,
        MUTED,
      ),
    );
  }
  ops.push(sketch([day], { x: sketchX, y: MARGIN - 14, w: sketchSize, h: sketchSize }, 0.035));
  if (model.demo) ops.push(demoStamp(sketchX + sketchSize / 2, MARGIN + sketchSize / 2));

  const listTop = MARGIN + sketchSize + 36;
  const listBottom = FOOTER_TOP - 24;
  if (day.stops.length === 0) {
    ops.push(
      text(
        'Nothing open fit this day.',
        MARGIN,
        listTop,
        { family: 'serif', size: 30, italic: true },
        MUTED,
      ),
    );
  } else {
    ops.push(...stopList(day, listTop, listBottom - listTop, measure));
  }

  const stats = [
    plural(day.stops.length, 'stop'),
    `${duration(day.walkMinutes)} walking`,
    `${duration(day.busyMinutes)} out`,
  ].join(' · ');
  ops.push(...footer(model, measure, stats));
  return { width: CARD_WIDTH, height: CARD_HEIGHT, background: PAPER, seed: day.dayIndex + 2, ops };
}

interface StopFit {
  readonly scale: number;
  readonly whyLines: number;
  /** Time and name on one line, no category line: for crowded days. */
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
      return place(fillSpareRoom(day, blocks, fit, height, measure), top, height);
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
  const font: Font = { family: 'serif', size: 26, italic: true };
  return [
    ...place(kept, top),
    text(`+ ${plural(more, 'more stop')} in the app`, MARGIN + 56, top + used, font, MUTED),
  ];
}

interface StopBlock {
  readonly height: number;
  /** Positioned with the block's top at y = 0. */
  readonly ops: readonly DrawOp[];
}

function stopBlock(
  stop: CardStop,
  color: string,
  { scale, whyLines, compact }: StopFit,
  measure: Measure,
): StopBlock {
  const s = (n: number) => Math.round(n * scale);
  const x = MARGIN + s(58);
  const width = RIGHT - x;
  const ops: DrawOp[] = [
    { kind: 'circle', x: MARGIN + s(20), y: s(20), r: s(20), fill: color },
    text(
      String(stop.number),
      MARGIN + s(20),
      s(9),
      { family: 'sans', size: s(22), weight: 700 },
      SHEET,
      'center',
    ),
  ];
  let y = 0;
  const nameFont: Font = { family: 'serif', size: s(34), weight: 700 };
  const metaFont: Font = { family: 'mono', size: s(20) };
  if (compact) {
    const time = [stop.meal?.toUpperCase(), stop.time].filter(Boolean).join(' · ');
    const timeWidth = measure(time, metaFont) + s(14);
    const nameWidth = width - timeWidth;
    ops.push(text(time, x, y + (nameFont.size - metaFont.size) / 2, metaFont, color));
    ops.push(
      text(truncate(stop.name, nameFont, nameWidth, measure), x + timeWidth, y, nameFont, INK),
    );
    y += nameFont.size + s(6);
  } else {
    ops.push(text(truncate(stop.name, nameFont, width, measure), x, y, nameFont, INK));
    y += nameFont.size + s(8);
    const meta = [stop.meal?.toUpperCase(), stop.time, stop.kind].filter(Boolean).join(' · ');
    ops.push(text(truncate(meta, metaFont, width, measure), x, y, metaFont, color));
    y += metaFont.size + s(8);
  }

  const whyFont: Font = { family: 'serif', size: s(23), italic: true };
  for (const line of wrap(stop.why, whyFont, width, whyLines, measure)) {
    ops.push(text(line, x, y, whyFont, INK));
    y += whyFont.size * 1.3;
  }
  if (stop.note) {
    const noteFont: Font = { family: 'sans', size: s(21) };
    ops.push(
      text(truncate(`✎ ${stop.note}`, noteFont, width, measure), x, y + s(2), noteFont, MUTED),
    );
    y += noteFont.size * 1.4;
  }
  return { height: Math.max(y, s(40)) + s(compact ? 14 : 22), ops };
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

/** Stack blocks from `top`, spreading leftover height as extra gaps (up to a point). */
function place(blocks: readonly StopBlock[], top: number, height = 0): DrawOp[] {
  const spare = height - sum(blocks.map((b) => b.height));
  const gap = blocks.length > 1 ? Math.min(Math.max(spare, 0) / (blocks.length - 1), 18) : 0;
  const ops: DrawOp[] = [];
  let y = top;
  for (const block of blocks) {
    ops.push(...block.ops.map((op) => shift(op, y)));
    y += block.height + gap;
  }
  return ops;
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
 * A hand-drawn-style route sketch: each day's stops in visiting order, joined by dashed
 * lines, on a sheet of paper. Positions are real coordinates; there is no basemap.
 */
function sketch(days: readonly CardDay[], box: Box, rotate: number): DrawOp {
  const ops: DrawOp[] = [
    {
      kind: 'rect',
      x: box.x + 6,
      y: box.y + 8,
      w: box.w,
      h: box.h,
      fill: 'rgba(41, 37, 36, 0.12)',
    },
    { kind: 'rect', x: box.x, y: box.y, w: box.w, h: box.h, fill: SHEET, stroke: '#e7e0d0' },
  ];
  const project = projector(days, box, days.length > 1 ? 34 : 40);
  const many = days.length > 1;
  for (const day of days) {
    const points = day.stops.flatMap((s) => {
      const p = project(s);
      return p ? [p] : [];
    });
    if (points.length > 1) {
      ops.push({ kind: 'path', points, color: day.color, width: many ? 4 : 5, dash: [14, 10] });
    }
    day.stops.forEach((stop) => {
      const p = project(stop);
      if (!p) return;
      ops.push({
        kind: 'circle',
        x: p[0],
        y: p[1],
        r: many ? 9 : 15,
        fill: day.color,
        stroke: SHEET,
      });
      if (!many) {
        ops.push(
          text(
            String(stop.number),
            p[0],
            p[1] - 9,
            { family: 'sans', size: 16, weight: 700 },
            SHEET,
            'center',
          ),
        );
      }
    });
  }
  return {
    kind: 'group',
    cx: box.x + box.w / 2,
    cy: box.y + box.h / 2,
    rotate,
    ops: [...ops, tape(box.x + 40, box.y + 14, -0.7, 0.6)],
  };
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

function footer(model: CardModel, measure: Measure, stats: string): DrawOp[] {
  const statsFont: Font = { family: 'sans', size: 26, weight: 700 };
  const creditFont: Font = { family: 'mono', size: 18 };
  const credit = `Places: ${model.attribution || '© OpenStreetMap contributors'}`;
  const brand = 'WONDERLUST';
  const brandWidth = measure(brand, BRAND_FONT) + 24;
  return [
    {
      kind: 'path',
      points: [
        [MARGIN, FOOTER_TOP],
        [RIGHT, FOOTER_TOP],
      ],
      color: MUTED,
      width: 2,
      dash: [6, 8],
    },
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
    text(brand, RIGHT, FOOTER_TOP + 28, BRAND_FONT, MUTED, 'right'),
  ];
}

const BRAND_FONT: Font = { family: 'mono', size: 22, weight: 700 };

/** Demo packs are fictional; a card must never pass them off as real places. */
function demoStamp(cx: number, cy: number): DrawOp {
  const font: Font = { family: 'mono', size: 26, weight: 700 };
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
        fill: 'rgba(255, 253, 247, 0.85)',
        stroke: STAMP,
      },
      text('DEMO DATA', cx, cy - 32, font, STAMP, 'center'),
      text('FICTIONAL PLACES', cx, cy + 4, font, STAMP, 'center'),
    ],
  };
}

function tape(cx: number, cy: number, rotate: number, size = 1): DrawOp {
  const w = 180 * size;
  const h = 40 * size;
  return {
    kind: 'group',
    cx,
    cy,
    rotate,
    ops: [{ kind: 'rect', x: cx - w / 2, y: cy - h / 2, w, h, fill: TAPE }],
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
  const font: Font = { family: 'mono', size: 22, weight: 700 };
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
