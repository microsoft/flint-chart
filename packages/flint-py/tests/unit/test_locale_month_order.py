"""Port of packages/flint-js/tests/locale-calendar-names.test.ts (sort order; Python has no ECharts).

``options.locale`` names the language the chart's data is written in. Python reads that language's
month and day names from ``babel`` (``flint-chart[locale]``); without babel it warns and keeps the
English order.
"""

from __future__ import annotations

import importlib.util
import json
import sys

import pytest

from flint.core import calendar_names
from flint.core.semantic_types import infer_ordinal_sort_order
from flint.vegalite import assemble_vegalite

SHUFFLED = {
    "de": ["Okt", "Mär", "Jan", "Dez", "Mai", "Feb", "Nov", "Apr", "Sep", "Jun", "Aug", "Jul"],
    "es": ["oct", "mar", "ene", "dic", "may", "feb", "nov", "abr", "sept", "jun", "ago", "jul"],
    "nl": ["okt", "mrt", "jan", "dec", "mei", "feb", "nov", "apr", "sep", "jun", "aug", "jul"],
    "ru": [
        "октябрь",
        "март",
        "январь",
        "декабрь",
        "май",
        "февраль",
        "ноябрь",
        "апрель",
        "сентябрь",
        "июнь",
        "август",
        "июль",
    ],
    "ja": ["10月", "3月", "1月", "12月", "5月", "2月", "11月", "4月", "9月", "6月", "8月", "7月"],
    "en": ["Oct", "Mar", "Jan", "Dec", "May", "Feb", "Nov", "Apr", "Sep", "Jun", "Aug", "Jul"],
}
CALENDAR = {
    "de": ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"],
    "es": ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"],
    "nl": ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"],
    "ru": [
        "январь",
        "февраль",
        "март",
        "апрель",
        "май",
        "июнь",
        "июль",
        "август",
        "сентябрь",
        "октябрь",
        "ноябрь",
        "декабрь",
    ],
    "ja": ["1月", "2月", "3月", "4月", "5月", "6月", "7月", "8月", "9月", "10月", "11月", "12月"],
    "en": ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
}
# What `dev` gives with no locale (issue #188): unset must keep giving it.
UNSET = {
    "de": ["Jan", "Feb", "Apr", "Jun", "Jul", "Aug", "Sep", "Nov", "Okt", "Mär", "Dez", "Mai"],
    "es": SHUFFLED["es"],
    "nl": ["jan", "feb", "apr", "jun", "jul", "aug", "sep", "nov", "dec", "okt", "mrt", "mei"],
    "ru": SHUFFLED["ru"],
    "ja": SHUFFLED["ja"],
    "en": CALENDAR["en"],
}


def _bars(months: list[str], locale: object = None) -> dict:
    doc = {
        "data": {"values": [{"month": m, "calls": i + 1} for i, m in enumerate(months)]},
        "semantic_types": {"month": "Month", "calls": "Quantity"},
        "chart_spec": {
            "chartType": "Bar Chart",
            "encodings": {"x": "month", "y": "calls"},
            "baseSize": {"width": 400, "height": 300},
        },
    }
    if locale is not None:
        doc["options"] = {"locale": locale}
    return doc


def _x_sort(locale_doc: dict) -> list[str] | None:
    """The x axis's explicit order; None where Flint found none and left the data unsorted."""
    return assemble_vegalite(locale_doc)["encoding"]["x"].get("sort")


@pytest.fixture(autouse=True)
def _fresh_cache():
    calendar_names._names_for.cache_clear()
    yield
    calendar_names._names_for.cache_clear()


@pytest.fixture
def without_babel(monkeypatch):
    """Run as if babel were not installed."""
    for name in [m for m in sys.modules if m == "babel" or m.startswith("babel.")]:
        monkeypatch.delitem(sys.modules, name)
    monkeypatch.setitem(sys.modules, "babel", None)
    monkeypatch.setitem(sys.modules, "babel.dates", None)


@pytest.mark.parametrize("language", list(SHUFFLED))
def test_unset_locale_keeps_todays_order(language):
    expected = None if UNSET[language] == SHUFFLED[language] else UNSET[language]
    assert _x_sort(_bars(SHUFFLED[language])) == expected
    assert infer_ordinal_sort_order("Month", SHUFFLED[language]) == expected


# ── With babel ────────────────────────────────────────────────────────────────

needs_babel = pytest.mark.skipif(importlib.util.find_spec("babel") is None, reason="flint-chart[locale] not installed")


@needs_babel
@pytest.mark.parametrize("language", list(SHUFFLED))
def test_locale_orders_the_issue_repro(language):
    assert _x_sort(_bars(SHUFFLED[language], language)) == CALENDAR[language]


@needs_babel
def test_english_data_reads_as_english_under_any_locale():
    for locale in ["en", "en-GB", "de", "nl", "es", "ru", "ja"]:
        assert infer_ordinal_sort_order("Month", SHUFFLED["en"], locale) == CALENDAR["en"]
    assert assemble_vegalite(_bars(SHUFFLED["en"], "en")) == assemble_vegalite(_bars(SHUFFLED["en"]))


@needs_babel
def test_long_names_standalone_and_in_date():
    assert infer_ordinal_sort_order("Month", ["Oktober", "März", "Januar", "Dezember"], "de") == [
        "Januar",
        "März",
        "Oktober",
        "Dezember",
    ]
    # Russian: genitive in a date, nominative on its own.
    assert infer_ordinal_sort_order("Month", ["октября", "марта", "января", "мая"], "ru") == [
        "января",
        "марта",
        "мая",
        "октября",
    ]
    assert infer_ordinal_sort_order("Month", ["октябрь", "март", "январь", "май"], "ru") == [
        "январь",
        "март",
        "май",
        "октябрь",
    ]


@needs_babel
def test_short_names_with_or_without_period():
    assert infer_ordinal_sort_order("Month", ["Okt.", "Sept.", "Jan.", "März"], "de") == [
        "Jan.",
        "März",
        "Sept.",
        "Okt.",
    ]
    assert infer_ordinal_sort_order("Month", ["Okt", "Sept", "Jan", "Mär"], "de") == ["Jan", "Mär", "Sept", "Okt"]


@needs_babel
def test_partial_data_and_case():
    assert infer_ordinal_sort_order("Month", ["Dez", "Mär", "Okt"], "de") == ["Mär", "Okt", "Dez"]
    assert infer_ordinal_sort_order("Month", ["OKT", "mär", "JAN", "dez"], "de") == ["JAN", "mär", "OKT", "dez"]


@needs_babel
def test_shared_spellings_sort_all_months():
    assert infer_ordinal_sort_order("Month", SHUFFLED["de"], "de") == CALENDAR["de"]
    assert infer_ordinal_sort_order("Month", SHUFFLED["nl"], "nl") == CALENDAR["nl"]
    assert infer_ordinal_sort_order("Month", SHUFFLED["de"], "de-AT") == CALENDAR["de"]
    assert infer_ordinal_sort_order("Month", SHUFFLED["de"], "DE-de") == CALENDAR["de"]


@needs_babel
def test_day_names_monday_first():
    assert infer_ordinal_sort_order("Day", ["Sonntag", "Mittwoch", "Montag", "Freitag"], "de") == [
        "Montag",
        "Mittwoch",
        "Freitag",
        "Sonntag",
    ]
    assert infer_ordinal_sort_order("Day", ["So", "Mi", "Mo", "Fr", "Di"], "de") == ["Mo", "Di", "Mi", "Fr", "So"]
    assert infer_ordinal_sort_order("Day", ["domingo", "miércoles", "lunes", "viernes"], "es") == [
        "lunes",
        "miércoles",
        "viernes",
        "domingo",
    ]
    assert infer_ordinal_sort_order("Day", ["日曜日", "水曜日", "月曜日"], "ja") == ["月曜日", "水曜日", "日曜日"]


@needs_babel
def test_untyped_field_is_detected():
    assert infer_ordinal_sort_order("Category", SHUFFLED["ru"], "ru") == CALENDAR["ru"]


@needs_babel
@pytest.mark.parametrize("locale", ["de_DE", "not a locale", "12", "x-private", "zz", 42])
def test_invalid_locale_warns_and_keeps_english(locale):
    with pytest.warns(calendar_names.FlintLocaleWarning):
        assert _x_sort(_bars(SHUFFLED["de"], locale)) == UNSET["de"]


@needs_babel
def test_empty_locale_is_unset():
    assert _x_sort(_bars(SHUFFLED["de"], "")) == UNSET["de"]


# ── Without babel ─────────────────────────────────────────────────────────────


def test_without_babel_warns_and_keeps_english_order(without_babel):
    with pytest.warns(calendar_names.FlintLocaleWarning, match="babel"):
        assert _x_sort(_bars(SHUFFLED["de"], "de")) == UNSET["de"]


def test_without_babel_english_locale_needs_nothing(without_babel, recwarn):
    assert _x_sort(_bars(SHUFFLED["en"], "en-US")) == CALENDAR["en"]
    assert not [w for w in recwarn if issubclass(w.category, calendar_names.FlintLocaleWarning)]


@needs_babel
def test_fa_and_ps_read_gregorian_month_names():
    # Parity with JS, where both default to the Persian calendar in Intl.
    assert infer_ordinal_sort_order("Month", ["مارس", "ژانویه", "دسامبر", "فوریه"], "fa") == [
        "ژانویه",
        "فوریه",
        "مارس",
        "دسامبر",
    ]
    assert infer_ordinal_sort_order("Month", ["مارچ", "جنوري", "دسمبر"], "ps") == ["جنوري", "مارچ", "دسمبر"]


@needs_babel
def test_tag_with_extensions_reads_its_language():
    # Parity with JS: extensions (calendar, digits) are dropped, never truncated subtag by subtag.
    assert infer_ordinal_sort_order("Month", SHUFFLED["de"], "de-DE-u-ca-gregory") == CALENDAR["de"]
    assert infer_ordinal_sort_order("Month", SHUFFLED["ja"], "ja-JP-u-ca-japanese") == CALENDAR["ja"]
    assert infer_ordinal_sort_order("Month", SHUFFLED["ru"], "ru-RU-u-nu-latn-ca-gregory") == CALENDAR["ru"]
    names = calendar_names.locale_calendar_names("de-de-u-ca-gregory")
    assert names is not None and names["locale"] == "de-DE-u-ca-gregory"


def test_tag_chain_is_built_from_the_parts_of_the_tag():
    assert calendar_names._tag_chain("zh-Hant-TW-u-nu-hanidec") == ["zh-Hant-TW", "zh-Hant", "zh"]
    assert calendar_names._tag_chain("de-AT") == ["de-AT", "de"]
    assert calendar_names._tag_chain("ca-ES-valencia") == ["ca-ES-valencia", "ca-ES", "ca"]
    assert calendar_names._tag_chain("sr-Latn") == ["sr-Latn", "sr"]


@pytest.mark.parametrize("tag", ["de_DE", "x-private", "de-DE-DE", "12", "de--DE", "toolonglanguage"])
def test_structurally_invalid_tags_are_rejected(tag):
    assert calendar_names._canonical_tag(tag) is None


@needs_babel
def test_names_kept_between_charts_are_bounded():
    for i in range(200):
        assert calendar_names.locale_calendar_names(f"de-x-n{i}") is not None
    info = calendar_names._names_for.cache_info()
    assert info.maxsize == 64
    assert info.currsize <= 64
    assert calendar_names.locale_calendar_names("de-x-n0")["months"]["okt"] == 9


@needs_babel
def test_every_form_of_a_name_is_read():
    # Parity with JS: Greek nominative and genitive, Finnish weekday in a date (essive).
    assert infer_ordinal_sort_order("Month", ["Οκτώβριος", "Μάρτιος", "Ιανουάριος"], "el") == [
        "Ιανουάριος",
        "Μάρτιος",
        "Οκτώβριος",
    ]
    assert infer_ordinal_sort_order("Month", ["Οκτωβρίου", "Μαρτίου", "Ιανουαρίου"], "el") == [
        "Ιανουαρίου",
        "Μαρτίου",
        "Οκτωβρίου",
    ]
    assert infer_ordinal_sort_order("Day", ["sunnuntaina", "maanantaina", "keskiviikkona"], "fi") == [
        "maanantaina",
        "keskiviikkona",
        "sunnuntaina",
    ]
    assert infer_ordinal_sort_order("Month", ["spalio", "kovas", "sausis"], "lt") == ["sausis", "kovas", "spalio"]


@needs_babel
@pytest.mark.parametrize("locale", ["lt", "bg", "dz"])
def test_a_number_in_any_script_is_not_a_name(locale):
    names = calendar_names.locale_calendar_names(locale)
    assert [key for key in names["months"] if key.isdecimal()] == []
    assert len(names["months"]) >= 12


@needs_babel
def test_tr_and_az_fold_dotted_and_dotless_i():
    assert infer_ordinal_sort_order("Month", ["KASIM", "OCAK", "NİSAN"], "tr") == ["OCAK", "NİSAN", "KASIM"]
    assert infer_ordinal_sort_order("Day", ["SALI", "PAZARTESİ", "CUMA"], "tr") == ["PAZARTESİ", "SALI", "CUMA"]
    assert infer_ordinal_sort_order("Month", ["İYUL", "MART", "İYUN"], "az") == ["MART", "İYUN", "İYUL"]
    assert infer_ordinal_sort_order("Month", ["kasım", "ocak", "nisan"], "tr") == ["ocak", "nisan", "kasım"]


@needs_babel
def test_el_capitals_match_accented_names():
    assert infer_ordinal_sort_order("Month", ["ΟΚΤΩΒΡΙΟΣ", "ΜΑΡΤΙΟΣ", "ΙΑΝΟΥΑΡΙΟΣ"], "el") == [
        "ΙΑΝΟΥΑΡΙΟΣ",
        "ΜΑΡΤΙΟΣ",
        "ΟΚΤΩΒΡΙΟΣ",
    ]
    assert infer_ordinal_sort_order("Month", ["ΜΑΪΟΥ", "ΙΑΝΟΥΑΡΙΟΥ", "ΑΥΓΟΥΣΤΟΥ"], "el") == [
        "ΙΑΝΟΥΑΡΙΟΥ",
        "ΜΑΪΟΥ",
        "ΑΥΓΟΥΣΤΟΥ",
    ]
    assert infer_ordinal_sort_order("Day", ["ΚΥΡΙΑΚΗ", "ΔΕΥΤΕΡΑ", "ΤΕΤΑΡΤΗ"], "el") == ["ΔΕΥΤΕΡΑ", "ΤΕΤΑΡΤΗ", "ΚΥΡΙΑΚΗ"]


def test_accents_are_dropped_only_without_collision():
    assert calendar_names.accents_fold_apart([("Μάρ", 2), ("Μαρ", 2), ("Μάι", 4)]) is True
    assert calendar_names.accents_fold_apart([("pé", 0), ("pe", 1)]) is False


@needs_babel
def test_key_keeps_nfc_space_and_closing_period():
    assert infer_ordinal_sort_order("Month", [" Okt. ", "Ma\u0308rz", "Jan."], "de") == ["Jan.", "Ma\u0308rz", " Okt. "]
    assert infer_ordinal_sort_order("Month", ["ΟΚΤ.", "ΜΑΡ", "ΙΑΝ."], "el") == ["ΙΑΝ.", "ΜΑΡ", "ΟΚΤ."]


ENGLISH_TAGS = ["en", "en-US", "en-GB", "en-AU", "EN-gb", "en-US-u-ca-gregory"]
MIXED = ["January", "Feb", "March", "Apr", "May"]
SEPT = ["Sept", "Oct", "Aug", "Nov"]


@pytest.mark.parametrize("locale", ENGLISH_TAGS)
def test_english_tag_is_the_same_as_no_locale(locale, recwarn):
    # With or without babel (parity with JS): Flint's own English sequences, nothing else.
    for values in (MIXED, SEPT, SHUFFLED["en"]):
        assert infer_ordinal_sort_order("Month", values, locale) == infer_ordinal_sort_order("Month", values)
        assert infer_ordinal_sort_order("Category", values, locale) == infer_ordinal_sort_order("Category", values)
        assert assemble_vegalite(_bars(values, locale)) == assemble_vegalite(_bars(values))
    assert not [w for w in recwarn if issubclass(w.category, calendar_names.FlintLocaleWarning)]


@pytest.mark.parametrize("locale", ENGLISH_TAGS)
def test_english_tag_is_the_same_as_no_locale_without_babel(locale, without_babel, recwarn):
    for values in (MIXED, SEPT):
        assert assemble_vegalite(_bars(values, locale)) == assemble_vegalite(_bars(values))
    assert not [w for w in recwarn if issubclass(w.category, calendar_names.FlintLocaleWarning)]


@needs_babel
def test_one_character_names_only_in_a_declared_field():
    # Parity with JS: 金 (Friday, also gold) is an ordinary word in an untyped field.
    words = ["金", "木", "土"]
    assert infer_ordinal_sort_order("Category", words, "ja") == infer_ordinal_sort_order("Category", words)
    assert infer_ordinal_sort_order("Category", ["화", "월", "수"], "ko") is None
    assert infer_ordinal_sort_order("Day", words, "ja") == ["木", "金", "土"]
    assert infer_ordinal_sort_order("Day", ["화", "월", "수"], "ko") == ["월", "화", "수"]
    assert infer_ordinal_sort_order("Category", SHUFFLED["ja"], "ja") == CALENDAR["ja"]


def _locale_codes(doc: dict) -> list[str]:
    """The locale warnings a chart carries in ``_warnings``, by code."""
    return [w["code"] for w in assemble_vegalite(doc).get("_warnings", []) if "locale" in w["code"]]


@needs_babel
@pytest.mark.parametrize("locale", ["de_DE", "not a locale", "zz", 42, "und", "und-DE", "und-Latn", "UND", "root"])
def test_unknown_locale_is_in_every_charts_warnings(locale):
    # Parity with JS: the code is in the chart's `_warnings`, on every chart, not once per process.
    with pytest.warns(calendar_names.FlintLocaleWarning):
        first = assemble_vegalite(_bars(SHUFFLED["de"], locale))
    with pytest.warns(calendar_names.FlintLocaleWarning):
        second = assemble_vegalite(_bars(SHUFFLED["de"], locale))
    for chart in (first, second):
        assert [w for w in chart["_warnings"] if w["code"] == "unknown-locale"] == [
            {
                "severity": "warning",
                "code": "unknown-locale",
                "message": (
                    f"options.locale {json.dumps(locale)} is not a language tag this runtime knows; "
                    "month and day names are read in English only."
                ),
            }
        ]


def test_unknown_locale_message_matches_js():
    with pytest.warns(calendar_names.FlintLocaleWarning):
        assert calendar_names.locale_warnings("de_DE")[0]["message"] == (
            'options.locale "de_DE" is not a language tag this runtime knows; '
            "month and day names are read in English only."
        )


@needs_babel
@pytest.mark.parametrize("locale", [None, "", "de", "de-AT", "en", "en-GB", "ja"])
def test_a_read_or_unset_locale_raises_no_warning(locale, recwarn):
    assert _locale_codes(_bars(SHUFFLED["de"], locale)) == []
    assert not [w for w in recwarn if issubclass(w.category, calendar_names.FlintLocaleWarning)]


def test_without_babel_every_chart_says_the_names_are_unavailable(without_babel):
    for _ in range(2):
        with pytest.warns(calendar_names.FlintLocaleWarning, match="babel"):
            assert _locale_codes(_bars(SHUFFLED["de"], "de")) == ["locale-names-unavailable"]
    # An invalid tag is still unknown, babel or not; an English one needs nothing.
    with pytest.warns(calendar_names.FlintLocaleWarning):
        assert _locale_codes(_bars(SHUFFLED["de"], "de_DE")) == ["unknown-locale"]
    # `und` names no language: no babel is needed to know that, as in JS.
    with pytest.warns(calendar_names.FlintLocaleWarning):
        assert _locale_codes(_bars(SHUFFLED["de"], "und")) == ["unknown-locale"]
    assert _locale_codes(_bars(SHUFFLED["en"], "en")) == []
