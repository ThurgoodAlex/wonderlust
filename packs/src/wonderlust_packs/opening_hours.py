"""Parse the common subset of OSM ``opening_hours`` into weekly time ranges.

Supported: ``24/7``, weekday lists and ranges (``Mo-Fr``, ``Mo,We``), time ranges including
past midnight (``18:00-02:00``), ``off``/``closed`` and ``;``-separated rules where later rules
override earlier ones for the days they name. Public-holiday (``PH``/``SH``) rules are dropped,
since a pack has no holiday calendar. Anything else (months, dates, week numbers, sunrise,
``||`` fallbacks, comments) makes the whole value unparseable, and the raw text is kept instead.
"""

import re

WEEKDAYS = ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
MINUTES_PER_DAY = 24 * 60

# (weekday 0=Monday, opens minute of day, closes minute of day). ``closes`` may exceed 1440
# when a range runs past midnight.
Interval = tuple[int, int, int]

_TIME_RANGE = re.compile(r"^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})\+?$")
_DAY_TOKEN = re.compile(r"^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$")
_HOLIDAY_RULE = re.compile(r"^(PH|SH)\b")


class UnsupportedHours(ValueError):
    pass


def parse_opening_hours(value: str) -> list[Interval] | None:
    """Return sorted weekly intervals, or ``None`` if the value uses unsupported syntax."""
    try:
        return _parse(value)
    except UnsupportedHours:
        return None


def _parse(value: str) -> list[Interval]:
    text = value.strip()
    if not text or "||" in text or '"' in text:
        raise UnsupportedHours(value)
    if text == "24/7":
        return [(day, 0, MINUTES_PER_DAY) for day in range(7)]

    by_day: dict[int, list[tuple[int, int]]] = {}
    for raw_rule in text.split(";"):
        rule = raw_rule.strip()
        if not rule or _HOLIDAY_RULE.match(rule):
            continue
        days, ranges = _parse_rule(rule)
        for day in days:
            by_day[day] = ranges
    return sorted((day, start, end) for day, ranges in by_day.items() for start, end in ranges)


def _parse_rule(rule: str) -> tuple[list[int], list[tuple[int, int]]]:
    parts = rule.split(None, 1)
    first = parts[0]
    if _looks_like_days(first):
        days = _parse_days(first)
        rest = parts[1].strip() if len(parts) > 1 else ""
    else:
        days = list(range(7))
        rest = rule
    if not rest:
        raise UnsupportedHours(rule)
    if rest.lower() in {"off", "closed"}:
        return days, []
    if rest == "24/7" or rest == "00:00-24:00":
        return days, [(0, MINUTES_PER_DAY)]
    return days, [_parse_time_range(token.strip()) for token in rest.split(",")]


def _looks_like_days(token: str) -> bool:
    return bool(token) and token[:2] in WEEKDAYS


def _parse_days(selector: str) -> list[int]:
    days: list[int] = []
    for token in selector.split(","):
        match = _DAY_TOKEN.match(token)
        if not match:
            raise UnsupportedHours(selector)
        start = WEEKDAYS.index(match.group(1))
        end = WEEKDAYS.index(match.group(2)) if match.group(2) else start
        span = (end - start) % 7
        days.extend((start + offset) % 7 for offset in range(span + 1))
    return days


def _parse_time_range(token: str) -> tuple[int, int]:
    match = _TIME_RANGE.match(token)
    if not match:
        raise UnsupportedHours(token)
    h1, m1, h2, m2 = (int(group) for group in match.groups())
    if h1 > 24 or h2 > 48 or m1 > 59 or m2 > 59:
        raise UnsupportedHours(token)
    start = h1 * 60 + m1
    end = h2 * 60 + m2
    if end <= start:
        end += MINUTES_PER_DAY
    return start, end
