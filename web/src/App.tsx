import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buildBoard } from './board/board';
import { useReplay } from './board/useReplay';
import { buildCardModel } from './card/model';
import { BoardMap } from './components/BoardMap';
import { AccountSection } from './components/AccountSection';
import { Welcome } from './components/Welcome';
import { BoardPanel } from './components/BoardPanel';
import { FloatingPanel } from './components/FloatingPanel';
import { RefreshIcon } from './components/icons';
import { dayColor } from './components/dayColors';
import { MapView, type OverviewCity } from './components/MapView';
import { MustSeesPanel } from './components/MustSeesPanel';
import { LodgingPanel, PickBar } from './components/LodgingPanel';
import { lodgingDraft, UNNAMED_LODGING, type LodgingDraft } from './plan/lodging';
import { NowNext } from './components/NowNext';
import { NewTrip, type Preview } from './components/NewTrip';
import { ShareLinks } from './components/ShareLinks';
import { SharedTripView } from './components/SharedTripView';
import { CityPicker, DatesPicker, TastePicker } from './components/PreferencesPanel';
import { DayPane } from './components/DayPane';
import { BUTTON, LABEL } from './components/styles';
import { AppBar, DayHeader, DaysRail, TabBar, type Panel, type Tab } from './components/Navigation';
import { TripCardDialog } from './components/TripCardDialog';
import { TripLine } from './components/TripLine';
import { TripOutline } from './components/TripOutline';
import { TripsView } from './components/TripsView';
import { useOfflinePhotos } from './offline/useOfflinePhotos';
import { useOfflineTrip } from './offline/useOfflineTrip';
import { dayView, itemLeg } from './plan/dayView';
import { cityName, nightsLabel, routeName } from './plan/labels';
import { travelDay } from './plan/route';
import { nowAndNext } from './plan/today';
import {
  calendarIndex,
  isOutdated,
  isoDate,
  isPlanned,
  legStart,
  setNote,
  toggleMustSee,
  toggleVisited,
  tripDayIndex,
  withLodging,
  tripDays,
  tripTitle,
  type Trip,
} from './plan/trip';
import { stopKey, useTripPlanner, type Status } from './plan/useTripPlanner';
import type { PackInfo } from './solver/protocol';
import { forkTrip, loadShared, ShareGoneError, shareIdFrom, type SharedTrip } from './sync/share';
import { useCityBuilder } from './plan/useCityBuilder';
import { useAccount, type Account } from './sync/useAccount';

/** How long Play the day stays on each stop. */
const PLAY_STEP_MS = 2200;

export function App() {
  const planner = useTripPlanner();
  const { trip, packs, status, notice } = planner;
  const account = useAccount(planner.syncedChanges);
  const cityBuilder = useCityBuilder(account.api);
  const shared = useSharedTrip();
  const [panel, setPanel] = useState<Panel>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const replay = useReplay();
  const wide = useMedia('(min-width: 640px)');
  // Desktop: a days rail and the day's column beside the map. Below it: the day is a sheet.
  const desktop = useMedia('(min-width: 1024px)');
  const [sheetHeight, setSheetHeight] = useState(420);
  // Where the phone's day header ends, for the map to fit below it.
  const [headerBottom, setHeaderBottom] = useState(76);
  /** The whole route on the map, instead of a day (multi-city trips). */
  const [overview, setOverview] = useState(false);
  /** New trip's sample day in front, shown on the map while picking. */
  const [preview, setPreview] = useState<Preview | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  /** The Today tab: today's day with Now and Next on top, while the trip is on. */
  const [todayTab, setTodayTab] = useState(false);
  /** The Trip tab shows the whole trip as one line, the map following it, instead of a day. */
  const [lineOn, setLineOn] = useState(false);
  /** Where the traveler stays in one city, while it's being set. */
  const [draft, setDraft] = useState<LodgingDraft | null>(null);
  /** Placing the lodging on the map: where the map started, and where its middle is now. */
  const [picking, setPicking] = useState<{ lat: number; lng: number } | null>(null);
  const pickPoint = useRef<{ lat: number; lng: number } | null>(null);

  const today = isoDate(new Date());
  const todayIndex = trip ? tripDayIndex(trip, today) : null;

  // The day on screen: today's while the trip is on, else the first. Reset per trip.
  const [activeDay, setActiveDay] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [dayFor, setDayFor] = useState<string | null>(null);
  if (trip && trip.id !== dayFor) {
    setDayFor(trip.id);
    setActiveDay(todayIndex ?? 0);
    // While the trip is on, it opens on the Today tab.
    setTodayTab(todayIndex !== null);
    setChosen(null);
    setPlaying(false);
  }
  const dayCount = trip ? tripDays(trip) : 0;
  const shownDay = Math.min(activeDay, Math.max(dayCount - 1, 0));
  const view = useMemo(
    () => (trip && isPlanned(trip) ? dayView(trip, shownDay, packs) : null),
    [trip, shownDay, packs],
  );
  const items = useMemo(() => view?.items ?? [], [view]);
  // The clock, ticking each minute so Now and Next keep up while you walk.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const next =
    trip && view && todayIndex === shownDay
      ? (items.find(
          (i) => i.kind === 'stop' && i.stop.end > minutes && !(i.stop.osmId in trip.visited),
        )?.key ?? null)
      : null;
  const todayShown = todayTab && todayIndex !== null && shownDay === todayIndex;
  // The open row: the one chosen on this day, else what's next. On the Today tab Now and Next
  // sit on top, so nothing opens (and scrolls them away) until you pick a stop.
  const current =
    (items.some((i) => i.key === chosen) ? chosen : null) ??
    (!todayShown && items.some((i) => i.key === next) ? next : null);
  const currentItem = items.find((i) => i.key === current) ?? null;
  const firstPart = view?.day.parts[0] ?? null;
  // The city on screen: the current card's, or the day's first.
  const dayLeg = currentItem ? itemLeg(currentItem) : (firstPart?.leg ?? 0);
  // While placing a lodging, the map shows that city.
  const activeLeg = picking && draft ? draft.leg : dayLeg;
  const leg = trip?.legs[activeLeg] ?? null;
  const part = view?.day.parts.find((p) => p.leg === activeLeg) ?? firstPart;
  const pack = leg ? (packs[leg.source] ?? null) : null;
  const overviewCities = useMemo(
    () =>
      trip && trip.legs.length > 1
        ? trip.legs.flatMap((l, i): OverviewCity[] => {
            const info = packs[l.source];
            if (!info) return [];
            const [lng, lat] = info.center;
            return [
              {
                name: cityName(l.source),
                detail: nightsLabel(l.days),
                lat,
                lng,
                color: dayColor(legStart(trip, i)),
              },
            ];
          })
        : null,
    [trip, packs],
  );
  const overviewOn = overview && overviewCities !== null;
  const sources = useMemo(() => trip?.legs.map((l) => l.source) ?? [], [trip?.legs]);
  const offline = useOfflineTrip(sources);
  useOfflinePhotos(
    (trip?.legs ?? []).flatMap((l) =>
      Object.values(l.places).flatMap((p) => (p.photo ? [p.photo.url] : [])),
    ),
  );
  // A travel day's station in the city on screen, for the map.
  const travel =
    trip && view?.day.transfer != null ? travelDay(trip, view.day.transfer, packs) : null;
  const stationPoint = travel ? (activeLeg === view?.day.transfer ? travel.from : travel.to) : null;
  const station = useMemo(
    () =>
      stationPoint
        ? { name: stationPoint.name, lat: stationPoint.lat, lng: stationPoint.lng }
        : null,
    // Rebuilt only when the station itself changes, so the map doesn't refit on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stationPoint?.name, stationPoint?.lat, stationPoint?.lng],
  );

  // Play the day: step through the cards, then stop at the last one.
  useEffect(() => {
    if (!playing) return;
    const index = items.findIndex((i) => i.key === current);
    const following = items[index + 1];
    const timer = setTimeout(() => {
      if (following) setChosen(following.key);
      else setPlaying(false);
    }, PLAY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, items, current]);

  const goToDay = (d: number) => {
    setOverview(false);
    if (d !== todayIndex) setTodayTab(false);
    setActiveDay(d);
    setChosen(null);
    setPlaying(false);
  };
  /** The whole-trip line scrolled to a row: the map shows its day and stop, or the route. */
  const follow = useCallback((d: number, key: string | null, riding: boolean) => {
    setOverview(riding);
    setActiveDay(d);
    setChosen(key);
    setPlaying(false);
  }, []);
  /** Jump to a city: its first full day; its arrival day is one tap to the left. */
  const cityFirstDay = (i: number) => {
    if (!trip) return;
    const start = legStart(trip, i);
    goToDay(i > 0 && (trip.legs[i]?.days ?? 0) > 2 ? start + 1 : start);
  };

  const allTrips = useMemo(
    () => (trip ? [trip, ...planner.trips.filter((t) => t.id !== trip.id)] : planner.trips),
    [trip, planner.trips],
  );
  const board = useMemo(() => buildBoard(allTrips, today), [allTrips, today]);

  // With no trip yet, the app opens on New trip. Your trips still opens: sign-in is in there.
  const firstRun = planner.listed && !trip && !shared.trip;
  const [started, setStarted] = useState(false);
  const welcoming = firstRun && !started && !account.session && panel !== 'trips';
  const shown: Panel =
    shared.trip || welcoming ? null : firstRun && panel !== 'trips' ? 'new' : panel;
  const open = (next: Panel) => {
    setPanel(next);
    setPlaying(false);
    setPreview(null);
    setPicking(null);
    if (next !== 'board') replay.stop();
  };
  // With no trip yet, New trip closes back to the welcome screen, which signed-in people don't get.
  const backToWelcome = account.session ? null : () => setStarted(false);
  const closeNewTrip = firstRun ? backToWelcome : () => open(null);
  const boardMode = shown === 'board';
  const previewing = shown === 'new' && preview !== null;
  const busy = status.kind === 'solving' || status.kind === 'loading';
  const panelOpen = shown !== null;
  /** Room the rail and the day's column take beside the map on desktop. */
  const column = trip ? 72 + 420 : 420;
  const insets = desktop
    ? { top: 64, bottom: 0, left: panelOpen || trip ? column : 0, right: 0 }
    : {
        top: trip ? headerBottom : 0,
        bottom: panelOpen ? 0 : trip ? sheetHeight + 64 : 0,
        left: panelOpen && wide ? 440 : 0,
        right: 0,
      };
  const todayOn = todayIndex !== null;
  const tab: Tab = boardMode ? 'board' : todayShown ? 'today' : 'trip';
  const onTab = (next: Tab) => {
    if (next === 'board') open('board');
    else {
      open(null);
      setTodayTab(next === 'today');
      if (next === 'today' && todayIndex !== null) goToDay(todayIndex);
    }
  };
  const todayState = useMemo(
    () => (todayShown && trip ? nowAndNext(items, minutes, trip.visited) : null),
    [todayShown, trip, items, minutes],
  );
  const openLodging = (legIndex: number) => {
    if (!trip) return;
    setDraft(lodgingDraft(trip, legIndex));
    open('lodging');
  };
  const onPickMove = useCallback((point: { lat: number; lng: number }) => {
    pickPoint.current = point;
  }, []);
  const lodging = leg?.lodging ?? null;
  const mapLodging = useMemo(
    () =>
      lodging && !picking
        ? { name: lodging.name || UNNAMED_LODGING, lat: lodging.lat, lng: lodging.lng }
        : null,
    [lodging, picking],
  );
  const openMustSees = (legIndex: number) => {
    cityFirstDay(legIndex);
    open('mustSees');
  };
  const dayHeader = (floating: boolean) =>
    trip && (
      <DayHeader
        trip={trip}
        day={shownDay}
        today={todayIndex}
        outlineOpen={shown === 'outline'}
        floating={floating}
        onDay={(d) => {
          goToDay(d);
          if (shown === 'outline') open(null);
        }}
        onOutline={() => open(shown === 'outline' ? null : 'outline')}
        {...(floating && { onBottom: setHeaderBottom })}
      />
    );

  return (
    <div className="relative h-dvh overflow-hidden bg-steel text-ink">
      <div className="absolute inset-0">
        {boardMode ? (
          <BoardMap trips={board.trips} replay={replay.state} />
        ) : (
          <MapView
            // The overview spans countries, past any one city's own tiles.
            city={previewing ? preview.source : overviewOn ? null : (leg?.source ?? null)}
            overview={overviewOn && !previewing ? overviewCities : null}
            onCity={cityFirstDay}
            lodging={previewing ? null : mapLodging}
            picking={picking ? { at: picking, onMove: onPickMove } : null}
            plan={previewing ? preview.solved.plan : (leg?.plan ?? null)}
            places={previewing ? preview.solved.places : (leg?.places ?? {})}
            center={(previewing ? packs[preview.source] : pack)?.center ?? null}
            activeDay={previewing ? 0 : (part?.dayIndex ?? 0)}
            dayOffset={previewing || !trip ? 0 : legStart(trip, activeLeg)}
            station={previewing ? null : station}
            current={previewing || currentItem?.kind !== 'stop' ? null : currentItem.stop.place}
            walking={playing}
            insets={insets}
            layout={`${desktop}:${shown === null || shown === 'outline'}:${Math.round(insets.bottom / 80)}`}
            onSelect={(selection) => {
              if (!trip) return;
              setActiveDay(calendarIndex(trip, { leg: activeLeg, dayIndex: selection.dayIndex }));
              setChosen(stopKey(activeLeg, selection.place));
              setPlaying(false);
              if (!wide) setPanel(null);
            }}
          />
        )}
      </div>

      {picking && draft && trip && (
        <div className="pointer-events-none absolute inset-0 z-30">
          <PickBar
            city={cityName(trip.legs[draft.leg]?.source ?? 'demo')}
            onCancel={() => open('lodging')}
            onDone={() => {
              const point = pickPoint.current ?? picking;
              setDraft({ ...draft, point });
              open('lodging');
            }}
          />
        </div>
      )}
      <div className={`pointer-events-none absolute inset-0 ${picking ? 'hidden' : ''}`}>
        {
          <AppBar
            trip={firstRun ? null : trip}
            tab={tab}
            todayOn={todayOn}
            panel={shown}
            canShare={Boolean(trip && isPlanned(trip) && !busy)}
            testCopy={account.testCopy}
            offline={offline}
            onTab={onTab}
            onPanel={open}
            onShare={() => setCardOpen(true)}
          />
        }
        {trip && !firstRun && (
          <DaysRail
            trip={trip}
            day={boardMode ? null : shownDay}
            today={todayIndex}
            overview={overviewOn}
            onDay={(d) => {
              goToDay(d);
              open(null);
            }}
            onOverview={() => {
              setOverview((on) => !on);
              if (boardMode) open(null);
            }}
          />
        )}
        {trip && !desktop && !boardMode && !(panelOpen && shown !== 'outline') && dayHeader(true)}

        {!boardMode && (
          <Notices top={insets.top} left={desktop ? insets.left : 0}>
            {notice && (
              <Notice onDismiss={planner.dismissNotice}>
                That city&apos;s pack isn&apos;t published yet, so this trip uses the fictional demo
                city.
              </Notice>
            )}
            {pack?.demo && trip && (
              <Notice>
                <strong>Demo data.</strong> These places are made up, for trying the planner out.
              </Notice>
            )}
            {trip && isOutdated(trip) && status.kind !== 'solving' && (
              <Notice
                action={
                  <button type="button" className={BUTTON.primary} onClick={planner.refreshPlan}>
                    <RefreshIcon /> Refresh
                  </button>
                }
              >
                The planner has improved since this plan was made. Your kept stops, notes and visits
                stay.
              </Notice>
            )}
            {trip?.legs.some((l) => l.plan?.warnings.some((w) => w.kind === 'pickUnplaced')) && (
              <Notice>
                One of your must-sees couldn&apos;t fit (closed on the trip&apos;s days, or too much
                in one day). Try another pace or more days.
              </Notice>
            )}
            {trip?.legs.some((l) => l.plan?.warnings.some((w) => w.kind === 'pinUnplaced')) && (
              <Notice>
                A kept stop couldn&apos;t fit its day (closed that day, or the day is full). Let one
                go or try another pace.
              </Notice>
            )}
            {shared.error && <Notice onDismiss={shared.close}>{shared.error}</Notice>}
            <StatusNotice status={status} />
          </Notices>
        )}

        {trip && !boardMode && !previewing && (
          <DayPane
            variant={desktop ? 'column' : 'sheet'}
            day={shownDay}
            {...(desktop && { header: dayHeader(false) })}
            {...(!todayShown && { onLine: setLineOn })}
            {...(lineOn &&
              !todayShown && {
                line: (
                  <TripLine
                    trip={trip}
                    packs={packs}
                    day={shownDay}
                    // What was picked, not what's next: the line shouldn't pull to Next up.
                    current={chosen}
                    today={todayIndex}
                    onFollow={follow}
                    onOpen={(d, key) => {
                      setLineOn(false);
                      goToDay(d);
                      setChosen(key);
                    }}
                  />
                ),
              })}
            {...(todayState &&
              trip && {
                lead: (
                  <NowNext
                    today={todayState}
                    minutes={minutes}
                    color={dayColor(shownDay)}
                    onVisited={(stop, at) =>
                      planner.updateDetails((t) =>
                        toggleVisited(t, stop, at, t.legs[at.leg]?.places[stop.place]),
                      )
                    }
                    onShow={(key) => {
                      setChosen(key);
                      setPlaying(false);
                    }}
                  />
                ),
              })}
            onAdjust={() => open('adjust')}
            onHeight={setSheetHeight}
            trip={trip}
            view={view}
            packs={packs}
            changed={planner.changed}
            current={current}
            next={next}
            busy={busy}
            playing={playing}
            onPlay={() => {
              if (!playing && (current === null || current === items[items.length - 1]?.key)) {
                setChosen(items[0]?.key ?? null);
              }
              setPlaying(!playing);
            }}
            onRestOfToday={
              shownDay === todayIndex && part && currentItem?.kind !== 'transfer'
                ? (adjust) => {
                    setPlaying(false);
                    setLocationError(null);
                    if (adjust !== 'here') {
                      planner.restOfToday(part, adjust);
                      return;
                    }
                    // GPS works with no signal, so this stays offline too.
                    navigator.geolocation.getCurrentPosition(
                      ({ coords }) =>
                        planner.restOfToday(part, 'here', {
                          lat: coords.latitude,
                          lng: coords.longitude,
                        }),
                      (error) => setLocationError(locationMessage(error)),
                      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
                    );
                  }
                : null
            }
            shift={
              locationError
                ? { text: locationError, onUndo: null, onClose: () => setLocationError(null) }
                : planner.shift
                  ? {
                      text: planner.shift.text,
                      onUndo: planner.undoShift,
                      onClose: planner.dismissShift,
                    }
                  : null
            }
            onCurrent={(key) => {
              setChosen(key);
              setPlaying(false);
            }}
            onPin={planner.togglePin}
            onRemove={planner.removeStop}
            onMove={(move) => {
              setPlaying(false);
              planner.moveStop(move);
            }}
            onNote={(osmId, note) => planner.updateDetails((t) => setNote(t, osmId, note))}
            onVisited={(stop, at) =>
              planner.updateDetails((t) =>
                toggleVisited(t, stop, at, t.legs[at.leg]?.places[stop.place]),
              )
            }
            onTransfer={planner.updateTransfer}
            onLodging={openLodging}
          />
        )}
        {trip && !firstRun && (shown === null || shown === 'outline' || shown === 'board') && (
          <TabBar tab={tab} todayOn={todayOn} onTab={onTab} />
        )}
        {shown === 'outline' && trip && (
          <FloatingPanel
            rail={Boolean(trip && !firstRun)}
            title="The whole trip"
            onClose={() => open(null)}
          >
            <TripOutline
              trip={trip}
              packs={packs}
              day={shownDay}
              today={todayIndex}
              canShare={Boolean(isPlanned(trip) && !busy)}
              offline={offline}
              onDay={(d) => {
                goToDay(d);
                open(null);
              }}
              onMustSees={openMustSees}
              onLodging={(i) => {
                cityFirstDay(i);
                openLodging(i);
              }}
              onOverview={() => {
                setOverview(true);
                if (!desktop) open(null);
              }}
              onAdjust={() => open('adjust')}
              onShare={() => setCardOpen(true)}
              onTrips={() => open('trips')}
            />
          </FloatingPanel>
        )}

        {welcoming && <Welcome account={account} onStart={() => setStarted(true)} />}
        {shown === 'trips' && (
          <FloatingPanel
            rail={Boolean(trip && !firstRun)}
            title="Your trips"
            onClose={() => open(null)}
          >
            <TripsView
              trips={planner.trips}
              openId={trip?.id ?? null}
              onNew={() => open('new')}
              onOpen={(id) => {
                planner.openTrip(id);
                open(null);
              }}
              onDelete={(t) => {
                const title = tripTitle(t, routeName(t));
                const where = account.session ? 'from all your devices' : 'from this device';
                if (window.confirm(`Delete “${title}” ${where}?`)) {
                  void planner.removeTrip(t.id);
                }
              }}
            />
            <AccountSection account={account} />
          </FloatingPanel>
        )}
        {shown === 'new' && (
          <FloatingPanel rail={Boolean(trip && !firstRun)} title="New trip" onClose={closeNewTrip}>
            <NewTrip
              solveSample={planner.solveSample}
              loadPack={planner.loadPack}
              onPreview={setPreview}
              cityBuilder={cityBuilder}
              onCancel={firstRun ? null : () => open('trips')}
              onDone={(fresh) => {
                // Must-sees were picked in New trip, so the first plan is built around them.
                planner.createTrip(fresh);
                open(null);
              }}
            />
            {firstRun && <AccountSection account={account} />}
          </FloatingPanel>
        )}
        {shown === 'mustSees' && trip && (
          <FloatingPanel
            rail={Boolean(trip && !firstRun)}
            title="Must-sees"
            onClose={() => open(null)}
          >
            <MustSeesPanel
              trip={trip}
              legIndex={activeLeg}
              mustSees={leg ? (packs[leg.source]?.mustSees ?? []) : []}
              busy={busy}
              onCity={cityFirstDay}
              onToggle={(place) => planner.updateInputs((t) => toggleMustSee(t, activeLeg, place))}
              onDone={() => open(null)}
            />
          </FloatingPanel>
        )}
        {shown === 'adjust' && trip && (
          <FloatingPanel
            rail={Boolean(trip && !firstRun)}
            title="Adjust the trip"
            onClose={() => open(null)}
          >
            <div className="space-y-6 px-5 pt-5 pb-8">
              <h2 className="pr-12 text-3xl leading-none font-extrabold tracking-tight [font-stretch:90%]">
                Adjust
              </h2>
              <p className="-mt-3 text-sm text-muted">The plan updates as you change things.</p>
              <label className={`${LABEL} block text-muted`}>
                Name
                <input
                  className="mt-1.5 block w-full rounded border-2 border-ink bg-sheet px-3 py-2 text-base font-semibold tracking-normal text-ink normal-case"
                  placeholder={tripTitle({ ...trip, title: '' }, routeName(trip))}
                  value={trip.title}
                  onChange={(e) => planner.updateDetails((t) => ({ ...t, title: e.target.value }))}
                />
              </label>
              <section>
                <h3 className={`${LABEL} mb-2 text-muted`}>Where</h3>
                <CityPicker trip={trip} onChange={planner.updateInputs} />
              </section>
              <section>
                <h3 className={`${LABEL} mb-2 text-muted`}>When</h3>
                <DatesPicker trip={trip} onChange={planner.updateInputs} />
              </section>
              <TastePicker trip={trip} onChange={planner.updateInputs} />
            </div>
          </FloatingPanel>
        )}
        {shown === 'lodging' && trip && draft && (
          <FloatingPanel
            rail={Boolean(trip && !firstRun)}
            title="Where you're staying"
            onClose={() => open(null)}
          >
            <LodgingPanel
              trip={trip}
              draft={draft}
              info={packs[trip.legs[draft.leg]?.source ?? 'demo'] ?? null}
              busy={busy}
              search={planner.searchPlaces}
              onDraft={setDraft}
              onPick={(at) => {
                pickPoint.current = at;
                setPanel(null);
                setPicking(at);
              }}
              onSave={(lodging) => {
                planner.updateInputs((t) => withLodging(t, draft.leg, lodging));
                setDraft(null);
                open(null);
              }}
            />
          </FloatingPanel>
        )}
        {shown === 'board' && (
          <FloatingPanel
            rail={Boolean(trip && !firstRun)}
            aboveTabs
            title="Travel board"
            onClose={() => open(null)}
          >
            <BoardPanel
              board={board}
              replay={replay.state}
              onReplay={replay.start}
              onToggleReplay={replay.toggle}
              onStopReplay={replay.stop}
            />
          </FloatingPanel>
        )}

        {shared.trip && (
          <FloatingPanel
            rail={Boolean(trip && !firstRun)}
            title="Shared trip"
            onClose={shared.close}
          >
            <SharedTripView
              shared={shared.trip}
              onMakeMine={() => {
                if (!shared.trip) return;
                planner.adoptTrip(forkTrip(shared.trip, crypto.randomUUID(), new Date()));
                shared.close();
              }}
            />
          </FloatingPanel>
        )}

        {pack && (
          <p className="pointer-events-auto absolute right-3 bottom-1 hidden text-[10px] text-muted sm:block">
            Places: {pack.attribution}.{' '}
            {account.session ? 'Trips sync to your account.' : 'Trips stay on this device.'}
          </p>
        )}
      </div>

      {cardOpen && trip && pack && (
        <CardDialog trip={trip} pack={pack} account={account} onClose={() => setCardOpen(false)} />
      )}
    </div>
  );
}

/** Small messages floating over the map, under the header. */
function Notices({ top, left, children }: { top: number; left: number; children: ReactNode }) {
  return (
    <div
      className="absolute right-2.5 z-10 mx-auto flex max-w-md flex-col gap-2"
      style={{ top: top + 8, left: left + 10 }}
    >
      {children}
    </div>
  );
}

function Notice({
  children,
  action,
  onDismiss,
}: {
  children: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <div className="wl-drop-in pointer-events-auto flex items-center gap-3 rounded-[16px] bg-notice px-4 py-2.5 text-sm shadow-[0_3px_0_#e8d9a6,0_10px_24px_-14px_rgb(0_0_0/0.5)]">
      <p className="flex-1">{children}</p>
      {action}
      {onDismiss && (
        <button type="button" aria-label="Dismiss" className="font-bold" onClick={onDismiss}>
          ✕
        </button>
      )}
    </div>
  );
}

/** Planning progress: a station rides along a line while the worker solves. */
function StatusNotice({ status }: { status: Status }) {
  if (status.kind === 'ready') return null;
  if (status.kind === 'error') {
    return (
      <p
        role="alert"
        className="pointer-events-auto rounded-[16px] bg-alert-soft px-4 py-2.5 text-sm text-alert"
      >
        {status.message}
      </p>
    );
  }
  return (
    <div
      role="status"
      className="wl-drop-in mx-auto flex items-center gap-3 rounded-full bg-sheet px-4 py-2 shadow-[0_3px_0_var(--color-rail)]"
    >
      <span className="relative h-1.5 w-16 rounded-full bg-rail">
        <span className="wl-ride absolute -top-[3px] left-0 h-3 w-3 rounded-full border-[3px] border-ink bg-sheet" />
      </span>
      <span className="text-sm font-bold">
        {status.kind === 'loading' ? 'Loading the city…' : 'Planning…'}
      </span>
    </div>
  );
}

/** Whether a media query matches, following changes (window resized, phone rotated). */
function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const change = () => setMatches(list.matches);
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, [query]);
  return matches;
}

function CardDialog({
  trip,
  pack,
  account,
  onClose,
}: {
  trip: Trip;
  pack: PackInfo;
  account: Account;
  onClose: () => void;
}) {
  const model = useMemo(
    () =>
      buildCardModel(trip, {
        city: routeName(trip),
        attribution: pack.attribution,
        demo: pack.demo,
      }),
    [trip, pack],
  );
  return model ? (
    <TripCardDialog model={model} onClose={onClose}>
      {!pack.demo && <ShareLinks trip={trip} account={account} />}
    </TripCardDialog>
  ) : null;
}

/** A share link this page was opened with (`/?s={shareId}`), loaded for a read-only look. */
function useSharedTrip() {
  const [shareId] = useState(() => shareIdFrom(location.search));
  const [trip, setTrip] = useState<SharedTrip | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!shareId) return;
    loadShared(shareId)
      .then(setTrip)
      .catch((e: unknown) =>
        setError(
          e instanceof ShareGoneError
            ? 'That shared trip isn’t there any more. Its owner may have stopped sharing it.'
            : 'Couldn’t open the shared trip. Check you’re online and try the link again.',
        ),
      );
  }, [shareId]);
  return {
    trip,
    error,
    close: () => {
      setTrip(null);
      setError(null);
      const url = new URL(location.href);
      url.searchParams.delete('s');
      history.replaceState(null, '', url);
    },
  };
}

function locationMessage(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) {
    return 'Location is off for Wonderlust, so the plan can’t start from where you are. Turn it on in your browser’s site settings.';
  }
  return 'Couldn’t find where you are just now. Try again in a moment, or use another change.';
}
