"""A missing value on a radar axis adds nothing to its average; a measured 0 does."""

from __future__ import annotations

from typing import Any

import pytest

from flint.vegalite import assemble_vegalite


def _vertices(*price: Any) -> dict[str, float]:
    # Speed (2 + 6) / 2 = 4 and support 5 hold in every case.
    rows = [{"axis": "price", "score": score} for score in price]
    rows += [{"axis": "speed", "score": 2}, {"axis": "speed", "score": 6}, {"axis": "support", "score": 5}]
    spec = assemble_vegalite({
        "data": {"values": rows},
        "semantic_types": {"axis": "Category", "score": "Quantity"},
        "chart_spec": {
            "chartType": "Radar Chart",
            "encodings": {"x": {"field": "axis"}, "y": {"field": "score"}},
        },
    })
    dots = next(layer for layer in spec["layer"] if layer["mark"]["type"] == "point")
    return {d["__axis"]: d["__raw"] for d in dots["data"]["values"]}


@pytest.mark.parametrize("missing", [None, "", "  ", "n/a", float("nan")])
def test_missing_value_adds_nothing_to_the_average(missing):
    assert _vertices(4, missing) == {"price": 4, "speed": 4, "support": 5}


def test_measured_zero_counts():
    assert _vertices(4, 0) == {"price": 2, "speed": 4, "support": 5}


def test_axis_with_no_value_has_no_vertex():
    assert _vertices(None, "") == {"speed": 4, "support": 5}


def test_single_measured_zero_keeps_its_vertex():
    assert _vertices(0) == {"price": 0, "speed": 4, "support": 5}


def test_group_with_no_value_keeps_its_key_entry():
    rows = [
        {"axis": axis, "score": score, "team": team}
        for team, score in (("B", 4), ("A", None))
        for axis in ("price", "speed", "support")
    ]
    spec = assemble_vegalite({
        "data": {"values": rows},
        "semantic_types": {"axis": "Category", "team": "Category", "score": "Quantity"},
        "chart_spec": {
            "chartType": "Radar Chart",
            "encodings": {"x": {"field": "axis"}, "y": {"field": "score"}, "color": {"field": "team"}},
        },
    })
    dots = next(layer for layer in spec["layer"] if layer["mark"]["type"] == "point")
    assert {d["__group"] for d in dots["data"]["values"]} == {"B"}
    assert dots["encoding"]["color"]["scale"]["domain"] == ["A", "B"]
