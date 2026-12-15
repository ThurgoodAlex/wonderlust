import { haversineMeters } from '@wonderlust/engine';

// Placeholder for M0. Proves web/ can import the engine package; real UI starts in M3.
const sampleWalkMeters = Math.round(
  haversineMeters({ lat: 50.0875, lng: 14.4213 }, { lat: 50.0865, lng: 14.4114 }),
);

export function App() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-stone-50 p-8 text-stone-800">
      <h1 className="text-4xl font-semibold tracking-tight text-teal-800">Wonderlust</h1>
      <p className="max-w-md text-center text-stone-600">
        A local-first trip planner for solo travelers. Real places, realistic days, and a reason for
        every stop.
      </p>
      <p className="rounded-full bg-teal-100 px-4 py-1 text-sm text-teal-900">
        Coming soon · engine check: Old Town Square → Charles Bridge is {sampleWalkMeters} m
      </p>
    </main>
  );
}
