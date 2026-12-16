import { describe, expect, it } from 'vitest';
import { fitPadding } from './fitPadding';

describe('fitPadding', () => {
  const insets = { top: 220, bottom: 320, left: 0, right: 0 };

  it('pads by the insets plus a margin when there is room', () => {
    expect(fitPadding(insets, 2048, 1050)).toEqual({ top: 260, bottom: 360, left: 40, right: 40 });
  });

  it('shrinks the padding on a short window so the map keeps room for the stops', () => {
    // A 1024x768 window: the top bar and the cards alone take more than the map's height.
    const padding = fitPadding({ ...insets, left: 440 }, 1024, 600);
    expect(padding.top + padding.bottom).toBeLessThanOrEqual(600 - 120);
    expect(padding.left + padding.right).toBeLessThanOrEqual(1024 - 120);
    expect(padding.top).toBeGreaterThan(0);
  });

  it('never pads below nothing on a tiny map', () => {
    expect(fitPadding(insets, 100, 100)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  });
});
