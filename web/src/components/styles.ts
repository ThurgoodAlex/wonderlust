/** Shared class lists, so buttons and labels look the same everywhere. */

/** Button looks: one strong action per screen, outlined second ones, quiet third ones. */
const BASE =
  'inline-flex items-center justify-center gap-1.5 rounded font-bold transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40';

export const BUTTON = {
  primary: `${BASE} bg-ink px-3.5 py-2 text-sm text-white hover:bg-ink-soft`,
  outline: `${BASE} border-2 border-ink px-3 py-1.5 text-sm text-ink hover:bg-ink hover:text-white`,
  quiet: `${BASE} px-2.5 py-1.5 text-sm text-ink-soft hover:bg-steel`,
  chip: `${BASE} rounded-[3px] bg-steel px-2.5 py-1.5 text-xs text-ink hover:bg-rail`,
} as const;

/** Small uppercase label, used for section headings and stop categories. */
export const LABEL = 'text-[11px] font-bold uppercase tracking-[0.08em]';
