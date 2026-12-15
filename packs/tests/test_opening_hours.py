import pytest

from wonderlust_packs.opening_hours import parse_opening_hours

MO, TU, WE, TH, FR, SA, SU = range(7)


def test_round_the_clock() -> None:
    assert parse_opening_hours("24/7") == [(day, 0, 1440) for day in range(7)]


def test_weekday_range_and_single_day() -> None:
    assert parse_opening_hours("Mo-Fr 09:00-17:00; Sa 10:00-14:00") == [
        (MO, 540, 1020),
        (TU, 540, 1020),
        (WE, 540, 1020),
        (TH, 540, 1020),
        (FR, 540, 1020),
        (SA, 600, 840),
    ]


def test_split_shifts_and_day_lists() -> None:
    assert parse_opening_hours("Mo,We 08:00-12:00,13:00-17:30") == [
        (MO, 480, 720),
        (MO, 780, 1050),
        (WE, 480, 720),
        (WE, 780, 1050),
    ]


def test_past_midnight_closes_the_next_day() -> None:
    assert parse_opening_hours("Fr-Sa 18:00-02:00") == [(FR, 1080, 1560), (SA, 1080, 1560)]


def test_wrapping_day_range() -> None:
    assert [d for d, _, _ in parse_opening_hours("Sa-Mo 10:00-12:00") or []] == [MO, SA, SU]


def test_rule_without_days_applies_every_day_and_later_rules_override() -> None:
    hours = parse_opening_hours("10:00-18:00; Mo off")
    assert hours is not None
    assert [d for d, _, _ in hours] == [TU, WE, TH, FR, SA, SU]


def test_closed_everywhere_is_an_empty_week() -> None:
    assert parse_opening_hours("Mo-Su off") == []


def test_public_holiday_rules_are_ignored() -> None:
    assert parse_opening_hours("Tu-Su 10:00-18:00; PH off") == parse_opening_hours(
        "Tu-Su 10:00-18:00"
    )


@pytest.mark.parametrize(
    "value",
    [
        "",
        "Apr-Oct: Mo-Su 09:00-18:00",
        "Mo-Fr 09:00-17:00 || by appointment",
        'Mo-Fr 10:00-18:00 "call ahead"',
        "sunrise-sunset",
        "Mo-Fr 9am-5pm",
        "Mo-Fr",
    ],
)
def test_unsupported_syntax_is_none(value: str) -> None:
    assert parse_opening_hours(value) is None
