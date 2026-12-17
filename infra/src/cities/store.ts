// What the API keeps about on-demand cities (ADR-019). The build Lambda (Python) updates the
// same item as the build moves along; this side only reads it, claims it and counts requests.

export type CityStatus = 'queued' | 'building' | 'ready' | 'failed';

export interface CityRecord {
  /** `r{OSM relation id}`, e.g. `r62428`. */
  readonly id: string;
  readonly status: CityStatus;
  /** Who asked first. Not shown to anyone else. */
  readonly requestedBy: string;
  /** Server time of the last change to this item, ISO. */
  readonly updatedAt: string;
  /** `quick` once a quick pack is served. */
  readonly stage?: string;
  /** The pack's build id, once ready. */
  readonly build?: string;
  readonly name?: string;
  /** Why a build failed, in words for the traveler. */
  readonly reason?: string;
}

export interface CityStore {
  getCity(id: string): Promise<CityRecord | null>;
  /**
   * Save `city` if no item exists for its id, or the existing one failed before `retryBefore`
   * (so a failed city can be asked for again later). Returns whether this call saved it.
   */
  claimCity(city: CityRecord, retryBefore: string): Promise<boolean>;
  /** Remove a city that was claimed but then refused by a cap. Only if still `queued`. */
  releaseCity(id: string): Promise<void>;
  /** Add one to the counter `key` unless it is already at `max`. Returns whether it counted. */
  takeSlot(key: string, max: number): Promise<boolean>;
  /** Give back a slot taken earlier in the same request. */
  returnSlot(key: string): Promise<void>;
}
