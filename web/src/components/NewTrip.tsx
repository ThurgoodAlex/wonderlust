import {
  CATEGORY_LABELS,
  formatTime,
  INTERESTS,
  type PlannedStop,
  type PlanRequest,
} from '@wonderlust/engine';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { cityName, INTEREST_LABELS } from '../plan/labels';
import {
  inferPreferences,
  SAMPLE_PROFILES,
  sampleRequest,
  type SampleProfile,
} from '../plan/samples';
import { newTrip, toggleMustSee, tripDays, type Trip } from '../plan/trip';
import type { PackInfo, PackSource, PlaceInfo, Solved } from '../solver/protocol';
import { dayColor } from './dayColors';
import { ArrowIcon, BackIcon, CheckIcon, CloseIcon } from './icons';
import { MustSeeList } from './MustSeesPanel';
import type { CityBuilder } from '../plan/useCityBuilder';
import { CitySearch } from './CitySearch';
import { DatesPicker } from './PreferencesPanel';
import { BUTTON, LABEL } from './styles';

/** A sample day: one traveller profile, planned by the real solver in the chosen city. */
interface Sample {
  readonly profile: SampleProfile;
  readonly solved: Solved;
}

type Verdict = 'love' | 'pass';

/** How far a card must be dragged to count as a verdict, in pixels. */
const SWIPE_PX = 90;

interface Props {
  /** Shown when there is somewhere to go back to. */
  readonly onCancel: (() => void) | null;
  readonly onDone: (trip: Trip) => void;
  readonly solveSample: (
    source: PackSource,
    request: (pack: PackInfo) => PlanRequest,
  ) => Promise<Solved | null>;
  /** A city's pack details, for its must-see list. */
  readonly loadPack: (source: PackSource) => Promise<PackInfo | null>;
  /** The sample day in front, for the map behind the panel. */
  readonly onPreview: (preview: Preview | null) => void;
  /** Finds and builds cities that aren't ready yet (ADR-019). */
  readonly cityBuilder?: CityBuilder;
}

/** A sample day on the map behind New trip, and the city it's planned in. */
export interface Preview {
  readonly source: PackSource;
  readonly solved: Solved;
}

/**
 * Start a trip by example: pick the city and dates, then say yes or no to a few sample days
 * planned in that city. What you love tells the planner what you're into (no form to fill).
 * Last, tick the must-sees of every city, so the first plan is already built around them.
 */
export function NewTrip({
  onCancel,
  onDone,
  solveSample,
  loadPack,
  onPreview,
  cityBuilder,
}: Props) {
  const [draft, setDraft] = useState(() => newTrip('prague', crypto.randomUUID(), new Date()));
  const [step, setStep] = useState<'where' | 'taste' | 'mustSees'>('where');

  if (step === 'where') {
    return (
      <section aria-label="New trip" className="flex min-h-full flex-col px-5 py-4 sm:py-6">
        <p className={`${LABEL} text-muted`}>New trip</p>
        <h2 className="mt-1 mb-3 pr-12 text-2xl sm:mb-5 sm:text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
          Where are you going?
        </h2>
        <div className="wl-sheet-in flex-1 space-y-4 sm:space-y-6">
          <CitySearch
            trip={draft}
            onChange={(change) => setDraft((t) => change(t))}
            {...(cityBuilder ? { builder: cityBuilder } : {})}
          />
          <DatesPicker trip={draft} onChange={(change) => setDraft((t) => change(t))} />
        </div>
        <div className="mt-5 flex items-center gap-2 sm:mt-8">
          {onCancel && (
            <button type="button" className={BUTTON.quiet} onClick={onCancel}>
              Cancel
            </button>
          )}
          <button
            type="button"
            className={`${BUTTON.primary} ml-auto px-5 py-2.5 text-base`}
            onClick={() => setStep('taste')}
          >
            Next <ArrowIcon />
          </button>
        </div>
      </section>
    );
  }

  if (step === 'mustSees') {
    return (
      <MustSeesStep
        draft={draft}
        loadPack={loadPack}
        onToggle={(legIndex, place) => setDraft((t) => toggleMustSee(t, legIndex, place))}
        onBack={() => setStep('taste')}
        onDone={() => onDone(draft)}
      />
    );
  }

  return (
    <TastePicker
      draft={draft}
      solveSample={solveSample}
      onPreview={onPreview}
      onBack={() => {
        onPreview(null);
        setStep('where');
      }}
      onDone={(liked) => {
        onPreview(null);
        setDraft((t) => ({ ...t, preferences: inferPreferences(liked) }));
        setStep('mustSees');
      }}
    />
  );
}

function TastePicker({
  draft,
  solveSample,
  onPreview,
  onBack,
  onDone,
}: {
  draft: Trip;
  solveSample: Props['solveSample'];
  onPreview: Props['onPreview'];
  onBack: () => void;
  onDone: (liked: readonly SampleProfile[]) => void;
}) {
  // Samples come from the first city: enough to read taste, and quick on a long route.
  const source = draft.legs[0]?.source ?? 'prague';
  const samples = useSamples(source, draft.startDate, solveSample);
  const [verdicts, setVerdicts] = useState<Readonly<Record<string, Verdict>>>({});
  const [index, setIndex] = useState(0);
  const sample = samples?.[index];
  const finished = samples !== null && index >= samples.length;
  const liked = (samples ?? [])
    .filter((s) => verdicts[s.profile.id] === 'love')
    .map((s) => s.profile);

  useEffect(() => {
    onPreview(sample ? { source, solved: sample.solved } : null);
  }, [sample, source, onPreview]);

  const decide = (verdict: Verdict) => {
    if (!sample) return;
    setVerdicts((v) => ({ ...v, [sample.profile.id]: verdict }));
    setIndex((i) => i + 1);
  };
  const days = tripDays(draft);
  const plural = days === 1 ? 'day' : `${days} days`;

  return (
    <section aria-label="New trip" className="flex min-h-full flex-col px-5 pt-6">
      <p className={`${LABEL} text-muted`}>New trip · what&apos;s your kind of day?</p>
      <h2 className="mt-1 mb-1 pr-12 text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
        {finished ? 'Got it.' : 'Would you spend a day like this?'}
      </h2>
      <p className="mb-4 text-sm text-muted">
        {finished
          ? `Here's what we'll plan your ${plural} around. Change anything later in Adjust.`
          : 'Real places, planned just now. Swipe right or tap Love it, left for Not for me.'}
      </p>

      {samples && samples.length > 0 && (
        <div className="mb-3 flex gap-1.5" aria-hidden="true">
          {samples.map((s, i) => (
            <span
              key={s.profile.id}
              className={`h-1.5 flex-1 rounded-full transition-colors duration-300 ${
                verdicts[s.profile.id] === 'love'
                  ? 'bg-fresh'
                  : verdicts[s.profile.id] === 'pass'
                    ? 'bg-ink-soft'
                    : i === index
                      ? 'bg-ink/40'
                      : 'bg-rail'
              }`}
            />
          ))}
        </div>
      )}

      <div className="flex-1">
        {samples === null ? (
          <Planning />
        ) : finished || !sample ? (
          <Summary liked={liked} />
        ) : (
          <div className="relative">
            {index + 1 < samples.length && <PeekCard />}
            <SampleCard key={sample.profile.id} sample={sample} onVerdict={decide} />
          </div>
        )}
      </div>

      {/* Stays in view however short the window, so you never scroll to answer. */}
      <div className="sticky bottom-0 z-10 -mx-5 mt-4 flex items-center gap-2 bg-panel px-5 py-3">
        <button
          type="button"
          className={BUTTON.quiet}
          onClick={() => (index > 0 ? setIndex(index - 1) : onBack())}
        >
          <BackIcon /> Back
        </button>
        {finished ? (
          <button
            type="button"
            className={`${BUTTON.primary} ml-auto px-5 py-2.5 text-base`}
            onClick={() => onDone(liked)}
          >
            Next <ArrowIcon />
          </button>
        ) : (
          sample && (
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                className={`${BUTTON.outline} py-2`}
                onClick={() => decide('pass')}
              >
                <CloseIcon className="h-3.5 w-3.5" /> Not for me
              </button>
              <button
                type="button"
                className={`${BUTTON.primary} px-4 py-2.5`}
                onClick={() => decide('love')}
              >
                <CheckIcon className="h-3.5 w-3.5" /> Love it
              </button>
            </div>
          )
        )}
      </div>
    </section>
  );
}

/**
 * Plan one sample day per profile, one after another so each can leave out the places the
 * earlier ones used: four different days, not four takes on the old town square.
 */
function useSamples(
  source: PackSource,
  startDate: string,
  solveSample: Props['solveSample'],
): readonly Sample[] | null {
  const [samples, setSamples] = useState<readonly Sample[] | null>(null);
  const solve = useRef(solveSample);
  useEffect(() => {
    solve.current = solveSample;
  }, [solveSample]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const made: Sample[] = [];
      const used: number[] = [];
      for (const profile of SAMPLE_PROFILES) {
        const solved = await solve.current(source, (pack) =>
          sampleRequest(profile, startDate, used, pack.mustSees),
        );
        if (cancelled) return;
        const stops = solved?.plan.days[0]?.stops ?? [];
        // A city with nothing for this profile just doesn't get that sample.
        if (!solved || stops.filter((s) => s.role === 'visit').length < 2) continue;
        made.push({ profile, solved });
        used.push(...stops.map((s) => s.place));
      }
      if (!cancelled) setSamples(made);
    })().catch(() => !cancelled && setSamples([]));
    return () => {
      cancelled = true;
    };
  }, [source, startDate]);

  return samples;
}

/** A sample day as a card you can swipe: right to love it, left to pass. */
function SampleCard({
  sample,
  onVerdict,
}: {
  sample: Sample;
  onVerdict: (verdict: Verdict) => void;
}) {
  // The drag lives in a ref and is read at release, so a quick flick isn't lost to a stale render.
  const gesture = useRef<{ x0: number; t0: number } | null>(null);
  const [dragDx, setDragDx] = useState<number | null>(null);
  const [leaving, setLeaving] = useState<Verdict | null>(null);
  const drag = dragDx !== null;
  const dx = leaving ? (leaving === 'love' ? 1 : -1) * 600 : (dragDx ?? 0);
  const stops = sample.solved.plan.days[0]?.stops ?? [];
  const hint = dx > 30 ? 'love' : dx < -30 ? 'pass' : null;

  const release = (e: PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    setDragDx(null);
    if (!g || leaving) return;
    const moved = e.clientX - g.x0;
    const speed = Math.abs(moved) / Math.max(1, e.timeStamp - g.t0);
    if (Math.abs(moved) > SWIPE_PX || (Math.abs(moved) > 40 && speed > 0.5)) {
      const verdict: Verdict = moved > 0 ? 'love' : 'pass';
      setLeaving(verdict);
      setTimeout(() => onVerdict(verdict), 180);
    }
  };

  return (
    <article
      aria-label={sample.profile.title}
      className={`wl-card-in relative touch-pan-y rounded-[18px] bg-sheet p-4 shadow-[0_4px_0_var(--color-rail),0_14px_30px_-16px_rgb(0_0_0/0.45)] select-none ${
        drag ? '' : 'transition-transform duration-200 ease-out motion-reduce:transition-none'
      }`}
      style={{ transform: `translateX(${dx}px) rotate(${dx / 25}deg)` }}
      onPointerDown={(e: PointerEvent) => {
        gesture.current = { x0: e.clientX, t0: e.timeStamp };
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragDx(0);
      }}
      onPointerMove={(e: PointerEvent) => {
        if (gesture.current) setDragDx(e.clientX - gesture.current.x0);
      }}
      onPointerUp={release}
      onPointerCancel={() => {
        gesture.current = null;
        setDragDx(null);
      }}
    >
      {hint && (
        <span
          aria-hidden="true"
          className={`absolute top-4 z-10 rounded-[6px] border-[3px] px-2 py-0.5 text-sm font-black tracking-wide uppercase ${
            hint === 'love'
              ? 'left-4 -rotate-12 border-fresh text-fresh'
              : 'right-4 rotate-12 border-ink-soft text-ink-soft'
          }`}
        >
          {hint === 'love' ? 'Love it' : 'Nah'}
        </span>
      )}
      <h3 className="text-[22px] leading-tight font-extrabold tracking-tight [font-stretch:94%]">
        {sample.profile.title}
      </h3>
      <p className="mt-0.5 text-sm text-muted">{sample.profile.blurb}</p>
      <ol className="mt-3">
        {stops.map((stop, i) => (
          <Station
            key={stop.place}
            stop={stop}
            info={sample.solved.places[stop.place]}
            last={i === stops.length - 1}
          />
        ))}
      </ol>
    </article>
  );
}

/** One stop on a sample day, drawn as a station on a line. */
function Station({
  stop,
  info,
  last,
}: {
  stop: PlannedStop;
  info: PlaceInfo | undefined;
  last: boolean;
}) {
  const meal = stop.role !== 'visit';
  const kind = info?.description?.kind ?? CATEGORY_LABELS[stop.category];
  const about = info?.description?.text;
  return (
    <li className="relative flex gap-3 pb-2">
      {!last && (
        <span
          aria-hidden="true"
          className="absolute top-4 bottom-0 left-[9px] w-[4px] rounded-full"
          style={{ background: dayColor(0) }}
        />
      )}
      <span
        aria-hidden="true"
        className="relative mt-0.5 h-[22px] w-[22px] shrink-0 rounded-full border-[4px] border-ink"
        style={{ background: meal ? dayColor(0) : 'var(--color-sheet)' }}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-tight font-bold">{stop.name}</span>
        <span className={`${LABEL} text-muted`}>
          {formatTime(stop.start)} · {meal ? `${stop.role} · ${kind}` : kind}
        </span>
        {about && <span className="line-clamp-2 text-xs leading-snug text-ink-soft">{about}</span>}
      </span>
    </li>
  );
}

/** The next card, tucked behind the one in front. */
function PeekCard() {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-x-3 -bottom-2 top-2 rounded-[18px] bg-sheet/70 shadow-[0_4px_0_var(--color-rail)]"
    />
  );
}

/** Waiting for the sample days: a station rides along a line. */
function Planning() {
  return (
    <div role="status" className="grid place-items-center gap-3 py-16 text-sm font-bold">
      <span className="relative h-1.5 w-20 rounded-full bg-rail">
        <span className="wl-ride absolute -top-[3px] left-0 h-3 w-3 rounded-full border-[3px] border-ink bg-sheet" />
      </span>
      Planning a few sample days…
    </div>
  );
}

/** What the picks say, before planning the trip. */
function Summary({ liked }: { liked: readonly SampleProfile[] }) {
  const prefs = inferPreferences(liked);
  const top = liked.length ? INTERESTS.filter((i) => (prefs.interests[i] ?? 0) >= 2) : [];
  const extras = [prefs.noChains && 'No chains', prefs.offBeatenPath && 'Off the beaten path'];
  return (
    <div className="wl-sheet-in rounded-[18px] bg-sheet p-4 shadow-[0_4px_0_var(--color-rail)]">
      <p className={`${LABEL} mb-2 text-muted`}>
        {liked.length ? `You loved ${liked.map((p) => p.title).join(', ')}` : 'Nothing grabbed you'}
      </p>
      {!liked.length && <p className="text-sm">No problem: we&apos;ll plan a bit of everything.</p>}
      <div className="flex flex-wrap gap-1.5">
        {[...top.map((i) => INTEREST_LABELS[i]), ...extras.filter((x) => x !== false)].map(
          (label, i) => (
            <span
              key={label}
              className="wl-card-in rounded-full bg-ink px-3 py-1.5 text-sm font-bold text-white"
              style={{ '--wl-delay': `${i * 60}ms` } as CSSProperties}
            >
              {label}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

/**
 * The must-sees of every city on the route, before anything is planned: the ones you tick
 * become the anchors of the first plan, each on a day it's open.
 */
function MustSeesStep({
  draft,
  loadPack,
  onToggle,
  onBack,
  onDone,
}: {
  draft: Trip;
  loadPack: Props['loadPack'];
  onToggle: (legIndex: number, place: number) => void;
  onBack: () => void;
  onDone: () => void;
}) {
  const sources = draft.legs.map((l) => l.source);
  const [lists, setLists] = useState<Readonly<Record<string, PackInfo['mustSees'] | null>>>({});
  const key = sources.join(',');
  useEffect(() => {
    let cancelled = false;
    for (const source of key.split(',')) {
      void loadPack(source as PackSource)
        .catch(() => null)
        .then((info) => {
          if (!cancelled) setLists((l) => ({ ...l, [source]: info?.mustSees ?? [] }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [key, loadPack]);

  const days = tripDays(draft);
  const plural = days === 1 ? 'day' : `${days} days`;
  const picked = draft.legs.reduce((n, l) => n + l.mustSees.length, 0);
  const many = draft.legs.length > 1;
  return (
    <section aria-label="New trip" className="flex min-h-full flex-col px-5 pt-6">
      <p className={`${LABEL} text-muted`}>New trip · last step</p>
      <h2 className="mt-1 mb-1 pr-12 text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
        What can&apos;t you miss?
      </h2>
      <p className="mb-2 text-sm text-muted">
        Tick the sights you&apos;re going for and each day is planned around them. Skip it and
        we&apos;ll pick for you.
      </p>
      <div className="wl-sheet-in flex-1 space-y-6">
        {draft.legs.map((leg, i) => {
          const list = lists[leg.source];
          return (
            <div key={leg.source}>
              {many && (
                <h3 className="mt-3 text-lg leading-none font-extrabold">
                  {cityName(leg.source)}
                  {leg.mustSees.length > 0 && (
                    <span className="text-muted"> · {leg.mustSees.length} picked</span>
                  )}
                </h3>
              )}
              {list === undefined ? (
                <p className="mt-3 text-sm font-semibold text-muted">Loading the list…</p>
              ) : list === null || list.length === 0 ? (
                <p className="mt-3 text-sm font-semibold text-muted">
                  There&apos;s no must-see list for {cityName(leg.source)} yet. We&apos;ll plan its
                  days from your taste.
                </p>
              ) : (
                <MustSeeList
                  mustSees={list}
                  chosen={new Set(leg.mustSees)}
                  onToggle={(place) => onToggle(i, place)}
                />
              )}
            </div>
          );
        })}
      </div>
      <div className="sticky bottom-0 z-10 -mx-5 mt-4 flex items-center gap-2 bg-panel px-5 py-3">
        <button type="button" className={BUTTON.quiet} onClick={onBack}>
          <BackIcon /> Back
        </button>
        <p className="ml-auto text-sm font-semibold text-muted">
          {picked === 0 ? 'None picked' : `${picked} picked`}
        </p>
        <button
          type="button"
          className={`${BUTTON.primary} px-5 py-2.5 text-base`}
          onClick={onDone}
        >
          Plan my {plural} <ArrowIcon />
        </button>
      </div>
    </section>
  );
}
