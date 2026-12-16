import { wikipediaUrl } from '@wonderlust/engine';
import type { Trip } from '../plan/trip';
import type { MustSeeInfo } from '../solver/protocol';
import { CheckIcon, StarIcon } from './icons';
import { LABEL } from './styles';
import { DayBadge } from './ui';

interface Props {
  readonly trip: Trip;
  readonly city: string;
  readonly mustSees: readonly MustSeeInfo[];
  readonly busy: boolean;
  readonly onToggle: (place: number) => void;
  readonly onDone: () => void;
}

/**
 * The city's must-see list: pick the ones you came for and the planner builds the days around
 * them, each on a day it's open, with nearby stops around it.
 */
export function MustSeesPanel({ trip, city, mustSees, busy, onToggle, onDone }: Props) {
  const dayOf = new Map(
    (trip.plan?.days ?? []).flatMap((d) => d.stops.map((s) => [s.place, d.dayIndex] as const)),
  );
  const picked = mustSees.filter((m) => trip.mustSees.includes(m.place)).length;
  return (
    <div className="px-5 pt-5 pb-8">
      <h2 className="pr-12 text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
        Must-sees
      </h2>
      <p className="mt-2 text-sm text-muted">
        {mustSees.length === 0
          ? `There's no must-see list for ${city} yet.`
          : `The sights most first visits to ${city} come for. Pick yours and each day is planned around them.`}
      </p>
      <ul className="mt-4 space-y-2.5">
        {mustSees.map((m) => {
          const on = trip.mustSees.includes(m.place);
          const day = dayOf.get(m.place);
          return (
            <li key={m.place}>
              <button
                type="button"
                aria-pressed={on}
                disabled={busy}
                className={`flex w-full gap-3 rounded-[16px] bg-sheet p-3 text-left transition duration-200 ease-[var(--ease-spring)] active:scale-[0.98] disabled:opacity-60 ${
                  on
                    ? 'shadow-[0_0_0_3px_var(--color-ink),0_4px_0_var(--color-ink)]'
                    : 'shadow-[0_3px_0_var(--color-rail)] hover:bg-steel/60'
                }`}
                onClick={() => onToggle(m.place)}
              >
                <span
                  aria-hidden="true"
                  className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border-[3px] border-ink ${
                    on ? 'bg-ink text-white' : 'bg-sheet text-ink'
                  }`}
                >
                  {on ? (
                    <CheckIcon className="h-3.5 w-3.5" />
                  ) : (
                    <StarIcon className="h-3.5 w-3.5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start gap-2">
                    <span className="min-w-0 flex-1 text-[15px] leading-tight font-extrabold">
                      {m.name}
                    </span>
                    {day !== undefined && (
                      <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-muted">
                        <DayBadge dayIndex={day} size="sm" /> Day {day + 1}
                      </span>
                    )}
                  </span>
                  <span className={`${LABEL} block text-muted`}>
                    {[m.description.kind, m.neighborhood].filter(Boolean).join(' · ')}
                  </span>
                  {m.description.text && (
                    <span className="mt-1 line-clamp-3 block text-[13px] leading-snug">
                      {m.description.text}
                    </span>
                  )}
                </span>
              </button>
              {m.description.wikipediaTitle && (
                <a
                  className="mt-1 ml-[3.25rem] inline-block text-xs font-semibold text-muted underline"
                  href={wikipediaUrl(m.description.wikipediaTitle)}
                  target="_blank"
                  rel="noreferrer"
                  title="Text from Wikipedia, CC BY-SA 4.0"
                >
                  Wikipedia
                </a>
              )}
            </li>
          );
        })}
      </ul>
      {mustSees.length > 0 && (
        <div className="sticky bottom-0 mt-4 flex items-center gap-3 bg-panel pt-3">
          <p className="flex-1 text-sm font-semibold">
            {picked === 0 ? 'Nothing picked yet' : `${picked} picked`}
            {busy && ' · planning…'}
          </p>
          <button
            type="button"
            className="rounded-full bg-ink px-4 py-2 text-sm font-extrabold text-white shadow-[0_3px_0_#000] active:translate-y-0.5"
            onClick={onDone}
          >
            See the plan
          </button>
        </div>
      )}
    </div>
  );
}
