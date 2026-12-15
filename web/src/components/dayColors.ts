/**
 * One colour per day, like lines on a transit map: used on the map, in the plan and on cards so
 * they read together. Each has the text colour that reads on it.
 */
const LINES = [
  { color: '#00a161', text: '#ffffff' },
  { color: '#f5a800', text: '#1d1f21' },
  { color: '#e1001a', text: '#ffffff' },
  { color: '#0072c6', text: '#ffffff' },
  { color: '#8f3fa8', text: '#ffffff' },
  { color: '#00a3ad', text: '#1d1f21' },
  { color: '#a05a2c', text: '#ffffff' },
] as const;

export const DAY_COLORS: readonly string[] = LINES.map((l) => l.color);

export function dayColor(dayIndex: number): string {
  return line(dayIndex).color;
}

/** Text drawn on a day's colour, such as the number in its badge. */
export function dayTextColor(dayIndex: number): string {
  return line(dayIndex).text;
}

function line(dayIndex: number) {
  return LINES[dayIndex % LINES.length] ?? LINES[0];
}
