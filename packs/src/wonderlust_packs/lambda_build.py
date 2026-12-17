"""AWS Lambda entry for on-demand cities: build a quick pack and publish it (ADR-019).

The API writes a city item with ``status = queued``; the table's stream invokes this with that
change. It builds the city with ``build-pack --quick`` (Overpass and Wikidata alone, no OSM
extract), uploads the pack and a small ``city.json`` for the app to read, and records the
result on the same item. The pack builder has no dependencies; ``boto3`` ships with the Lambda
runtime and is only imported when talking to AWS.
"""

import contextlib
import io
import json
import os
import urllib.error
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from typing import Any, Protocol

from . import cli
from .cities import BUILD_DIR, get_city
from .pack import ATTRIBUTION

PACK_CACHE = "public, max-age=31536000, immutable"
# The app asks again for this one whenever it opens a trip in the city.
CITY_CACHE = "no-cache"

BUSY = "The map data service is busy. Please try again in a few minutes."
NOT_A_CITY = "That place couldn't be found in OpenStreetMap as a city."


class Ports(Protocol):
    def put_object(self, key: str, body: bytes, content_type: str, cache_control: str) -> None: ...

    def set_state(self, slug: str, **fields: str | int) -> None: ...


def handler(event: Mapping[str, Any], _context: object = None) -> None:
    """One call per stream batch; only newly queued cities are built."""
    ports = AwsPorts()
    for record in event.get("Records", []):
        image = record.get("dynamodb", {}).get("NewImage", {})
        if image.get("status", {}).get("S") != "queued":
            continue
        build_city(image["PK"]["S"].removeprefix("CITY#"), ports)


def build_city(
    slug: str,
    ports: Ports,
    run: Callable[[list[str]], int] = cli.main,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> bool:
    """Build and publish a quick pack for ``slug``. Returns whether it is now ready."""
    ports.set_state(slug, status="building", stage="places", updatedAt=_iso(now()))
    log = io.StringIO()
    try:
        with contextlib.redirect_stderr(log):
            code = run([slug, "--quick", "--refresh"])
        if code != 0:
            raise QualityError(_problems(log.getvalue()))
        city = get_city(slug)
        pack = (BUILD_DIR / f"{slug}.v1.json").read_bytes()
        build = now().strftime("%Y%m%d%H%M%S")
        pack_key = f"cities/{slug}/{build}.v1.json"
        ports.put_object(pack_key, pack, "application/json", PACK_CACHE)
        info = {
            "id": slug,
            "name": city.name,
            "country": city.country,
            "bbox": city.bbox,
            "stage": "quick",
            "build": build,
            "pack": pack_key,
            "builtAt": _iso(now()),
            "attribution": ATTRIBUTION,
        }
        ports.put_object(
            f"cities/{slug}/city.json", json.dumps(info).encode(), "application/json", CITY_CACHE
        )
    except Exception as error:
        print(f"{slug}: {type(error).__name__}: {error}", flush=True)
        ports.set_state(slug, status="failed", reason=_reason(error), updatedAt=_iso(now()))
        return False
    ports.set_state(
        slug,
        status="ready",
        stage="quick",
        build=build,
        name=city.name,
        reason="",
        updatedAt=_iso(now()),
    )
    return True


class QualityError(Exception):
    """The build ran but its pack didn't pass the quality gate (or had nothing to build)."""


def _problems(log: str) -> str:
    lines = [line for line in log.splitlines() if line.startswith("Quality check failed: ")]
    if lines:
        return "; ".join(line.removeprefix("Quality check failed: ") for line in lines)
    return "no places found"


def _reason(error: Exception) -> str:
    """What the app shows: short, no internals."""
    if isinstance(error, QualityError):
        return f"Not enough to plan with yet: {error}."
    if isinstance(error, ValueError):  # unknown relation, no name or country
        return NOT_A_CITY
    if isinstance(error, (RuntimeError, urllib.error.URLError, TimeoutError, ConnectionError)):
        return BUSY
    return "Something went wrong setting this city up."


def _iso(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


class AwsPorts:
    """S3 for packs, DynamoDB for the city's state. Clients are made on first use."""

    def __init__(self) -> None:
        self._s3: Any = None
        self._db: Any = None
        self.bucket = os.environ["PACKS_BUCKET"]
        self.table = os.environ["TABLE_NAME"]

    def put_object(self, key: str, body: bytes, content_type: str, cache_control: str) -> None:
        import boto3

        self._s3 = self._s3 or boto3.client("s3")
        self._s3.put_object(
            Bucket=self.bucket,
            Key=key,
            Body=body,
            ContentType=content_type,
            CacheControl=cache_control,
        )

    def set_state(self, slug: str, **fields: str | int) -> None:
        import boto3

        self._db = self._db or boto3.client("dynamodb")
        names = {f"#f{i}": name for i, name in enumerate(fields)}
        values = {
            f":v{i}": {"N": str(v)} if isinstance(v, int) else {"S": v}
            for i, v in enumerate(fields.values())
        }
        self._db.update_item(
            TableName=self.table,
            Key={"PK": {"S": f"CITY#{slug}"}, "SK": {"S": "STATE"}},
            UpdateExpression="SET " + ", ".join(f"#f{i} = :v{i}" for i in range(len(fields))),
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=values,
        )


# Lambda's /tmp is the only writable folder; the builder reads this at import (cities.py).
