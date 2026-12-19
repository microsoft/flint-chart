# API reference

JavaScript / TypeScript package: **`flint-chart`** (`packages/flint-js`).

Python port: **`packages/flint-py`** is a source preview. Its input shape
mirrors the JS API, but PyPI publishing is planned for a later release.

Conceptual background: [Overview](/documentation/overview) · Pipeline: [Architecture](/documentation/architecture)

---

## Table of Contents

- [§1 Flint spec mapping](#1-flint-spec-mapping)
- [§2 Assemblers](#2-assemblers)
- [§3 ChartAssemblyInput](#3-chartassemblyinput)
- [§4 Encodings and options](#4-encodings-and-options)
- [§5 Complete example](#5-complete-example)
- [§6 Template discovery](#6-template-discovery)
- [§7 Core utilities](#7-core-utilities)
- [§8 Overflow and warnings](#8-overflow-and-warnings)
- [§9 Subpath exports](#9-subpath-exports)
- [§10 Related](#10-related)

---

# §1 Flint spec mapping

| Flint | API field | Contents |
|---------------|-----------|----------|
| Raw table | `data` | `{ values: rows[] }` or `{ url: "..." }` |
| **dataSpec** | `semantic_types` | `field → string` or `field → SemanticAnnotation` |
| **chartSpec** | `chart_spec` | `chartType`, `encodings`, `canvasSize`, `chartProperties` |

Author `semantic_types` once per dataset and reuse it across charts. During most exploration, `chart_spec` is the only part that changes.

### SemanticAnnotation (inline in `semantic_types`)

```ts
interface SemanticAnnotation {
  semanticType: string;
  intrinsicDomain?: [number, number];  // e.g. Rating [1, 5]
  unit?: string;                        // e.g. USD, °C
  sortOrder?: string[];                 // custom ordinal order
  colors?: Record<string, string>;      // colours bound to values, e.g. { DFL: "#0793AB" }
  percentScale?: 'fraction' | 'percent'; // how a percentage is stored: 0.45 or 45 for 45%
}
```

Bare string shorthand: `"Price"` is equivalent to `{ semanticType: "Price" }`.

---

# §2 Assemblers

All backends accept the same `ChartAssemblyInput` and return a render-ready object.

```ts
import {
  assembleVegaLite,
  assembleECharts,
  assembleChartjs,
  assemblePlotly,
  assembleExcel,
} from 'flint-chart';

const vlSpec  = assembleVegaLite(input);
const ecSpec  = assembleECharts(input);
const cjsSpec = assembleChartjs(input);
const plFig   = assemblePlotly(input);
const xlSpec  = assembleExcel(input);
```

| Export | Returns |
|--------|---------|
| `assembleVegaLite` | Vega-Lite JSON spec |
| `assembleECharts` | ECharts `option` object |
| `assembleChartjs` | Chart.js configuration |
| `assemblePlotly` | Plotly.js `{ data, layout }` figure |
| `assembleExcel` | Native Excel chart artifact for Office.js |

If a backend does not support a `chartType`, the assembler throws before render. Check support with `vlGetTemplateDef`, `ecGetTemplateDef`, `cjsGetTemplateDef`, `plGetTemplateDef`, or `excelGetTemplateDef`.

## Excel runtime and code generation

`assembleExcel` returns a serializable `flint.excel.chart/v1` artifact. Render it
inside an Office.js Excel host, or turn it into standalone Office.js source:

```ts
import { assembleExcel, generateOfficeJs, renderExcelChart } from 'flint-chart';

const artifact = assembleExcel(input);
const { pngBase64, inspection } = await renderExcelChart(Excel, artifact, {
  scale: 3,
  cleanWorksheet: true,
  inspectNativeChart: false,
});
const { code, meta } = generateOfficeJs(artifact, {
  scale: 3,
  cleanWorksheet: true,
  functionName: 'renderFlintChart',
});
```

`renderExcelChart` requires an Excel API object with `run` and
`ImageFittingMode.fit`. It creates the native chart on the active worksheet and
returns a PNG capture plus optional inspection data. `generateOfficeJs` does not
execute Excel; it returns portable source and metadata about the generated data
range and chart.

---

# §3 ChartAssemblyInput

```ts
interface ChartAssemblyInput {
  data: { values: Record<string, unknown>[] } | { url: string };
  semantic_types?: Record<string, string | SemanticAnnotation>;
  chart_spec: {
    chartType: string;
    title?: string;                                    // headline
    subtitle?: string;                                 // deck: what is measured, of whom, when, in what units
    label?: string;                                    // a figure label or kicker above the headline ("Figure 2")
    source?: string | { text: string; href?: string };  // optional: where the data comes from, drawn as the source line
    encodings: Record<string, ChartEncoding | string>;  // string = field shorthand
    baseSize?: { width: number; height: number };      // target layout size, default 400×320
    canvasSize?: { width: number; height: number };    // optional hard ceiling on stretch
    chartProperties?: Record<string, unknown>;
  };
  theme_spec?: ThemeSpec | string;                     // presentation, Vega-Lite only
  interaction_spec?: InteractionSpec;                  // behaviour, Vega-Lite interactive surface only
  updates?: ChartUpdate[];                             // notes, overlays, emphasis applied once drawn; interactive runtime only
  options?: AssembleOptions;
  field_display_names?: Record<string, string>;
}
```

### `data`

| Form | Description |
|------|-------------|
| `{ values: rows[] }` | Inline row objects (editor and tutorials) |
| `{ url: "..." }` | Remote JSON or CSV URL |

### `semantic_types`

Maps column name → semantic type. This drives encoding type, formatting, aggregation defaults, color class, and layout. See [Semantic Type](/documentation/semantic-types).

### `field_display_names`

Maps raw column names to readable presentation labels used for axis titles and
legend headers. Keep encodings bound to the original field names:

```ts
{
  field_display_names: {
    percentageOfCountries: 'Percentage of countries'
  },
  chart_spec: {
    chartType: 'Bar Chart',
    encodings: { x: 'country', y: 'percentageOfCountries' }
  }
}
```

### `interaction_spec`

How the chart behaves. Lists interaction presets by `type`, each with its own
`options`, plus the surface policies `assistedTargeting` and `keyboardTargeting`:

```ts
interface InteractionSpec {
  interactions: { type: InteractionPresetType; id?: string; options?: Record<string, any> }[];
  assistedTargeting?: boolean | AssistedTargetingOptions;
  keyboardTargeting?: boolean;
}
```

`mountChart()` (alias `buildInteractiveChart()`) and `<FlintChart>` read it; the assemblers ignore it. An entry the chart type
cannot honour is dropped with an `unsupported_interaction` warning, and `validateChart`
reports the same warnings before anything renders. `supportedInteractionPresets(def.interactionSupport)`
lists the presets a template supports by declaration. See [Using interactions](/documentation/interaction-spec).

### `updates`

Updates the chart applies once it is drawn — notes, overlays, emphasis, a viewport — kept with the
spec, so a copied spec keeps them. They are the same `ChartUpdate` layers a host passes to
`mountChart(…, { updates })` or `<FlintChart updates>`; the spec's are applied first, and a host
update with the same `id` replaces the spec's. `validateChart` checks them with the host's, op by op.

The interactive runtime applies them (Vega-Lite). A static output — `assembleVegaLite`'s spec,
`renderSvg`, the other backends — draws the chart without them and says so with an `info` warning,
`updates-not-compiled`: notes and overlays are drawn by the runtime, not compiled into Vega-Lite.

```jsonc
{
  "data": { … }, "chart_spec": { … },
  "updates": [
    { "id": "story", "ops": [
      { "op": "annotate-text", "target": { "select": { "key": { "Stop": 2 } } }, "value": { "text": "Ismarus sacked" } }
    ] }
  ]
}
```

### `chart_spec`

| Field | Description |
|-------|-------------|
| `chartType` | Template name — must match a backend registry entry (`"Bar Chart"`, `"Heatmap"`, …) |
| `title` | The chart headline. Themes that prefer omitting axis titles append required measure names and declared units to the subtitle instead. The compiler does not interpret headline or subtitle prose to infer whether an axis title is redundant. |
| `subtitle` | The deck — what is measured, of whom, when, in what units. |
| `label` | A short line above the headline: a figure label (“Figure 2”) or a kicker, set in the theme's `type.kicker`. |
| `source` | Optional. Where the data comes from (“UN World Population Prospects 2024”, or `{ text, href }` to link it), drawn at the foot as the theme's `source` says: “Source: …” in `type.footnote` by default. Give it only when the source is known; a chart without one draws no footer. |
| `chrome` | Optional. Leave it out to draw what the theme specifies. `false` drops the theme's header pieces, footer and logos; `{ header?, footer?, logos? }` with `false` drops one kind: `header` is the furniture around the title, `footer` the footer rule and source credit, `logos` every image piece and a credit's image (the credit keeps its words). The chart's own `label` and `source` text are not affected. |
| `encodings` | Channel → encoding map |
| `baseSize` | **Target** layout size in pixels (default 400×320): the size the chart aims for with typical data. Dense data may stretch past it, up to the ceiling. |
| `canvasSize` | **Hard ceiling:** the maximum size the chart may ever reach, including faceted grids. If omitted, the ceiling is `baseSize × options.maxStretch` (default 1.5×). Per-dimension caps are `βx = canvasSize.width / baseSize.width`, `βy = canvasSize.height / baseSize.height` (each ≥ 1). The base is clamped to the ceiling, so a `canvasSize` on its own acts as a fixed box the chart fills and shrinks to fit without overflowing. |
| `chartProperties` | Template-specific toggles (e.g. `orient`, `opacity`), and cross-cutting ones such as `labelOverflow` — the path x category names that do not fit their band take (default `["wrap", "rotate90"]`; on a run of times, dates, years or ranks `["wrap", "skip", "rotate90"]`, where `skip` prints only round values; any step may trim) |

> **base vs. canvas, in one line:** `baseSize` is what the chart *aims for*;
> `canvasSize` is what it *may never exceed*. Use `canvasSize` for a fixed slot,
> and `baseSize` for a comfortable target that may grow for dense data. See the
> [Example: Auto Layout](/playgrounds/auto-layout).

---

# §4 Encodings and options

### ChartEncoding

```ts
interface ChartEncoding {
  field?: string;
  type?: 'quantitative' | 'nominal' | 'ordinal' | 'temporal';
  aggregate?: 'count' | 'sum' | 'average' | 'mean';
  sortOrder?: 'ascending' | 'descending';
  sortBy?: string;
  scheme?: string;
  title?: string | null;
}
```

Explicit `type` overrides semantic inference. Setting `aggregate` asks Flint to
collapse the rows itself — grouping by the other (non-aggregated) field channels
and producing a derived column named `${field}_${aggregate}` (`count` →
`_count`). `average` and `mean` are synonyms. Most callers should still
aggregate their data upstream; if you do, omit `aggregate` and reference the
derived column by name.

`title` is the name the channel's axis or key prints in place of the field's;
`null` prints none. A theme still decides whether a key is titled at all: a
name given here renames it where it is.

For **Vega-Lite**, `sortBy` accepts a mapped `x`, `y`, or `color` channel, an
existing data-field name, or a JSON-encoded category-order array string.
Field-name sorts default to ascending and use the minimum field value per
category when several rows share a category. Self-channel sorts default to
ascending; cross-channel sorts default to descending. Explicit arrays preserve
their order unless `sortOrder: 'descending'` reverses it. Channel names take
precedence over identically named data fields.

With no `sortBy`, `sortOrder` preserves or reverses a canonical semantic
sequence, such as January through December for `Month`; it does not request
lexical ordering. Without a canonical sequence it uses native value order.
To explicitly sort month labels lexically, use
`{ field: 'month', sortBy: 'month', sortOrder: 'ascending' }`.

Invalid sort targets, malformed/non-array JSON, unmapped channels, and invalid
directions are rejected by validation and Vega-Lite compilation with the
encoding path in the diagnostic. Raw field-name sorting is currently a
Vega-Lite capability; validation rejects it for other backends.

Common channels: `x`, `y`, `color`, `size`, `shape`, `column`, `row`, `group`, `detail`.

`version` is a channel every chart type takes. It names one field whose values are versions of
the same chart (a year, a scenario): the chart draws one of them at a time, and plans its measure
axes over all of them. The field is on no other channel.

```ts
encodings: { x: 'Country', y: 'Output', version: 'Year' }
encodings: { x: 'Country', y: 'Output', version: { field: 'Year', initial: 2012, axes: 'independent' } }
```

| Key | Meaning |
|---|---|
| `field` | the field whose values are the versions |
| `initial` | the version drawn first; defaults to the first (the earliest or smallest where the values have an order, else the first in the data) |
| `axes` | `shared` (default) plans each measure axis once over every version; `independent` plans it for the version drawn. Only the Vega-Lite backend holds axes |

A mounted Vega-Lite chart with a version field has a `filter-controls` row that steps and plays
the versions; see [the interaction spec](interaction-spec.md).

### AssembleOptions (selected)

```ts
interface AssembleOptions {
  addTooltips?: boolean;       // default false
  elasticity?: number;         // discrete stretch exponent (default 0.5)
  maxStretch?: number;         // default stretch cap when no canvasSize ceiling (default 1.5)
  maxStretchX?: number;        // per-dimension width cap (derived from canvasSize)
  maxStretchY?: number;        // per-dimension height cap (derived from canvasSize)
  facetElasticity?: number;    // facet stretch (default 0.3)
  minStep?: number;            // min px per discrete item (default 8)
  minSubplotSize?: number;     // min facet subplot px (default 60)
  maxColorValues?: number;     // color cardinality before truncation (default 24)
  stepPadding?: number;        // band inner padding fraction (default 0.1)
  defaultBandSize?: number;    // baseline px per category (backend-tuned)
  maxBandSize?: number;        // max px per category when sparse (backend-tuned)
  bandBalance?: boolean;       // lean a chart sized by its bands back into its base's own shapes (default true)
  targetAspect?: number;       // the centre of those shapes, width:height (default: the base's)
  aspectTolerance?: number;    // their spread either side, as a ratio (default: the stretch allowed)
  baseLabelFontSize?: number;  // axis tick font at the reference canvas (VL 10, EC/CJS/Plotly 12)
  baseTitleFontSize?: number;  // header font — axis title / legend / chart title (VL 11, EC/CJS 12, Plotly 14)
  canvasFit?: 'off' | 'auto'; // what the layout does when the chart will not read well in its box (default 'auto')
  layoutSearch?: 'off' | 'auto'; // measure the furniture and lay the chart out again, trying more only where needed (default 'auto')
  canvasRefit?: boolean;       // once the fit settles the title and keys, lay the plot out once more in the room left (default true)
  locale?: string;             // BCP 47 tag: the language the data is written in and its reader reads (default: unset, English names only)
}
```

`locale` is one BCP 47 tag (`'de-DE'`, `'ja'`) for the language the chart's data is written in and
its reader reads. The host states it; it is not part of the spec or the theme. Its meaning covers
recognising and ordering month and day names and formatting numbers, dates and readouts, as Vega's
`locale` does. **This release implements only the first part:** the month and day names of that
language, read from `Intl` at run time (long and short, standing alone, in a date and next to a
year: Russian `январь` and `января`, Greek `Ιανουαρίου` and `Ιανουάριος`, Finnish `maanantai` and
`maanantaina`, German `Sep` and `Sept.`, Japanese `1月`), are tried next to the English ones. That
orders a `Month` or `Day` field in calendar order (`Okt, Mär, Jan` → `Jan, Mär, Okt` with
`locale: 'de'`), thins a month axis to round months, places months on a cyclic colour scheme, and
lets a key over month names go untitled as it does in English. Where the data's names fit English as
well as the locale, the locale's reading is used; English data reads as English under any locale.
Days run Monday first, as the English ones do. A regional tag also reads its language's names
(`de-AT` knows `Jän` and `Jan`); a tag's extensions (`de-DE-u-ca-buddhist`) are ignored, and names
are always those of the Gregorian calendar (`fa` reads `ژانویه`, not the Persian `دی`). Names match
without regard to case, in the language's own casing (Turkish `KASIM` is `kasım`, `NİSAN` is
`nisan`), and Greek capitals, which drop their accents, match the accented names. A name one
character long (Japanese `金`, Korean `월`) counts only in a field declared `Month` or `Day`: in an
untyped field it is an ordinary word (`金` is also gold), so it neither sorts nor titles the field
as days. Numbers, dates and readouts stay `en-US` until formatting follows in a later release.

Unset, only English names are read, exactly as before, and an English tag (`en`, `en-US`, `en-GB`,
any `en-*`) is the same as unset: the chart is identical. A tag that is not BCP 47 (`de_DE`), names
no language (`und`) or names a language the runtime has no dates for is read as unset, and the chart carries an `unknown-locale`
warning in `_warnings` (`warnings` in the Excel spec); a tag the runtime knows but gives no names for
carries `locale-names-unavailable`. Every chart carries its warning, and none stops the chart. The
Python port reads the names from `babel` (`pip install 'flint-chart[locale]'`) and carries the same
warnings in `_warnings`, each also issued as a `FlintLocaleWarning`; without babel, a tag other than
English carries `locale-names-unavailable` and keeps the English order. `Intl` writes Lithuanian and
Bulgarian short months as numbers, so the JS package does not know their abbreviations (`saus.`,
`яну`), which the Python port reads from babel.

A plot with one banded axis is as long as its categories make it: four rows leave a bar chart a
strip, thirty columns a long low band. **Band balance** judges it as the reader sees it — the chart
area, the plot with the labels it cannot drop (names counted from their mean to their longest,
capped at 30% of the plot or 40 px, where they would wrap or be cut) — against the shapes a chart of
its base takes on its own: from the base with its height stretched to the base with its width
stretched (300 × 300 at ×1.5: 0.67 to 1.5; at least 1.25× either side). Inside that range it is left
alone. Past it, it leans back only to the nearer end, and only by its free sides — the value axis
lengthens (within the stretch cap) or shortens (to half its base at most), and a few bands thicken
first (to twice the house step). Where that cannot reach the range within those limits it aims for
a range half as wide again, so a chart it cannot set right is not bent as far as the limits go.
Panels are judged as one grid. The number of bands is never touched, and grids of cells are left to
their square-cell rule.

`canvasFit` is the layout's last pass. It aims for three things, judged on the plan before anything
is drawn: the drawing **fits** its box legibly (a host may shrink it a little, never below 70%); its
parts are in **balance** (the title, keys and chrome take at most 40% of its height or width, a
panel's own labels at most 40% of it); and nothing around the chart bends it badly out of its box's
**shape** — a title and a row of keys above a plot are the theme's design and are allowed for (a
quarter of the chart area's height above and below it, a third of its width beside it). A chart that
meets them as planned is never changed — except one drawn a little larger than its box (shown under
97%), which only the gentlest edits mend: keys in a row on their edge, or names wrapped, kept where they
bring it at least 3 points nearer its box with nothing going wrong.

One that does not is mended with the **least edit a reader would notice**. Each problem is put down
to the parts that cause it — too wide: the keys beside the plot; too tall: the keys stacked above or
below, and the title only where it is most of what stands there — and only their edits are tried,
one at a time before any two together: keys in one row on their edge; key names wrapped (the keys
stay), or — where the chart area itself is too wide for its box — the names down the y axis wrapped;
the title a size down (never below 13 / 11 px); one of several keys sharing an edge moved to another
(the others stay); every key to another edge; the title two sizes down.
Of the edits that clear, the one that costs the reader least is kept — each is priced on one scale,
in that order, and how the result reads only tells edits alike apart, never a larger edit over a
gentler one. Where the box cannot hold the chart legibly, the plot comes down, keeping its shape.
With the title and keys settled, the plot is laid out **once more** in the room the box leaves it, at
the scale the drawing is shown: a continuous side grows into that room — never past its stretch cap,
the chart area staying within the looser range of its own shapes, banded sides keeping their steps —
and the result is kept only where the text is no smaller, nothing new goes wrong and the drawing
reads better (`canvasRefit: false` leaves this step out). The
pass never lays a chart out larger for the host to shrink: a chart nothing mends is drawn at its own
size, for the reader to scroll or the host to scale.

Given a `canvasSize`, a drawing the pass leaves running past it is then **contained**: the chart is
laid out again for a smaller room — the edits kept, the keys at the edge they stood at — so the plot
gives up the room and the keys, labels and title stand inside the canvas. The room is searched for a
few rounds; a round is kept only where the plot keeps at least half of each side, no value is cut
and no label is turned that stood flat, so what cannot be brought within is left nearer, for the
host to scale. This applies to single Vega-Lite views (`treatment.contain` in `_canvasFit`, reported
as `canvas-contain`); a chart without a `canvasSize` is unchanged.

Nothing is cut, no edit shrinks text past legibility — nor makes text already too small smaller still — and the chart's own shape is never changed. `'off'` lays every chart out as planned. What the pass judged and did is attached
to a Vega-Lite spec as `_canvasFit`, and reported in `_theme.report` (`canvas-fit`).

`layoutSearch` runs before the fit, on a Vega-Lite single view or small multiples given a `canvasSize`. A chart is first
laid out with a fixed allowance for what stands around its plot (the title, keys and axes), never
measured. The search measures that furniture and lays the chart out again with it, measuring once
more where the furniture changed with the plot (labels that wrap, keys that flow anew) and ran past
the canvas. A first layout already within its canvas, whose plot no side of the measured room would
give more, is kept as it is; a plot no allowance sizes (a pie, a calendar's cells, bands at their least
step), or one its furniture would leave under 50 px, is laid out as without the search. Where the
layout reads well — no flag, within its canvas, its plot at least 100 px each way as shown and not
squeezed far from the first layout's shape (or, with `plotAspect`, within it), no key name cut and no
label turned — it is kept. Otherwise the search tries
the canvas fit on it, the fixed allowance with the fit (the chart as it was laid out before the search),
and, where the fit changed the layout outright, a second round following it — at most six tries — and
keeps the one that reads best as shown: the share of the canvas its plot fills,
less what its edits, cut names, shrinking and shape cost the reader. Every layout the search plans
keeps the plot's shape: between its first layout's, its base's and its banked ratio, within 1.15×,
by shrinking a continuous side (or bands the extra room widened, never under their first step), and
the room that frees is left unused, never filled by stretching the plot. A resize starts from the
arrangement on screen and leaves it only for a clearly better one. What the search tried and kept is
attached as `_layoutSearch`; how many layouts planning took, the fit's and the containment's rounds
included, as `_layoutsPlanned`. `'off'` keeps the fixed allowance and the fit alone.

`plotAspect: { min?, max? }` states the shapes the plot may take, as width ÷ height (each panel's in
small multiples); either end may be left open, and `min` equal to `max` fixes the shape. The plot is
held inside it by its free sides: a continuous side shrinks to it, or, where the other side is set by
its bands, grows toward it within the stretch cap; bands are not re-stepped. The search ranks its
layouts by it in place of the hold on the first layout's shape. `equalAxes` and a pinned plot win over
it. A theme may state it in `compileDefaults`. Unset, Flint keeps the shape it gives the plot
(banking, `equalAxes`, the stretch cap, the aspect guard) and infers no range of its own.

Small multiples (a `row` or `column` field) are searched the same way, their panels wrapping as the
measured room leaves them, never more than four rows deep. Where that does not read well, the search
also tries the wrap whose grid best fills the room the furniture leaves, and, where keys beside the
panels take a quarter of the canvas's width, the keys above them. The score counts every panel's
area, a panel's shorter side under 60 px, the grid's shape outside 1–2 (width ÷ height) and the empty
cells in its last row. An author's `facetColumns` is kept, and a resize keeps the wrap on screen.

Fonts adapt to canvas size around these per-backend bases: at the default
canvas each backend renders its native size, growing subtly on larger canvases
(up to base + 4) and shrinking in small-multiple subplots; axis tick labels also
shrink/rotate/truncate to avoid overlap. Set `baseLabelFontSize` /
`baseTitleFontSize` to scale all text up or down — e.g. `baseLabelFontSize: 14`
for larger tick labels across the whole chart.

Full list: `packages/flint-js/src/core/types.ts` (`AssembleOptions`). Behavior: [Auto Layout Algorithm](/documentation/layout-model).

### Map boundaries

A map draws the boundaries `chartProperties.boundaries` names. Unset, a world map draws World Bank
Official Boundaries and a US map the Census Bureau's (via us-atlas).

```jsonc
"chartProperties": { "boundaries": "natural-earth" }   // a named set: "world-bank" (default) or "natural-earth"

"chartProperties": {
  "boundaries": {                                      // a file of the chart's own
    "url": "/maps/india-view.topojson",                // or { "coarse": …, "medium": … }; or "values": <inline shapes>
    "feature": "countries",                            // TopoJSON object of the regions (omit for GeoJSON)
    "ids": "iso3",                                     // iso-numeric (default) | iso3 | iso2 | fips | as-is
    "key": "properties.iso",                           // where each feature keeps its id (default "id")
    "disputed": "lines",                               // optional: an object of borders drawn dotted
    "attribution": "Survey of India"                   // or { "text", "href", "title" }: credited at the map's foot
  }
}
```

- **Named sets.** `world-bank` draws areas of non-determined legal status as regions of their own,
  dots the borders they share, and credits the World Bank (CC BY 4.0) with its disclaimer;
  `natural-earth` draws de facto borders and credits no one (public domain). A compiled spec names
  them by URL on Flint's site, `https://microsoft.github.io/flint-chart/geo/v1/…` — a version whose
  files never change — so it draws wherever it is rendered. Flint's renderers (`mountChart`,
  `<FlintChart>`, `renderSvg`) fetch nothing: they load the copies bundled in the package, and
  `withBundledBoundaries(loader)` from `flint-chart/vegalite` does the same for a Vega view of your
  own. For a renderer with no network (vl-convert, a sandboxed iframe, an offline app),
  `inlineBoundaries(spec)` from `flint-chart/geo` writes the shapes into a compiled spec. Sources
  and licences: `packages/flint-js/src/geo/NOTICE.md`.
- **A file of your own.** Flint takes no position on disputed boundaries, and a country's law may
  require its own (India's and China's do): a chart whose audience needs other boundaries gives
  them. `ids` says what the file's feature ids are, and the rows are read into that form: with
  country codes (`iso-numeric`, `iso3`, `iso2`) the map frames, projects and joins as the world map
  does, names and codes in the data resolving to the file's ids; with `fips` it draws the US in
  longitude and latitude; with `as-is` the rows match the file's keys exactly. A file keyed by FIPS
  or by its own keys is fitted to its shapes. Its credit is its `attribution`; its borders are
  dotted only where `disputed` names an object; and Flint does not warn which countries it leaves
  out, which only the file knows.
- **Unknown or malformed.** A name Flint does not ship, or a file with neither `url` nor `values`,
  draws the default with an `invalid-option-value` warning.
- **Several levels of your own geography** (provinces, then counties): the Choropleth's
  `chartProperties.levels` (`{ value, url, feature? }`, coarsest first) and `featureKey` join the
  rows to your features by your own keys, and `baseMapUrl` draws land beneath them.

### Map routes

A `Map` with an `order` encoding joins its points into routes, in that field's order (numbers by
value, dates by time, text with its numbers read). Rows split into one route per `detail` value,
else per value of a categorical `color`, which the route then takes; otherwise the route is drawn
in a neutral ink and the points keep their colour.

```jsonc
"chart_spec": {
  "chartType": "Map",
  "encodings": { "longitude": "lon", "latitude": "lat", "order": "Stop" },
  "chartProperties": { "arrows": true, "curve": "auto" }
}
```

- `curve`: `auto` bows the legs of a route of stops into arcs (to the left of travel, so a leg out
  and the leg back part ways) and follows great circles on a globe or along a track of more than 24
  legs; `arc`, `great-circle` and `straight` (a constant compass bearing) choose one.
- `strokeWidth` is the routes' width, leg by leg from the row each leaves: zero-based, linear, 1 to
  8 px, with a line-width key. Where many long legs crowd the plot, the widest thins (to no less
  than 40% of 8 px), so their ink stays about 6% of the plot. On a map without `order` it has no legs to widen and is left out, with
  a warning. `size` stays the dots' area, so one map can carry both.
- A route is drawn as its lines and arrowheads, between the stops' true places; it draws no dot of
  its own. The stops are the map's points, and the encodings say which take a dot: every stop where
  the points carry something the routes do not — `size` (by value, zero-based by area, 2.5–7 px, with
  a key), `shape`, `text` (a label's anchor) or a quantity's `color` — else only each route's first
  stop, where no arrowhead marks it. A dot is one size by default (from the routes' typical width,
  2.5–4 px). An undrawn stop keeps its tooltip, hover and notes. Dots lie beneath the routes, drawn in
  two passes: every halo (the lines', the heads', each dot's rim), then every ink (dots, lines,
  heads), so a line, its dot and the head arriving at it read as one shape. A route without a series
  colour is drawn in the theme's mark colour (a neutral ink beside points coloured by another
  field), square-ended and mitred, with a hairline halo (white on a light map, the ground on a dark
  one). Any other dot is the author's to add, as an update layer.
- `arrows` (default `true`): an arrowhead at the end of each leg, or at the end of a track only,
  sized to its line and set on it: its tip at the stop, the middle of its base on the line a head's
  length back, the line ending square inside it. Its length and width grow with the line's width. A
  leg too short on screen for its head shrinks it, to 60% of its size and then to the leg's own
  length, so a short leg keeps a small head; only a leg a few px long keeps its line alone. Where
  three or more legs arrive at one stop, their heads stand on a ring round it, shrunk with their
  number, and past twelve only the widest keep one. Each head reads its heading, and each line its
  length, from the live projection inside the spec, so both follow a pan, zoom or globe drag in any
  Vega renderer.
- `text` names points beside them, the most salient first (the largest dots by `size`, else the
  ends of a quantity's `color`), at most one per 36,000 px² of the plot; the rest keep their
  tooltips.
- The lines are geoshapes: the projection draws them, cut at the antimeridian and hidden past a
  globe's horizon. They and their heads take no tooltip; the points keep theirs.

---

# §5 Complete example

```ts
const input: ChartAssemblyInput = {
  data: {
    values: [
      { quarter: 'Q1', revenue: 1200 },
      { quarter: 'Q2', revenue: 1450 },
      { quarter: 'Q3', revenue: 980 },
      { quarter: 'Q4', revenue: 1800 },
    ],
  },
  semantic_types: { quarter: 'Quarter', revenue: 'Price' },
  chart_spec: {
    chartType: 'Bar Chart',
    encodings: {
      x: { field: 'quarter' },
      y: { field: 'revenue' },
    },
    baseSize: { width: 480, height: 320 },
  },
};

const spec = assembleVegaLite(input);
```

---

# §6 Template discovery

```ts
import {
  vlTemplateDefs,
  vlGetTemplateDef,
  vlGetTemplateChannels,
  ecGetTemplateDef,
  cjsGetTemplateDef,
} from 'flint-chart';

Object.keys(vlTemplateDefs);
// ["Points", "Bars", "Lines & Areas", …]

vlGetTemplateChannels('Scatter Plot');
// ["x", "y", "color", "size", "opacity", "column", "row"]
```

### Map labels and shapes

- `text` on a `Map` names each point beside it — right of its dot, else left, above or below,
  whichever clears every dot, every label placed before it, the plot's edge and (where it can) a
  route's lines. Placement is worked out once, at compile time, through the projection the map will
  draw; the largest dots (by `size`) are named first. A point whose label has no room stays unnamed,
  and an `info` warning (`map-labels-dropped`) says how many. Labels stay beside their points through
  pan, zoom and a globe's turn.
- `text` on a `Choropleth` names each region with a row at its middle, shown while the region on
  screen is wider and taller than its label (small regions' names appear on zoom). It is white or a
  dark ink, whichever reads better on its region's fill, with a halo in that fill.
- `shape` on a `Map` draws its points as filled symbols, one per category, with a key.

```jsonc
{
  "chartType": "Map",
  "encodings": { "longitude": "lon", "latitude": "lat", "size": "Population", "text": "City", "shape": "Kind" }
}
```

---

# §7 Core utilities

Re-exported from `flint-chart` and `flint-chart/core`:

| Symbol | Purpose |
|--------|---------|
| `inferVisCategory` | Infer coarse vis category from raw data |
| `getVisCategory` | Look up category for a semantic type string |
| `getRegistryEntry` | Query `TypeRegistryEntry` for a type |
| `channels`, `channelGroups` | Channel metadata |

Key types: `ChartAssemblyInput`, `ChartEncoding`, `ChartTemplateDef`, `AssembleOptions`, `ChartWarning`, `ChannelSemantics`.

## Validation

Hosts that let an agent author a `ChartAssemblyInput` can validate it before
rendering. `validateChart` never throws; it reports every warning the assembler
emits plus a single `assembly_failed` error when the input cannot be compiled
(unknown chart type, unsupported channel, nonexistent field, canvas caps).
Re-exported from `flint-chart` and `flint-chart/validate`:

```ts
import { validateChart } from 'flint-chart/validate';

const result = validateChart(input, 'vegalite');
// { backend, chartType, valid, warnings, errors, computedSize? }
if (!result.valid) {
  // feed result.errors back to the agent
}
```

Pass `options.updates` (a ChartUpdate list) to check it against the chart in the
same pass. A malformed list is an `invalid_updates` error. Otherwise
`result.updates` says, op by op, what each update will do (`ok`, `text`) or why
it will not apply (`reason`); each op that will not apply is also an
`update_not_applied` warning, and `valid` stays about the spec. Backends other
than `vegalite` report the updates as ignored.

```ts
const result = validateChart(input, 'vegalite', { updates });
// result.updates: [{ id, ops: [{ op, text, ok, reason? }] }]
```

| Symbol | Purpose |
|--------|---------|
| `validateChart(input, backend, options?)` | Validate and assemble, and check `options.updates` against the chart; never throws |
| `validateChartInput(input, backend?, options?)` | Shape checks only; throws on the first problem |
| `validateSemanticTypes(semantic_types)` | `unknown_semantic_type` warnings for labels not in the type registry (also included by `validateChart`) |
| `assembleForBackend(backend, input, options?)` | Assemble and split out `_warnings` / `_width` / `_height` |
| `stripPrivateKeys(spec)` | Remove Flint's `_`-prefixed metadata from a spec |
| `VALIDATION_BACKENDS` | Runtime list of accepted backends (`vegalite`, `echarts`, `chartjs`, `plotly`) |

`options.maxDataRows` (default 100,000) and `options.maxCanvasDim` (default
4000) cap input size. Inline `data.values` are required — resolve `data.url`
to rows before validating.

---

# §8 Overflow and warnings

When a discrete channel exceeds the layout budget, the compiler:

1. Computes how many items fit ([Auto Layout Algorithm §2](/documentation/layout-model#2-discrete-axis-elastic-budget-model))
2. Applies the template overflow strategy
3. Filters data to kept values
4. Attaches warnings to the result

Default strategy priority:

1. Connected marks (line, area) — keep all points
2. User-specified sort — keep top/bottom N
3. Opposite quantitative axis — sort and truncate
4. Bar + count — sum-aggregate then truncate
5. Numeric field — numeric sort, first N
6. Fallback — first N in data order

Inspect `_warnings` or `ChartWarning` arrays in integration code to surface truncation in your UI.

---

# §9 Subpath exports

| Import path | Contents |
|-------------|----------|
| `flint-chart` | Assemblers + main re-exports |
| `flint-chart/core` | Types, semantics, layout |
| `flint-chart/vegalite` | VL templates and `assembleVegaLite` |
| `flint-chart/echarts` | ECharts templates and `assembleECharts` |
| `flint-chart/chartjs` | Chart.js templates and `assembleChartjs` |
| `flint-chart/validate` | `validateChart` and input validation helpers |
| `flint-chart/interactive` | `mountChart`, interaction presets, update helpers |
| `flint-chart/interactive/<backend>` | The same, reaching only that backend (`vegalite`, `echarts`, `chartjs`, `plotly`): for one-file bundles |
| `flint-chart/react` | `<FlintChart>` component (React is an optional peer dependency) |
| `flint-chart/react/<backend>` | The same, reaching only that backend: for one-file bundles |
| `flint-chart/render` | `renderSvg` for static SVG without a DOM |
| `flint-chart/geo` | The named boundaries as TopoJSON, and `inlineBoundaries` to write them into a compiled spec |
| `flint-chart/test-data` | Gallery generators (`TEST_GENERATORS`) |

---

# §10 Related

- [Overview](/documentation/overview) — dataSpec + chartSpec motivation
- [Architecture](/documentation/architecture) — three-stage pipeline
- [Semantic Type](/documentation/semantic-types) — type hierarchy and resolution
- [Getting started](/documentation/getting-started) — hands-on walkthrough
- [Extending backends](/documentation/adding-a-backend) — new `assemble*()` target
