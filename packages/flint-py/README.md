# flint-py

A Python port of the flint-chart semantic chart compiler. It takes the same
`ChartAssemblyInput` shape as the TypeScript `assembleVegaLite()` function
and produces an identical Vega-Lite specification.

> Status: source-only preview. PyPI publishing is planned for a later release
> and is skipped for the first public launch while compatibility tests are being
> stabilized.

The project mirrors the TypeScript source tree under `packages/flint-js/src/`:

```
flint_chart/
├── core/                  ← target-agnostic
│   ├── types.py
│   ├── type_registry.py
│   ├── semantic_types.py
│   ├── field_semantics.py
│   ├── decisions.py
│   ├── resolve_semantics.py
│   ├── color_decisions.py
│   ├── filter_overflow.py
│   └── compute_layout.py
└── vegalite/              ← Vega-Lite backend
    ├── assemble.py
    ├── instantiate_spec.py
    └── templates/
        ├── ...
```

## Usage

```python
from flint.vegalite import assemble_vegalite

spec = assemble_vegalite({
    "data": {"values": rows},
    "semantic_types": {"weight": "Quantity", "mpg": "Quantity"},
    "chart_spec": {
        "chartType": "Scatter Plot",
        "encodings": {"x": {"field": "weight"}, "y": {"field": "mpg"}},
        "baseSize": {"width": 400, "height": 300},
    },
    "options": {"addTooltips": True},
})
```

### Month and day names in other languages

`options.locale` names the language the data is written in (one BCP 47 tag, as in the JS package).
Python reads that language's month and day names from `babel`, an optional extra:

```bash
pip install 'flint-chart[locale]'
```

```python
spec = assemble_vegalite({**doc, "options": {"locale": "de"}})  # Okt, Mär, Jan → Jan, Mär, Okt
```

Without `babel`, a locale other than English keeps the English order, and the chart says so in its
`_warnings` (`locale-names-unavailable`) on every chart, as a tag that cannot be read does
(`unknown-locale`, as in the JS package); each is also issued as a `FlintLocaleWarning`. Unset, or
an English tag (`en`, `en-US`, `en-GB` …), reads only Flint's own English names, as before.

## Testing

The TypeScript source is treated as ground truth. Shared test fixtures live
in `shared/test-data/` at the repo root. Each fixture directory contains an
`input.json` and `expected.json` pair.

`tests/test_fixtures.py` runs the Python `assemble_vegalite()` on each input
and asserts deep equality against the recorded JS spec.

```bash
# Run the Python compatibility tests
cd packages/flint-py
uv pip install -e '.[test]'
uv run pytest -q
```
