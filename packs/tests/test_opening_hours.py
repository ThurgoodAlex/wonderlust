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
        "Mo-Fr 9am-5pm",
        "Mo-Fr",
    ],
)
def test_unsupported_syntax_is_none(value: str) -> None:
    assert parse_opening_hours(value) is None


def test_comma_between_rules_separates_them() -> None:
    # Common in New York: rules joined by ", " instead of "; ".
    assert parse_opening_hours("Mo-Fr 07:00-18:00, Sa-Su 08:00-18:00") == parse_opening_hours(
        "Mo-Fr 07:00-18:00; Sa-Su 08:00-18:00"
    )


def test_day_lists_with_spaces_after_commas() -> None:
    assert parse_opening_hours("Mo-Th, Su 11:00-22:00; Fr, Sa 11:00-23:00") == (
        parse_opening_hours("Mo-Th,Su 11:00-22:00; Fr,Sa 11:00-23:00")
    )


def test_public_holidays_inside_a_day_list_are_ignored() -> None:
    assert parse_opening_hours("Mo-Fr 06:30-16:00; Sa 07:00-13:00; Su,PH off") == (
        parse_opening_hours("Mo-Fr 06:30-16:00; Sa 07:00-13:00; Su off")
    )


def test_closed_dates_are_ignored() -> None:
    # MoMA's tag: one-off closures can't be placed on a weekday without a date.
    assert parse_opening_hours("Mo-Su 10:30-17:30; Sa 10:30-19:00; Dec 25 off; Nov Th[4] off") == (
        parse_opening_hours("Mo-Su 10:30-17:30; Sa 10:30-19:00")
    )


def test_spaces_around_the_dash_in_a_time_range() -> None:
    assert parse_opening_hours("Tu-Su 14:30 - 22:45") == parse_opening_hours("Tu-Su 14:30-22:45")


def test_seasonal_hours_stay_unsupported() -> None:
    # Unlike a closed date, a season with its own times can't be dropped.
    assert parse_opening_hours("Apr-Oct: Mo-Su 09:00-18:00; Nov-Mar: Mo-Su 10:00-16:00") is None
    assert parse_opening_hours("Mo-Su 10:00-18:00; Dec 24 10:00-14:00") is None


def test_sun_times_are_read_as_conservative_clock_times() -> None:
    # Dawn and dusk move with the seasons; 07:00 and 18:00 keep a plan inside them most of the year.
    assert parse_opening_hours("sunrise-sunset") == parse_opening_hours("07:00-18:00")
    assert parse_opening_hours("Tu dusk-19:00") == [(TU, 1080, 1140)]
    assert parse_opening_hours("Mo-Fr 08:00-dusk") == parse_opening_hours("Mo-Fr 08:00-18:00")
