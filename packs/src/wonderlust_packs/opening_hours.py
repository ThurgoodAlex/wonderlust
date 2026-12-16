"""Parse the common subset of OSM ``opening_hours`` into weekly time ranges.

Supported: ``24/7``, weekday lists and ranges (``Mo-Fr``, ``Mo,We``, ``Mo-Th, Su``), time ranges
including past midnight (``18:00-02:00``), ``off``/``closed`` and rules separated by ``;`` (or by
``,`` before a weekday, as many US places are tagged) where later rules override earlier ones for
the days they name. Public holidays (``PH``/``SH``) and closed dates (``Dec 25 off``) are
dropped, since a pack has no calendar. Sun times are read as fixed, conservative clock times
(dawn and sunrise 07:00, sunset and dusk 18:00). Anything else (seasons, dated hours, ``||``
fallbacks, comments) makes the whole value unparseable, and the raw text is kept instead.
"""

import re

WEEKDAYS = ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
MINUTES_PER_DAY = 24 * 60

# (weekday 0=Monday, opens minute of day, closes minute of day). ``closes`` may exceed 1440
# when a range runs past midnight.
Interval = tuple[int, int, int]

_TIME_RANGE = re.compile(r"^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})\+?$")
_DAY_TOKEN = re.compile(r"^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$")
_HOLIDAYS = ("PH", "SH")
_MONTHS = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec"
# "Dec 25 off", "Nov Th[4] off", "Jan 01,Dec 31 closed": one-off closures.
_CLOSED_DATES = re.compile(rf"^(?:{_MONTHS})\b[^:]*\b(?:off|closed)$")
_DAY = r"(?:Mo|Tu|We|Th|Fr|Sa|Su|PH|SH)"
# "Mo-Fr 07:00-18:00, Sa-Su 08:00-18:00": a comma after hours, before days, starts a new rule.
_COMMA_BEFORE_RULE = re.compile(rf"(?<=[\d+fd]),\s*(?={_DAY}\b)")
# "Mo-Th, Su": spaces inside a day list.
_SPACED_DAY_LIST = re.compile(rf"(?<=Mo|Tu|We|Th|Fr|Sa|Su|PH|SH),\s+(?={_DAY}\b)")
_SUN_TIMES = {"sunrise": "07:00", "dawn": "07:00", "sunset": "18:00", "dusk": "18:00"}
_SUN_TIME = re.compile(r"\b(sunrise|sunset|dawn|dusk)\b")
_SPACED_DASH = re.compile(r"(?<=\d)\s+-\s+(?=\d)")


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

    text = _SUN_TIME.sub(lambda m: _SUN_TIMES[m.group(1)], text)
    text = _SPACED_DASH.sub("-", _SPACED_DAY_LIST.sub(",", text))
    text = _COMMA_BEFORE_RULE.sub(";", text)

    by_day: dict[int, list[tuple[int, int]]] = {}
    for raw_rule in text.split(";"):
        rule = raw_rule.strip()
        if not rule or _CLOSED_DATES.match(rule):
            continue
        parsed = _parse_rule(rule)
        if parsed is None:
            continue
        days, ranges = parsed
        for day in days:
            by_day[day] = ranges
    return sorted((day, start, end) for day, ranges in by_day.items() for start, end in ranges)


def _parse_rule(rule: str) -> tuple[list[int], list[tuple[int, int]]] | None:
    """The rule's weekdays and time ranges, or ``None`` for a rule about holidays only."""
    parts = rule.split(None, 1)
    first = parts[0]
    if _looks_like_days(first):
        days = _parse_days(first)
        if not days:
            return None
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
    return bool(token) and (token[:2] in WEEKDAYS or token[:2] in _HOLIDAYS)


def _parse_days(selector: str) -> list[int]:
    days: list[int] = []
    for token in selector.split(","):
        if token in _HOLIDAYS:
            continue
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
