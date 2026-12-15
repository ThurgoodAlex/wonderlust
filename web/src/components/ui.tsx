import type { CSSProperties } from 'react';
import { dayColor, dayTextColor } from './dayColors';

/** A day's line badge: its number in a circle of its colour, like a metro line's sign. */
export function DayBadge({
  dayIndex,
  size = 'md',
  style,
}: {
  dayIndex: number;
  size?: 'sm' | 'md' | 'lg';
  style?: CSSProperties;
}) {
  const sizes = { sm: 'h-5 w-5 text-[11px]', md: 'h-7 w-7 text-sm', lg: 'h-9 w-9 text-base' };
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center rounded-full font-black tabular-nums ${sizes[size]}`}
      style={{ background: dayColor(dayIndex), color: dayTextColor(dayIndex), ...style }}
    >
      {dayIndex + 1}
    </span>
  );
}
