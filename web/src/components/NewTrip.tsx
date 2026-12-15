import { useState } from 'react';
import { newTrip, type Trip } from '../plan/trip';
import { ArrowIcon, BackIcon } from './icons';
import { CityPicker, DatesPicker, TastePicker } from './PreferencesPanel';
import { BUTTON, LABEL } from './styles';

const STEPS = [
  { title: 'Where are you going?', Body: CityPicker },
  { title: 'When?', Body: DatesPicker },
  { title: 'What are you into?', Body: TastePicker },
] as const;

interface Props {
  /** Shown when there is somewhere to go back to. */
  readonly onCancel: (() => void) | null;
  readonly onDone: (trip: Trip) => void;
}

/** Start a trip in three short steps: where, when, and what you're into. */
export function NewTrip({ onCancel, onDone }: Props) {
  const [draft, setDraft] = useState(() => newTrip('prague', crypto.randomUUID(), new Date()));
  const [step, setStep] = useState(0);
  const { title, Body } = STEPS[step] ?? STEPS[0];
  const last = step === STEPS.length - 1;

  return (
    <section aria-label="New trip" className="flex min-h-full flex-col px-5 py-6">
      <div className="mb-6 flex items-center gap-2" aria-hidden="true">
        {STEPS.map((s, i) => (
          <span key={s.title} className="flex flex-1 items-center gap-2">
            <span
              className={`grid h-6 w-6 place-items-center rounded-full border-4 border-ink text-[10px] font-black transition-colors duration-300 ${
                i <= step ? 'bg-ink text-white' : 'bg-sheet text-ink'
              }`}
            >
              {i + 1}
            </span>
            {i < STEPS.length - 1 && (
              <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-rail">
                <span
                  className="absolute inset-y-0 left-0 bg-ink transition-[width] duration-500 ease-out"
                  style={{ width: i < step ? '100%' : '0%' }}
                />
              </span>
            )}
          </span>
        ))}
      </div>
      <p className={`${LABEL} text-muted`}>
        New trip · step {step + 1} of {STEPS.length}
      </p>
      <h2 className="mt-1 mb-5 text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
        {title}
      </h2>
      <div key={step} className="wl-sheet-in flex-1">
        <Body trip={draft} onChange={(change) => setDraft((t) => change(t))} />
      </div>
      <div className="mt-8 flex items-center gap-2">
        {step > 0 ? (
          <button type="button" className={BUTTON.quiet} onClick={() => setStep(step - 1)}>
            <BackIcon /> Back
          </button>
        ) : (
          onCancel && (
            <button type="button" className={BUTTON.quiet} onClick={onCancel}>
              Cancel
            </button>
          )
        )}
        <button
          type="button"
          className={`${BUTTON.primary} ml-auto px-5 py-2.5 text-base`}
          onClick={() => (last ? onDone(draft) : setStep(step + 1))}
        >
          {last ? 'Plan my trip' : 'Next'} <ArrowIcon />
        </button>
      </div>
    </section>
  );
}
