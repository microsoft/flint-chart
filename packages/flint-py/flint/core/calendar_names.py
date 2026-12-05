"""Port of packages/flint-js/src/core/calendar-names.ts.

Month and day names in the language of ``options.locale``. JS reads them from ``Intl``; Python has
no ``Intl``, so they come from ``babel`` (the optional extra ``flint-chart[locale]``). Each month and
day is known by every name babel gives it: wide and abbreviated, standing alone and in a date.
Matched without regard to case or a closing period. A regional tag also knows the names of its
language (``de-AT`` writes ``Jän``, and German ``Jan`` is read too). English is not read here: Flint's own English
sequences stay as they are, and these names are tried next to them. Days run Monday first.

Without babel, a locale other than English is read as unset: the chart carries a
``locale-names-unavailable`` warning in ``_warnings`` and keeps the English order. A tag that is not
BCP 47, or that babel does not know, is read as unset with an ``unknown-locale`` warning, as in JS.
Each such warning is also issued as a ``FlintLocaleWarning``, on every chart (see
``locale_warnings``). An English tag reads Flint's own English sequences only, exactly as unset.
"""

from __future__ import annotations

import functools
import json
import re
import unicodedata
import warnings
from typing import Any


class FlintLocaleWarning(UserWarning):
    """``options.locale`` could not be read; month and day names are read in English only."""


# A BCP 47 language tag, as `Intl.getCanonicalLocales` accepts one: language, then optional script,
# region and variants, then extensions (`-u-ca-gregory`) and a private-use part.
_LANGTAG = re.compile(
    r"^(?P<language>[a-z]{2,3}|[a-z]{5,8})"
    r"(?:-(?P<script>[a-z]{4}))?"
    r"(?:-(?P<region>[a-z]{2}|[0-9]{3}))?"
    r"(?P<variants>(?:-(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3}))*)"
    r"(?P<extensions>(?:-[0-9a-wy-z](?:-[a-z0-9]{2,8})+)*)"
    r"(?P<private>-x(?:-[a-z0-9]{1,8})+)?$",
    re.IGNORECASE,
)

# How many tags' names are kept: more than a host's languages, too few to grow with what it is sent.
_KEPT_TAGS = 64


# The languages whose capital ``I`` is dotless ``ı`` in lower case, and ``İ`` is ``i``.
_DOTLESS_I = frozenset({"tr", "az"})


def calendar_key(text: str, dotless_i: bool = False, accents: bool = False) -> str:
    """The form a name is matched in: NFC, without surrounding space, lower case, without the period
    closing an abbreviation. ``dotless_i``: Turkish and Azeri casing (``I`` → ``ı``, ``İ`` → ``i``).
    ``accents``: accents dropped and final ``ς`` read as ``σ`` (Greek capitals carry no accents).
    Folds exactly as ``calendarKey`` in the JS port."""
    key = unicodedata.normalize("NFC", text).strip()
    if dotless_i:
        key = key.replace("I", "ı").replace("İ", "i")
    key = key.lower().removesuffix(".")
    if accents:
        bare = "".join(c for c in unicodedata.normalize("NFD", key) if unicodedata.category(c) != "Mn")
        key = unicodedata.normalize("NFC", bare.replace("ς", "σ"))
    return key


def accents_fold_apart(names: list[tuple[str, int]], dotless_i: bool = False) -> bool:
    """Whether ``names`` (each with its place) keep apart once accents are dropped: no two names of
    different places fold to one key. Only then does a locale match without regard to accents."""
    place_of: dict[str, int] = {}
    for name, place in names:
        key = calendar_key(name, dotless_i, accents=True)
        if place_of.setdefault(key, place) != place:
            return False
    return True


def _is_greek(text: str) -> bool:
    return any(unicodedata.name(c, "").startswith("GREEK") for c in text)


def _quoted(locale: Any) -> str:
    """``locale`` as ``JSON.stringify`` writes it in the JS port's messages."""
    return json.dumps(locale, ensure_ascii=False, default=str)


def _warning(code: str, message: str) -> dict[str, str]:
    # The chart's warning, and the same as a Python warning for a host that reads those.
    warnings.warn(message, FlintLocaleWarning, stacklevel=4)
    return {"severity": "warning", "code": code, "message": message}


def locale_warnings(locale: Any) -> list[dict[str, str]]:
    """The warnings a chart carries for ``options.locale`` set but not read, as in the JS port;
    none where it is unset, English or read. Called once per chart, so every chart carries them.

    ``unknown-locale``: not a BCP 47 tag, or a language babel does not know.
    ``locale-names-unavailable``: babel is not installed, or knows the tag but gave no names.
    """
    if locale is None or locale == "":
        return []
    tag = _canonical_tag(locale) if isinstance(locale, str) else None
    if tag is None:
        return [
            _warning(
                "unknown-locale",
                (
                    f"options.locale {_quoted(locale)} is not a language tag this runtime knows; "
                    "month and day names are read in English only."
                ),
            )
        ]
    if tag.split("-")[0] == "en":
        return []
    try:
        import babel.dates  # noqa: F401
    except ImportError:
        return [
            _warning(
                "locale-names-unavailable",
                (
                    f"options.locale {_quoted(locale)} needs babel (pip install 'flint-chart[locale]') to read "
                    "month and day names; they are read in English only."
                ),
            )
        ]
    if not _babel_locales(tag):
        return [
            _warning(
                "unknown-locale",
                (
                    f"options.locale {_quoted(locale)} is not a language tag this runtime knows; "
                    "month and day names are read in English only."
                ),
            )
        ]
    if _names_for(tag) is None:
        return [
            _warning(
                "locale-names-unavailable",
                (
                    f"options.locale {_quoted(locale)} names a language whose month and day names this runtime "
                    "cannot read; they are read in English only."
                ),
            )
        ]
    return []


# Languages that name none: ``und`` (undetermined) and CLDR's ``root``. ``Intl`` has no dates for
# either, so JS reads them as unknown; babel would read ``und`` as CLDR's root data.
_NO_LANGUAGE = frozenset({"und", "root"})


def _canonical_tag(locale: str) -> str | None:
    """``locale`` written as ``Intl.getCanonicalLocales`` writes it (``de-de-u-CA-gregory`` →
    ``de-DE-u-ca-gregory``), or None where it is not a BCP 47 tag or names no language (``und``,
    ``und-DE``), with or without babel, as in JS."""
    match = _LANGTAG.match(locale.strip())
    if not match or match["language"].lower() in _NO_LANGUAGE:
        return None
    language, script, region = match["language"], match["script"], match["region"]
    head = [language.lower()]
    if script:
        head.append(script.title())
    if region:
        head.append(region.upper())
    tail = (match["variants"] or "") + (match["extensions"] or "") + (match["private"] or "")
    return "-".join(head) + tail.lower()


def _tag_chain(tag: str) -> list[str]:
    """``tag`` and the tags it falls back to, most specific first, built from its parts as
    ``Intl.Locale`` reads them (``zh-Hant-TW``, ``zh-Hant``, ``zh``). Extensions (``-u-ca-gregory``)
    say how to format, not which language, and are dropped, as in the JS port."""
    match = _LANGTAG.match(tag)
    if not match:
        return []
    language, script, region = match["language"], match["script"], match["region"]
    base = "-".join(p for p in (language, script, region) if p) + (match["variants"] or "")
    chain: list[str] = []
    for candidate in (
        base,
        "-".join(p for p in (language, script, region) if p),
        "-".join(p for p in (language, script) if p),
        language,
    ):
        if candidate not in chain:
            chain.append(candidate)
    return chain


def _babel_locales(tag: str) -> list[Any]:
    """The babel ``Locale`` of each tag in ``_tag_chain(tag)``; those babel does not know are passed over."""
    from babel import Locale, UnknownLocaleError

    found: list[Any] = []
    for candidate in _tag_chain(tag):
        try:
            found.append(Locale.parse(candidate, sep="-"))
        except (UnknownLocaleError, ValueError, TypeError):
            pass
    return found


def locale_calendar_names(locale: Any) -> dict[str, Any] | None:
    """The month and day names of ``locale``, or None where it is unset or cannot be read.

    Returns ``{"locale", "monthLabels", "weekdayLabels", "months", "weekdays", "guessMonths",
    "guessWeekdays", "key"}``, where ``months`` and ``weekdays`` map every name, as a match key
    (``key(text)``), to its place (0 = January, 0 = Monday); the ``guess`` maps leave out the names
    one character long.
    """
    if locale is None or locale == "":
        return None
    tag = _canonical_tag(locale) if isinstance(locale, str) else None
    if tag is None:
        return None
    if tag.split("-")[0] == "en":
        # English names are Flint's own sequences, which unset reads: an English tag reads exactly
        # those, with or without babel, as in the JS port.
        return None
    try:
        import babel.dates  # noqa: F401
    except ImportError:
        # Any other language needs babel's names; the chart says so (see ``locale_warnings``).
        return None
    return _names_for(tag)


@functools.lru_cache(maxsize=_KEPT_TAGS)
def _names_for(tag: str) -> dict[str, Any] | None:
    """The names of the canonical ``tag``, read once and kept while it is among the last 64 used."""
    return _read_names(tag)


def _without_one_character(names: dict[str, int]) -> dict[str, int]:
    """``names`` without the keys one character long: one letter with any marks on it (``月``, ``월``)."""
    return {
        key: place
        for key, place in names.items()
        if sum(1 for c in key if not unicodedata.category(c).startswith("M")) > 1
    }


def _is_name(value: str | None) -> bool:
    """Whether ``value`` is a name and not a bare number (``01``, Tibetan ``༡``, ``1.``), as in JS."""
    text = (value or "").strip()
    return bool(text) and not text.removesuffix(".").isdecimal()


def _read_names(tag: str) -> dict[str, Any] | None:
    from babel.dates import get_day_names, get_month_names

    chain = _babel_locales(tag)
    if not chain:
        return None

    # Every name read, with its place, in the order read: the first name to a key keeps it.
    month_names: list[tuple[str, int]] = []
    day_names: list[tuple[str, int]] = []

    def add(into: list[tuple[str, int]], name: str | None, index: int) -> None:
        if name is not None and _is_name(name):
            into.append((name, index))

    month_labels: list[str] = []
    weekday_labels: list[str] = []
    # The tag's own names first: where a region and its language disagree, the region's stand.
    for rank, babel_locale in enumerate(chain):
        for width in ("wide", "abbreviated"):
            alone = get_month_names(width, "stand-alone", babel_locale)
            in_date = get_month_names(width, "format", babel_locale)
            for month in range(1, 13):
                if rank == 0 and width == "wide":
                    label = alone.get(month)
                    month_labels.append(label if _is_name(label) else str(month))
                add(month_names, alone.get(month), month - 1)
                add(month_names, in_date.get(month), month - 1)
            day_alone = get_day_names(width, "stand-alone", babel_locale)
            day_in_date = get_day_names(width, "format", babel_locale)
            for day in range(7):
                if rank == 0 and width == "wide":
                    label = day_alone.get(day)
                    weekday_labels.append(label if _is_name(label) else str(day + 1))
                add(day_names, day_alone.get(day), day)
                add(day_names, day_in_date.get(day), day)
    if not month_names and not day_names:
        return None
    dotless_i = tag.split("-")[0] in _DOTLESS_I
    greek = any(_is_greek(name) for name, _ in month_names + day_names)
    accents = greek and accents_fold_apart(month_names, dotless_i) and accents_fold_apart(day_names, dotless_i)

    def keyed(found: list[tuple[str, int]]) -> dict[str, int]:
        by_key: dict[str, int] = {}
        for name, index in found:
            key = calendar_key(name, dotless_i, accents)
            if key and key not in by_key:
                by_key[key] = index
        return by_key

    months = keyed(month_names)
    weekdays = keyed(day_names)
    return {
        "locale": tag,
        "monthLabels": month_labels,
        "weekdayLabels": weekday_labels,
        "months": months,
        "weekdays": weekdays,
        # Without the names one character long (``金`` is Friday and gold): those name a month or day
        # only in a field declared one, never in one whose kind is guessed from its values.
        "guessMonths": _without_one_character(months),
        "guessWeekdays": _without_one_character(weekdays),
        "key": lambda text: calendar_key(text, dotless_i, accents),
    }
