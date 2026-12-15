/** One colour per day, used on the map and in the plan so they read together. */
export const DAY_COLORS = [
  '#0f766e',
  '#c2410c',
  '#7c3aed',
  '#be123c',
  '#1d4ed8',
  '#a16207',
  '#15803d',
] as const;

export function dayColor(dayIndex: number): string {
  return DAY_COLORS[dayIndex % DAY_COLORS.length] ?? DAY_COLORS[0];
}
