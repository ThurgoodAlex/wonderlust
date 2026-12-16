# packs

Python pipeline that builds Wonderlust city packs from OpenStreetMap (see PRD §4.1). Standard
library only.

```sh
uv sync                     # install
uv run build-pack prague    # build packs/build/prague.v1.json
uv run pytest               # test
uv run ruff check .         # lint
uv run ruff format .        # format
```

`build-pack` caches the Overpass places response in `packs/build/raw/<city>/` (gitignored), so a
rebuild after a code change needs no network. It reads the walking network from
`packs/build/raw/<city>/walking.opl`, made with osmium from a BBBike or Geofabrik extract (see the workflow
for the exact commands). Pass `--refresh` to download fresh places and
`--out ../web/public/packs` to copy the pack where the app serves it. The build fails if the
pack is over 3 MB gzipped.

Cloud dev sessions can't reach OSM servers, so packs are normally built by the **Build city
pack** GitHub Action (Actions → Build city pack → Run workflow). It pushes the pack to a
`pack/<city>-<what>-<date>` branch, with the build stats in the commit message, ready for a pull
request. Its **What to build** input picks the pack, the map tiles, or both.

The map tiles are the city's offline street map: OpenMapTiles-schema vector tiles for the city's
box, zooms 0 to 14, built from the same extract with [Planetiler](https://github.com/onthegomap/planetiler)
into one `web/public/packs/<city>.v1.pmtiles` file (Prague: 15 MB). Only the layers the app's map
style draws are kept. See [ADR-016](../docs/adr/0016-offline-map-tiles.md).

## Pipeline

1. **Fetch**: named candidate places plus `place=suburb|quarter` nodes within the city boundary
   relation, from Overpass (`overpass.py`), and every `highway=*` way in the city's box, from a
   BBBike or Geofabrik extract in OPL format (`opl.py`).
2. **Filter** (`categories.py`, `places.py`): map tags to a category, skip private and unnamed
   places, keep only notable memorials and churches (Wikidata, Wikipedia or heritage tags), and
   merge duplicates (same name and category within 75 m, keeping the better-tagged copy).
3. **Enrich**: parse `opening_hours` (`opening_hours.py`), add quality signals and a chain flag,
   name the neighborhood (nearest suburb or quarter node, `neighborhoods.py`), and route walking
   distances to each place's 30 nearest places over the footpath network (`walking.py`).
4. **Pack** (`pack.py`): write compact JSON and check the size target.
5. **Must-see** (`must_see.py`): rank places by fame, the same way in every city: Wikipedia
   language editions (Wikidata sitelinks) plus English Wikipedia page views, only for places
   whose Wikidata item is the place itself (it has coordinates near it), with venues a little
   lower. Up to 20 are flagged, one per item and none named after a nearby pick, and none under
   45% of the top score. `must-sees/overrides.toml` adds or removes the odd place by OSM id.
   The signals are fetched in the Build city pack workflow and saved to `must-sees/<city>.json`;
   `uv run rank-must-sees prague ../web/public/packs/prague.v1.json` re-ranks a pack from
   them offline. `tests/test_pack_quality.py` fails if a city's icons drop off the list.

## Pack format (v1)

```jsonc
{
  "id": "prague@v1",
  "city": "Prague",
  "osmTimestamp": "2026-12-14T21:00:00Z", // OSM data as of this time
  "attribution": "© OpenStreetMap contributors, available under the ODbL 1.0",
  "bbox": [minLat, minLng, maxLat, maxLng],
  "walking": { "metersPerMinute": 75, "detourFactor": 1.3, "neighborsPerPlace": 30 },
  "neighborhoods": [{ "name": "Vinohrady", "lat": 50.07, "lng": 14.44 }],
  "places": [
    {
      "osmId": "node/123",                 // always a real OSM element
      "name": "…",
      "lat": 50.08, "lng": 14.42,          // 5 decimals (~1 m)
      "category": "bookshop",              // see categories.py
      "neighborhood": 0,                   // index into neighborhoods
      "chain": false,                      // has a brand tag
      "mustSee": true,                     // only on the city's ranked must-sees (must_see.py)
      "openingHours": "Mo-Fr 10:00-18:00", // raw OSM value or null
      "hours": [[0, 600, 1080]],           // [weekday 0=Mon, opens, closes] in minutes; null = unknown
      "signals": { "wikidata": false, "wikipedia": false, "website": true, "openingHours": true,
                   "heritage": false, "touristAttraction": false, "tagCount": 9 },
      "fee": false,                        // entry costs money (OSM fee/charge); only when tagged
      "cuisine": ["czech"],                // only for places with a cuisine tag
      "walk": [12, 140, 40, 310]           // flat [placeIndex, meters, …], nearest first
    }
  ]
}
```

Walking time between two places is `walk` meters ÷ `metersPerMinute` when the pair is listed;
otherwise straight-line distance × `detourFactor` ÷ `metersPerMinute`. `closes` can exceed 1440
when a place is open past midnight, and `hours: []` means parsed and always closed. Public-holiday
rules are ignored, and elevation and stairs are not modelled yet.
