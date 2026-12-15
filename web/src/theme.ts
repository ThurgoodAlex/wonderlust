/**
 * The design tokens used outside CSS: map layers and the canvas trip cards. Keep in step with
 * the `@theme` block in index.css, which components use through Tailwind classes.
 */
export const PALETTE = {
  /** Behind the map and the panel: brushed aluminium, like a transit sign. */
  steel: '#e3e4e1',
  rail: '#d3d5d1',
  panel: '#f3f3f1',
  sheet: '#ffffff',
  ink: '#1d1f21',
  muted: '#6b6f72',
  /** The top bar and other dark plates. */
  plate: '#26282b',
  alert: '#c4001a',
} as const;

/** The app's one typeface, bundled with the app (no font service), for canvas drawing. */
export const FONT_FAMILY = "'Archivo Variable', 'Helvetica Neue', Arial, sans-serif";
