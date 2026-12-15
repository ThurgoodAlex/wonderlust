import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parsePack, type CityPack } from '@wonderlust/engine';

const PACKS_DIR = fileURLToPath(new URL('../../web/public/packs/', import.meta.url));

const cache = new Map<string, CityPack>();

/** Load and validate a real city pack from web/public/packs/ (e.g. `prague.v1`). */
export function loadPack(name: string): CityPack {
  let pack = cache.get(name);
  if (!pack) {
    pack = parsePack(JSON.parse(readFileSync(`${PACKS_DIR}${name}.json`, 'utf8')));
    cache.set(name, pack);
  }
  return pack;
}
