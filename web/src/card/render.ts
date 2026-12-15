import { FONT_FAMILY } from '../theme';
import type { Card, DrawOp, Font, Measure } from './layout';

// Draws a laid-out trip card on a canvas and exports it as PNG, all in the browser (PRD §10).
// The app's own typeface, bundled with the app, so cards render offline too.

export function cssFont(font: Font): string {
  return `${font.weight ?? 400} ${font.size}px ${FONT_FAMILY}`;
}

/** Make sure the typeface is loaded before measuring or drawing, or the canvas falls back. */
export async function loadCardFonts(): Promise<void> {
  await Promise.all(
    [400, 600, 800].map((w) => document.fonts.load(cssFont({ size: 20, weight: w as 400 }))),
  );
}

/** A text measure backed by a canvas, for `layoutCard`. */
export function canvasMeasure(ctx: CanvasRenderingContext2D): Measure {
  return (text, font) => {
    ctx.font = cssFont(font);
    return ctx.measureText(text).width;
  };
}

export function drawCard(ctx: CanvasRenderingContext2D, card: Card): void {
  ctx.save();
  ctx.fillStyle = card.background;
  ctx.fillRect(0, 0, card.width, card.height);
  for (const op of card.ops) drawOp(ctx, op);
  ctx.restore();
}

function drawOp(ctx: CanvasRenderingContext2D, op: DrawOp): void {
  switch (op.kind) {
    case 'rect':
      ctx.fillStyle = op.fill;
      ctx.fillRect(op.x, op.y, op.w, op.h);
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = 2;
        ctx.strokeRect(op.x, op.y, op.w, op.h);
      }
      return;
    case 'text':
      ctx.font = cssFont(op.font);
      ctx.fillStyle = op.color;
      ctx.textAlign = op.align ?? 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(op.text, op.x, op.y);
      return;
    case 'circle':
      ctx.beginPath();
      ctx.arc(op.x, op.y, op.r, 0, Math.PI * 2);
      ctx.fillStyle = op.fill;
      ctx.fill();
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = op.strokeWidth ?? 3;
        ctx.stroke();
      }
      return;
    case 'path': {
      const [first, ...rest] = op.points;
      if (!first) return;
      ctx.beginPath();
      ctx.moveTo(first[0], first[1]);
      for (const [x, y] of rest) ctx.lineTo(x, y);
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash(op.dash ? [...op.dash] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    case 'group':
      ctx.save();
      ctx.translate(op.cx, op.cy);
      ctx.rotate(op.rotate);
      ctx.translate(-op.cx, -op.cy);
      for (const child of op.ops) drawOp(ctx, child);
      ctx.restore();
  }
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not make the PNG'))),
      'image/png',
    );
  });
}

/** A safe file name, e.g. `prague-3-days-day-2.png`. */
export function cardFileName(title: string, page: string): string {
  const slug = `${title} ${page}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${slug || 'trip-card'}.png`;
}
