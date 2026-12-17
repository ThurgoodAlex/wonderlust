"""``check-pack <pack.json>``: the automatic quality gate an on-demand pack must pass (ADR-019).

Curated packs are reviewed by a person. Packs built for whoever asks are not, so before one is
served it has to look like a city a day can be planned in. A failed check prints why; the app
shows that reason instead of a thin or broken plan. The eval sanity checks on two standard
trips run separately, from ``evals/`` (they need the TypeScript engine).
"""

import argparse
import json
import sys
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .pack import (
    MAX_COMPRESSED_BYTES,
    MIN_HOURS_PARSE_RATE,
    compressed_size,
    hours_parse_rate,
    serialize,
)

# A few days need a few dozen sights and, with three meals a day, plenty of places to eat.
MIN_PLACES = 150
MIN_FOOD = 15
FOOD_CATEGORIES = frozenset({"cafe", "restaurant"})  # the engine's FOOD_CATEGORIES
# Days are planned around must-sees; a city with fewer has too little on Wikipedia to rank.
MIN_MUST_SEES = 5
# Without footpath routes walks fall back to straight-line estimates: fine for a quick pack, but
# a sign the walking network was missing for a full one.
MIN_ROUTED_SHARE = 0.9


def check_pack(pack: Mapping[str, Any], *, routed: bool) -> list[str]:
    """Reasons the pack shouldn't be served, in words a traveler can read; empty if it passes."""
    places = pack["places"]
    problems = []
    if len(places) < MIN_PLACES:
        problems.append(f"only {len(places)} places to visit (needs {MIN_PLACES})")
    food = sum(1 for p in places if p["category"] in FOOD_CATEGORIES)
    if food < MIN_FOOD:
        problems.append(f"only {food} cafés and restaurants (needs {MIN_FOOD})")
    must_sees = sum(1 for p in places if p.get("mustSee"))
    if must_sees < MIN_MUST_SEES:
        problems.append(f"only {must_sees} well-known sights (needs {MIN_MUST_SEES})")
    if (rate := hours_parse_rate(dict(pack))) < MIN_HOURS_PARSE_RATE:
        problems.append(f"only {rate:.0%} of opening hours could be read")
    if routed and places:
        share = sum(1 for p in places if p["walk"]) / len(places)
        if share < MIN_ROUTED_SHARE:
            problems.append(f"walking routes for only {share:.0%} of places")
    if (size := compressed_size(serialize(dict(pack)))) > MAX_COMPRESSED_BYTES:
        problems.append(f"pack too big ({size:,} bytes gzipped)")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="check-pack", description=__doc__)
    parser.add_argument("pack", type=Path)
    parser.add_argument("--routed", action="store_true", help="a full pack: walking is routed")
    args = parser.parse_args(argv)
    pack = json.loads(args.pack.read_text(encoding="utf-8"))
    problems = check_pack(pack, routed=args.routed)
    for problem in problems:
        print(f"Quality check failed: {problem}", file=sys.stderr)
    if not problems:
        print(f"{pack['city']} passed the quality check", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
