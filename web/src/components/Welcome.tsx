import type { Account } from '../sync/useAccount';
import { DAY_COLORS } from './dayColors';
import { ArrowIcon } from './icons';
import { BUTTON, LABEL } from './styles';

interface Props {
  readonly account: Account;
  readonly onStart: () => void;
}

const POINTS = [
  ['Real places', 'Every stop is a real place from OpenStreetMap, with opening hours checked.'],
  ['Days you can walk', 'Routes that fit your pace, with the reason behind each stop.'],
  ['Yours alone', 'Planning runs on your device. Signing in is optional, to sync and share.'],
] as const;

/** What first-time visitors see: what this is, then Start planning or Sign in. */
export function Welcome({ account, onStart }: Props) {
  return (
    <main className="pointer-events-auto absolute inset-0 z-50 overflow-y-auto bg-panel">
      <div className="mx-auto flex min-h-full max-w-md flex-col px-6 py-8 sm:justify-center">
        <TransitLine />
        <p className={`${LABEL} mt-8 text-muted`}>Wonderlust</p>
        <h1 className="mt-1 text-4xl leading-[0.95] font-extrabold tracking-tight [font-stretch:90%] sm:text-5xl">
          Plan trips you’ll actually enjoy walking.
        </h1>
        <p className="mt-4 text-base text-ink-soft">
          Day-by-day itineraries for travelling on your own, in any city we have a map of.
        </p>
        <ul className="mt-6 space-y-3">
          {POINTS.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span
                aria-hidden="true"
                className="mt-1 h-3 w-3 shrink-0 rounded-full"
                style={{ background: DAY_COLORS[i] }}
              />
              <p className="text-sm text-ink-soft">
                <strong className="text-ink">{title}.</strong> {text}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex flex-col gap-2 pt-8 sm:mt-0">
          <button
            type="button"
            className={`${BUTTON.primary} w-full py-3.5 text-base`}
            onClick={onStart}
          >
            Start planning <ArrowIcon />
          </button>
          {account.available && (
            <button
              type="button"
              className={`${BUTTON.outline} w-full py-3 text-base`}
              onClick={account.signIn}
            >
              Sign in
            </button>
          )}
          {account.available && (
            <p className="text-center text-xs text-muted">
              Sign in to get your trips back from another device.
            </p>
          )}
        </div>
      </div>
    </main>
  );
}

/** A little transit line through the day colours: the app's look, not any one city's. */
function TransitLine() {
  return (
    <svg viewBox="0 0 300 44" aria-hidden="true" className="h-11 w-full max-w-xs">
      <path d="M8 30 H80 L104 12 H170 L194 30 H292" fill="none" stroke="#1d1f21" strokeWidth="5" />
      {(
        [
          [8, 30],
          [80, 30],
          [137, 12],
          [194, 30],
          [292, 30],
        ] as const
      ).map(([x, y], i) => (
        <circle key={x} cx={x} cy={y} r="8" fill={DAY_COLORS[i]} stroke="#1d1f21" strokeWidth="3" />
      ))}
    </svg>
  );
}
