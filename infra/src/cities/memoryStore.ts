import type { CityRecord, CityStore } from './store';

/** An in-memory CityStore with the DynamoDB one's semantics, for tests and the local API. */
export class MemoryCityStore implements CityStore {
  readonly cities = new Map<string, CityRecord>();
  readonly slots = new Map<string, number>();

  async getCity(id: string): Promise<CityRecord | null> {
    return this.cities.get(id) ?? null;
  }

  async claimCity(city: CityRecord, retryBefore: string): Promise<boolean> {
    const existing = this.cities.get(city.id);
    if (existing && !(existing.status === 'failed' && existing.updatedAt < retryBefore)) {
      return false;
    }
    this.cities.set(city.id, city);
    return true;
  }

  async releaseCity(id: string): Promise<void> {
    if (this.cities.get(id)?.status === 'queued') this.cities.delete(id);
  }

  async takeSlot(key: string, max: number): Promise<boolean> {
    const count = this.slots.get(key) ?? 0;
    if (count >= max) return false;
    this.slots.set(key, count + 1);
    return true;
  }

  async returnSlot(key: string): Promise<void> {
    this.slots.set(key, Math.max(0, (this.slots.get(key) ?? 0) - 1));
  }
}
