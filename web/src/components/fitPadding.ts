/** Room taken by what floats over the map: the top bar, a panel, the stop cards. */
export interface Insets {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

/** Room left between the insets for the stops themselves, at the least. */
const MIN_ROOM = 120;
const MARGIN = 40;

/**
 * Padding for fits: what floats over the map plus a margin, shrunk on a short or narrow
 * window so some map always stays between them. MapLibre refuses a fit whose padding
 * leaves no room, and the map would stay on the last city.
 */
export function fitPadding(insets: Insets, width: number, height: number): Insets {
  const [top, bottom] = squeeze(insets.top + MARGIN, insets.bottom + MARGIN, height);
  const [left, right] = squeeze(insets.left + MARGIN, insets.right + MARGIN, width);
  return { top, bottom, left, right };
}

/** Two paddings scaled down together until they leave `MIN_ROOM` of `size`. */
function squeeze(a: number, b: number, size: number): [number, number] {
  const room = Math.max(size - MIN_ROOM, 0);
  if (a + b <= room) return [a, b];
  const scale = room / (a + b);
  return [Math.floor(a * scale), Math.floor(b * scale)];
}
