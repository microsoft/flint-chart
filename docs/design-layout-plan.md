# Layout Plan

How Flint separates the decisions that lay a chart out from the code that writes a backend spec,
and how a mounted chart lays itself out again when its rows or its visible window change.

> Status: built for Vega-Lite single-view and faceted charts (§10). The sizing rules the planner
> runs are described in [Auto Layout Algorithm](design-stretch-model.md); the compile stages are
> introduced in [Architecture](architecture.md).

## Table of Contents

- [§1 Overview](#1-overview)
- [§2 Why a plan](#2-why-a-plan)
- [§3 Stages](#3-stages)
- [§4 What the plan decides](#4-what-the-plan-decides)
- [§5 Templates in the plan](#5-templates-in-the-plan)
- [§6 Theme in the plan](#6-theme-in-the-plan)
- [§7 Backends](#7-backends)
- [§8 Sessions, pins and live layout](#8-sessions-pins-and-live-layout)
- [§9 Checks](#9-checks)
- [§10 Milestones](#10-milestones)
- [§11 Cost](#11-cost)
- [§12 Open items](#12-open-items)
- [§13 Decision record](#13-decision-record)
- [Appendix: where each decision is made](#appendix-where-each-decision-is-made)

---

# §1 Overview

A Flint compile answers two kinds of question. **What does the data say**: field types, formats,
sort orders, counts. **How does the chart fit its size**: plot size, band step, label angle, where
the keys and title go, how much room they take. The layout plan gives each kind its own stage, so
either can be computed again without the other.

```
analyze(input)            → Analysis      data and spec only
plan(analysis, context)   → LayoutPlan    size, rows in view, theme, backend profile, pins
emit(plan, analysis)      → backend spec
```

| Term | Meaning |
|---|---|
| **Analysis** | Everything a compile learns from the data and the chart spec. It never depends on size or theme. |
| **Layout plan** | Every decision that takes room or depends on the available size, in one backend-neutral object. |
| **Layout planner** | The module that makes the plan (`core/plan.ts`). |
| **Emit** | Translation of the plan into a backend spec, plus styling. It makes no layout decision. |
| **Structure** | What a chart draws, by meaning, as its template states it before the plan (§5). |
| **Furniture** | What a chart draws around its plot that takes room: tick labels, axis titles, keys, title, facet headers. |
| **Pin** | A decision handed to the planner as a fixed value, by the author or by a mounted chart holding what it drew. |
| **Departure** | Where a chart differs from what its theme or author stated, reported with a reason (§6). |
| **Move / fix** | A move relocates a decision and leaves every drawn chart identical; a fix changes output on purpose. |

# §2 Why a plan

Before the plan, the Vega-Lite compile ran as one function whose phases leaked into each other:

- Phase 1 sized the plot with placeholders (Vega-Lite's default fonts, a fixed facet padding,
  guessed margins such as a 30 px title block), and the theme's fonts and title arrived later, so a
  themed chart could exceed its `canvasSize` and its tick count read a plot the title later shrank.
- The theme decided room after the plot was sized: tick counts, legend placement and wrap, value
  labels, title wrapping and padding, reading the emitted Vega-Lite spec for facts about the chart.
- Every runtime change ran the whole compile: a zoom window, a filter, a resize. Live layout planned
  each window against a plot it did not draw, up to 7% narrower than the mounted one.
- The plot size a host could read was Phase 1's, which a banded axis, widened band labels and a
  fitted title all changed after the fact.

The plan makes one place decide each of these, with real values, once per rows-in-view.

# §3 Stages

`assembleVegaLite` is four calls; each stage is a pure function of its inputs and never edits an
earlier stage's output.

| Stage | Function | Inputs | Output |
|---|---|---|---|
| prepare | `prepareVegaLite` | the input spec, theme presets | template, chart properties, theme |
| analyze | `analyzeChart` (`core/analyze.ts`) | rows, chart spec | `ChartAnalysis` |
| plan | `planLayout` (`core/plan.ts`) | analysis, `PlanContext` | `LayoutPlan` |
| emit | `emitVegaLite` (`vegalite/assemble.ts`) | plan, analysis, theme style | Vega-Lite spec |

**Analyze.** A type pre-pass (`resolveChannelTypes`) infers each channel's type so encoding
overrides can apply, then one semantics pass resolves the shaped encodings. The analysis holds
whole-data facts (types, formats, zero, domain constraints, sort orders) and keeps a reference to
the converted rows; `shapeRows` shapes rows a host supplies. Facts that read the data's span
(`temporalFormat`, `zero`, domain constraints, a diverging midpoint) stay at their whole-data
values, so a window keeps the chart's format.

**Plan.** `planLayout(analysis, context)` makes every layout decision (§4). Its context:

| Input | Field |
|---|---|
| Size | `size.baseSize`, `size.canvasSize` |
| Rows in view | `rows`: all rows, or what a window or filter leaves |
| Theme | `theme`, grounded in the plan into `DesignDecisions` (§6) |
| Backend profile | `profile`: defaults, fallbacks, band padding, text measurer, spacing (§7) |
| Pins | `pins`: plot, title, reserve, axis labels (§8) |

The plan runs in two parts: what it settles before the plot (options, facet grid, overflow
truncation), then `planAroundPlot`, which lays out the plot and decides everything that sits on or
around it. Where a band step fits the room the canvas leaves, `planAroundPlot` runs twice (§4.8).

**Emit.** `buildVegaLite` is the template stage: the template instantiates its skeleton at the
plan's sizes. Emit then writes the plan's decisions, runs theme realization for style, and writes
the key layout. Realization receives the plan's decisions and does not change them.

# §4 What the plan decides

`LayoutPlan` holds each decision with the facts it was made from. Each keeps the method it had
before it moved into the plan; a fix corrects its inputs (§13).

## §4.1 Plot and steps

- **Plot** (`plan.plot`): a banded axis spans its step times its bands (plus a band for a
  truncation placeholder), shaped as the template declares (`bandAxes`: plain, nested, or a point
  scale with an inset); the theme's bar fill comes from `resolveBandFraction`. A template that sizes
  itself decides its plot in `planPlot` (pie, rose, radar, map, faceted violin, calendar). A composite
  chart's plot is one panel's.
- **Steps** come from `computeLayout` (the sizing model of [Auto Layout Algorithm](design-stretch-model.md)),
  with two-line band labels planned in the plan (`planBandLabels`). The layout reports which steps
  it fitted to the room (`xStepFitted`, `yStepFitted`).
- **Banded continuous spans** (`plan.bandSpans`): a banded quantitative or temporal axis spans its
  data and half a band past each end, so the edge bands show whole.

## §4.2 Axes

- **Tick labels** (`plan.axisLabels`, `core/axis-labels.ts`): size, face, limit, separation, line
  height and angle per axis, from the fitted label sizing, the theme's preferences and plan facts.
  The theme's size holds unless the layout had to shrink labels to fit their bands (`crowdedFrom`).
  One measured rule decides whether category names read straight: the widest name as the renderer
  measures it, plus a 6 px gap, against the band. Names too wide turn −45°, or upright where the
  band is narrower than a turned line, unless the layout fitted an angle; a theme's straight request
  that cannot stand is refused (`straightRefused`). A template that labels an axis itself states
  its decisions (`LayoutDeclaration.axisLabels`) and the plan holds them as pinned.
- **Axis titles** (`plan.axisTitles`): the template's own, else the title its encoding carries,
  only where the axis shows that encoding's field.
- **Domains and extents** (`plan.domains`, `core/measure-domain.ts`): Flint's semantic domain rule
  (constraints judged against stacked totals, the zero floor, a stack's clean top) and the values
  each measure axis must show; zero follows a baseline the template states.
- **Ruler** (`plan.rulers`, `core/ruler.ts`): a themed single-view measure axis's domain and tick
  values. The step is the 1, 2 or 5 step nearest the theme's tick spacing on the drawn axis, kept
  apart by the measured labels; gridded free ends round to the step, ungridded ones as the backend
  rounds. Axes the template rules, aggregates, bins, log scales, composites, live layouts and
  unthemed charts keep the backend's ruler.

## §4.3 Title

`planTitle` (`core/title-plan.ts`) fits a single-view chart's headline and deck to its block: set
down a size, or broken over lines filled to the block, with no widow at the end, whose extra height comes out of the plot. The deck is the
author's plus the axis titles a theme moves there. A title is measured with the width table in its
own font and weight, in every environment, since it is drawn with real glyphs even where a chart is
compiled without a canvas; a title that runs past its block at all is fitted. A template whose
category axis it computes itself states the names (`AxisDescription.categories`), so the block
counts their labels.

## §4.4 Keys and series names

- **Where series are named** (`planLegendPlacement`, `core/series-end.ts`): a theme's series-end
  names stand only on runs with an end, a series that is not the category axis, an open run and a
  free margin, dodged apart within a line; otherwise the theme's next ranked placement. A chart that
  prints its own end labels keeps them (`legend.ownNames`).
- **Which keys show** (`planLegend`, `core/legend-plan.ts`): titles a theme drops, round samples for
  a key to values, the colour fold ("Others (N)", across the whole chart), each key's entries.
- **Key layout** (`planKeyLayout`, `core/legend-layout.ts`): each key's edge, columns, label and
  title wrapping, and how keys sharing an edge stand, searched by cost. Keys are measured as Vega
  sets them. A theme's ranked placements are the edges it allows. Where none of them holds the key,
  another edge is open, but where the box is known it is taken only if it leaves the plot a fifth
  more room within the box than the theme's best edge; otherwise the key keeps the theme's look. A key
  that leaves is reported as a departure. A theme's `arrangement`, `titlePosition` and `align` are preferences priced the
  same way; they give way only where keys would overflow, with a departure reported. The plan owns
  the gap between keys (1.5 label sizes, or for `spread` the room the keys leave) and the anchor;
  keys in a row share its middle.

## §4.5 Value labels

`planValueLabels` (`core/value-label-plan.ts`): the measure printed or why none is, the form (cells,
along slices, centred in segments, at mark ends), inside or past the end, the smallest segment that
keeps its label, and the headroom or inset labels past bar ends need. Segments are bands that hold
several rows (`segmentedBands`), the same fact the domain reads.

## §4.6 Marks

- **Category order** (`plan.orders`): the author's order, else the field's own; a template's stated
  order replaces a data order or, where fixed, any order.
- **Size range** (`plan.sizes`): the theme's range for quantities, its smallest area a floor, else
  a fair share of the canvas per row.
- **Dots** (`plan.pointSize`, `plan.points`): a theme's dot size, shrunk where the dots would ink more
  than 12% of the panel they are drawn in; the scale opens by the drawn dot's outer radius on the
  axes of dots nothing anchors.

## §4.7 Facets

`planFurniture` (`core/furniture-plan.ts`): the gap between panels, binned quantitative facets,
whether a wrapped facet's panels take their own y scale, and a flat y title's lift and the room it
adds.

## §4.8 Room kept for the furniture

Where a banded axis fits its steps to the room (a theme's `bandStepFit` with a `canvasSize` past the
base size), the room is the canvas less the furniture. The plan lays the plot out with no room kept,
measures the furniture it decided (`measureReserve`, `core/furniture-reserve.ts`: widest tick label,
turned axis titles, side and stacked keys, series-end names, headline and deck's first lines, a flat
y title, column facet headers), and lays the plot out again with that room kept, no more than 40% of
the canvas. One pass: a narrower step that turns labels is not measured again. The result is
`plan.reserve`, pinned on every replan.

## §4.9 Views

`plan.views` (`core/views.ts`) states the views a chart draws and how they stand, as a tree: a
`view` (a plot, a column of text, or a tile, with its plot-area size), a `concat` of views in a row
or a column, and a `facet` repeating one view over a grid (columns, rows, panel count). Gaps are the
space the backend keeps between neighbouring views' bounds, axes and headers included, as it draws
it. A single-view chart is one `view`; facets on the column and row fields are planned from the
fields and the layout's wrap; a template that composes its own views states them (§5).

The tree records what is drawn. Facet panels are laid out once more for the gap the plan draws
between them, which it then keeps, and emit writes that gap where Vega-Lite reads it: on each row
and column field, on a facet operator's spec, and again after the theme moves the facet; the config
holds a `{ row, column }` pair only for a wrapped facet, since a field without its own gap takes a
config pair whole.

## §4.10 Plot shape and surface

> Status, revised 2026-12-03: Flint infers no range for the plot's shape, from the base or the axes.
> An author or house states one (`plotAspect: { min?, max? }`); otherwise the aspect guard is the rule:
> the plot keeps its first layout's, its base's or its banked shape within 1.15×, now on every layout the
> first-layout search plans, and the room that frees is left unused (see *What is built now*, at the
> end). The class-window model below, with the base widening the window and the plot following its room
> past it, was explored and set aside: ranked by the room it fills, it let furniture flatten a plot
> into shapes Flint would never draw (a scatter at 2.5:1 under a two-line headline and a key). It is
> kept as a record, with its lab (`#/playground/plot-shape`). It superseded a 2026-12-02 draft that
> composed ranges per chart type.

*Left: the base sets the window; four stages move the plot's ratio inside it; constraints override.
Right: the plot's ratio against its room's, for two measures (range 0.8 – 1.5) — followed fully inside
the window, slowly past it, never under the floor; a 900 × 100 base widens the window's upper edge.*

### The problem

A chart's **plot** is the rectangle the data is drawn in. Its **shape** is its width ÷ height
(written *ratio* below). Two sizes used to decide it at once: the base size (400 × 300) was both the
box the drawing must fit and the shape the plot aimed for, so keys and a headline flattened a 4:3
plot further, and a host that asked for a 900 × 100 strip got a 9:1 scatter. Two failures sit at
either end:

- **Shape fixed:** the plot ignores the room. Dragging a resize handle changes only the empty space
  around it; the chart feels dead.
- **Shape follows the room fully:** the plot takes whatever ratio the room has. A scatter becomes a
  strip, a line chart on a phone becomes a column.

The rule below sits between them: the plot follows the room readily within a range where it reads
well, and ever more slowly past it.

### Surface and plot are separate

| | Plot shape | Surface |
|---|---|---|
| What | the plot's width ÷ height | the plot and its furniture: the whole drawing |
| Set by | the chart: a range it reads well in | the host: `canvasSize`, else the base size |
| Kind | soft: free within a window, slower past it | hard: the box the drawing must fit in |

The **base size is a room, not a shape**: it holds the plot *and* what stands around it (axes, keys,
headline, deck). It never sets the plot's ratio directly. It sets how far the plot's ratio may go
(the *window*, below).

### Shape classes, by axis roles (not by chart type)

A plot's shape rule comes from what its axes are, never from its chart type. Research (perception
studies, tool defaults, newsroom style guides) found no basis for a table of ratios per chart type:
only lines have a perceptual theory (banking, itself contested), scatter's "near square" is a weak,
task-dependent finding, and tools and houses key their defaults to scale type or set one shape for
everything. So there are four classes:

| Class | Axes | What has a shape | Range (starting values) |
|---|---|---|---|
| **Two measures** | two continuous measures read against each other (scatter, bubble, regression, connected scatter) | the plot | 0.8 – 1.5, ideal from the data |
| **Measure over index** | a continuous measure along a time or ordered axis (line, area) | the plot | 0.8 – 2, ideal from banking |
| **Band** | one banded axis (bars, columns, box plots, strips) | **each band**: its length ÷ its thickness | 2 – 9 (bars); the plot's ratio follows from the count of bands |
| **Cells** | two banded axes (heatmap) | **each cell** | 0.67 – 1.5 |

For bands and cells the range applies to one band or cell, not to the plot: a bar chart of 20
categories and one of 3 have very different plot ratios and the same well-shaped bars.

### The pipeline: four stages inside a window

The plot's ratio is decided in four stages. Each stage moves it, but only within the **window** (next
section); past the window's edges a stage's push is followed slowly (see *Following the room*).

1. **Intrinsic: what is free.** The axis types decide which sides have a shape at all. Two continuous
   axes: both sides are free. A banded side: its length is the bands' steps; only the length side
   is free, and its range is per band.
2. **Data: where the ideal sits.** Banking (measure over index) or the data's spread on each axis
   (two measures) picks the ideal inside the window. It never moves the window itself.
3. **Canvas: how the room pushes.** Crowding and density stretch a crowded axis; the room's own
   shape pulls the plot toward it. Free within the window, slowly past it.
4. **Furniture: what the room leaves.** Keys, headline, deck and axis labels take their room from
   the surface; the plot gets what is left (the *plot room*, measured by the first-layout search,
   `planLayout`). The result goes through the same window, so furniture cannot flatten a plot past
   it either.

**Constraints override all four.** A locked shape skips them: `equalAxes` (x and y share a unit, so
the data fixes the ratio), a template whose shape is fixed (a map's projection, `fillsCanvas`), or an
author's stated plot size or ratio. The stages then only fit the locked shape into the room; the base
still sets the size.

### The window: the base widens the range, at a discount

The window starts as the class's range `[lo, hi]` and the **base's ratio** `b` (base width ÷ base
height, as the author stated it) widens the edge on its own side, at a discount. In log ratios
(`ρ = ln ratio`):

```text
wide base   (ρ_b > ρ_hi):  ρ_hi' = ρ_hi + γ_hi · (ρ_b − ρ_hi)
tall base   (ρ_b < ρ_lo):  ρ_lo' = max(ρ_floor, ρ_lo − γ_lo · (ρ_lo − ρ_b))
base within the range:     the window is the range
```

- A base within the range leaves the window as it is: a 4:3 base keeps a scatter in 0.8 – 1.5.
- A wide base widens only the upper edge, so a 900 × 100 strip may hold a wider plot than a 4:3
  base would, but far less wide than the strip itself.
- A tall base relaxes only the lower edge, at a smaller discount (`γ_lo < γ_hi`), and never past the
  class's **floor**.
- The base's ratio is taken as stated, not after furniture: it is the author's intent, and it stays
  put while the furniture changes with the room.
- For bands and cells the window is per band or cell, so the base (and the room) are read per band
  too, through the band count: a base of 6 columns at 4:3 asks bars of 6 ÷ 1.33 = 4.5 (length ÷
  thickness), inside 2 – 9, and leaves the window as it is.

### Following the room

Inside the window the plot follows the room (the plot room of stage 4) **fully**: any ratio in the
window reads well, so there is no reason to leave room unused. Past an edge it follows at a slow
rate `β`, with a smooth knee so a drag across the edge shows no corner:

```text
ρ_room within the window:  ρ_plot = ρ_room
ρ_room past the upper edge: ρ_plot = ρ_hi' + β_hi · (ρ_room − ρ_hi')
ρ_room past the lower edge: ρ_plot = ρ_lo' − β_lo · (ρ_lo' − ρ_room),  never below ρ_floor
```

A drag past the window still moves the plot, so the chart answers the hand; it moves slowly, so the
chart keeps its shape. Where nothing constrains the room (no canvas, a free side), the stage-2 ideal
decides.

### Tall and wide are not alike

Wide rooms are the common case (web pages, slides, dashboard strips) and mostly harmless: lines read
well wide (banking points there), scatters moderately. Tall rooms (phones) are where charts break: a
tall line exaggerates every slope, and a tall scatter stretches its cloud. So the tall side is
treated more carefully at every step:

| | Wide side | Tall side |
|---|---|---|
| The base widens the window by | `γ_hi` = 0.4 | `γ_lo` = 0.25 (lines 0.15) |
| Past the window the plot follows at | `β_hi` = 0.3 (two measures), 0.4 (lines) | `β_lo` = 0.2 (two measures), 0.15 (lines) |
| Hard floor | none | lines 0.7, two measures 0.65 |
| Spare room goes first to | keys beside the plot, whole key names, flat x labels | keys above the plot, a headline that wraps rather than shrinks, flat x labels |
| Small multiples | more columns | more rows, before any panel grows taller |

The lower edge of lines is 0.8, not 1: mobile charts are near square, and an edge at 1 would leave a
phone's canvas mostly empty.

### Worked windows

Ranges as above: two measures 0.8 – 1.5, lines 0.8 – 2.

| Base | Base ratio | Two-measure window | Line window |
|---|---|---|---|
| 400 × 300 | 1.33 | 0.8 – 1.5 | 0.8 – 2 |
| 900 × 100 | 9 | 0.8 – 3.07 | 0.8 – 3.65 |
| 360 × 640 | 0.56 | 0.73 – 1.5 | 0.76 – 2 |
| 200 × 800 | 0.25 | 0.65 (floor) – 1.5 | 0.7 (floor) – 2 |

And the plot in a 400 × 300 base's window as the room changes (two measures, window 0.8 – 1.5):

| Plot room | Room ratio | Plot ratio | Room left over |
|---|---|---|---|
| 4:3 | 1.33 | 1.33 | none |
| 16:9 | 1.78 | 1.58 | about 11% of the width |
| 3:1 | 3 | 1.84 | about 39% of the width |
| phone, after its furniture (330 × 480) | 0.69 | 0.78 | about 11% of the height |

### Where the spare room goes

Room the plot does not take is first offered to the furniture (the first-layout search prefers, in a
wide room, keys beside the plot and whole names; in a tall room, keys above and a wrapped headline).
What is still left is trimmed: the drawing is smaller than its canvas and the host places it.

### Warnings

The curve alone would hide a poor canvas, so the plan reports one (a `plot-shape` note) when either:

- the plot is held against its room by more than 1.5× (a third or more of the room unused), or
- the plot's shorter side, as shown, falls under its floor (100 px; a small multiple's panel 60 px).

A 900 × 100 strip triggers the second: after a headline and x labels its plot is about 50 px tall,
which no shape fixes. Hosts and the dev pages surface the note.

### Small multiples

The wrap absorbs the room's shape first: a wide room takes more columns, a tall one more rows (the
first-layout search tries the wrap whose grid best fills the room). The window and the curve then
set each panel's shape, so a grid is far less sensitive to an extreme room than a single plot. The
grid as a whole prefers 1 – 2 (width ÷ height).

### Themes

A house states ranges, never per chart type:

- one general range for the plot (`layout.plotShape`), and optionally a narrower one for two
  measures (a house that wants square scatters sets 1 – 1.1) and one for bands (its bar taste, with
  its band gaps);
- `γ`, `β` and the floors stay Flint's: they describe how charts degrade, not house style.

### Resizing

A resize changes only the room. The window stays (it is the base's), and the plot follows the new
room through the same curve, so a drag is continuous and monotonic. The first-layout search's
hysteresis keeps an arrangement on screen until another reads clearly better.

### What is built now: the aspect guard on every layout, and a stated range

![How a plot's shape is decided and held](figs/plot-shape.svg)

The plot is sized as before (`computeLayout`: the natural range around the base, banking and stretch,
the aspect guard on a refitted layout), and the keys compete with the plot as before. Two things changed:

- **The hold.** The first-layout search lays a chart out again for its measured furniture (P1, the fit
  on it, a second round, a small multiple's wrap or keys above). Those layouts had no aspect guard: a
  plot took whatever room the furniture left, so a scatter under a two-line headline and a top key
  came out 346 × 145 (2.4) where v1.1 drew 235 × 153 (1.53). Each now carries a hold (`shapeHold`, from
  `shapeHold()` in `core/plot-shape.ts`): from the least of the first layout's ratio, the base's and the
  banked ideal, ÷1.15, to the greatest, ×1.15, as the aspect guard holds a refitted plot. A continuous side past it shrinks; bands the room widened step back
  toward their first layout's step, never under it; nothing grows. The room freed is left unused.
- **A stated range.** `plotAspect: { min?, max? }`, from the chart or a theme's `compileDefaults`, holds
  the plot by its free sides (it may also grow a continuous side toward it within the stretch cap,
  where bands set the other) and the search ranks against it in place of the hold on the first
  layout's shape (`scoreLayout`).
- **Keys measured where they stand.** A layout laid out for furniture measured on another one may
  set its keys on another edge (a narrower plot lets them rise above it; the containment moves them).
  It is then measured again with the keys where they stand and laid out once more, so the plot no
  longer leaves room for keys that moved away (a line under five long names: 118 × 102 → 235 × 153).

The search's shape cost is otherwise as before: past 1.3× of the first layout's plot (`drift`). Across
the gallery at a canvas the size of its base (400 × 320; four houses; 1,466 charts), plots moving more
than 1.15× from v1.1's shape fell from 146 to 115, scatters and regressions no longer widen (1.44 →
1.7 – 2.0 before), and the search plans fewer layouts a chart (5.55 → 4.04). What still moves is mostly
small multiples rewrapping toward the base's shape; a stacked bar that loses height to a taller key,
its bands already at their first step, and a heatmap (no continuous side) are not held.

| Part | State |
|---|---|
| Surface and plot separated; furniture measured before the plot is laid out | built: the first-layout search |
| The aspect guard on every layout the search plans | built (`shapeHold`, `computeLayout`'s stated shape and hold) |
| An author's or house's range | built (`plotAspect`) |
| Small multiples: wrap chosen by how well the grid fills the room | built (the search's `W` try) |
| Banking and the two-measure spread ratio as the ideal | built (`computeBankingAR`), clamped to 0.5 – 3 |
| Class windows, the base widening them, the plot following its room | set aside (above); the lab keeps it |

# §5 Templates in the plan

The theme's room decisions need to know what a chart draws before the template builds it. Templates
therefore describe their chart by meaning (`ChartStructure`, `core/structure.ts`): marks; per axis
its type, fields (two for a range), a derived measure or grouping, a baseline, an extent, whether it
rounds, whether the template rules it (`ownScale`), a fitted curve, a reversed run, a category order;
the series colour tells apart; stacking intent; keys; and the titles the template sets. A default
reads the skeleton; a template whose `instantiate` builds something else writes `structure`, sharing
its conditions with `instantiate` through one function.

Decisions a template makes about its own layout are stated through its declaration
(`declareLayoutMode`): band shapes, axis flags, parameter overrides, and tick labels it sets itself.

A template that composes several views states them through `planViews`, which runs in the plan
after the plot: radar's panels, the pyramid's halves, the violin's panels, Sparkline's three columns
of strips, KPI tiles, and Bar Table's columns. Each keeps its own sizing method in a function the plan
calls (`barTableLayout`, `sparklineSizes`, `kpiGrid`); `instantiate` draws the sizes and gaps it
finds in `context.views`.

`tests/chart-structure.test.ts` compares each template's stated structure with the facts read from
what it built, over every generated test case in no theme and each preset, so a template's two halves
cannot drift.

# §6 Theme in the plan

**Principle.** What takes no room is style, and the theme decides it: ink, faces, weights, rules,
mark shapes. What takes room is layout, and the theme states preferences the planner decides within:
key placement and arrangement, label angle and size, band step, value labels, title placement. The
planner holds a preference unless the chart cannot carry it, and reports the departure. Precedence:
author pins, then what the theme marks as fixed, then the theme's preferences, then the planner's
defaults.

**Where the theme runs.** Grounding (`groundTheme`, `core/theme/ground.ts`, shared with Plotly) runs
in the plan on the structure and the author's title, and returns `DesignDecisions` as `plan.design`.
The planner reads the theme's layout values from it. Realization (`realizeThemeVegaLite`,
`vegalite/theme.ts`) writes styling and translates the plan's decisions it receives; it decides no
room. Theme chart defaults may set only how a chart looks: a key the analysis reads is reported and
dropped.

**Reports.** `_theme.report` lists departures only: where a chart differs from what its theme or
author stated, or where a stated option cannot apply to this chart. Each entry has the ThemeSpec path
it concerns, a stable `code` (`labels-straight-refused`, `dots-shrunk`, `keys-arrangement-gave-way`),
and a message saying why. A setting applied as stated is not reported. Tests read codes, not wording.
The theme's full decisions are attached as `_theme.decisions` only when asked
(`options.themeDecisions`); tooling can read the whole plan from a session.

# §7 Backends

The planner takes a backend profile (`BackendLayoutProfile`):

| Entry | Vega-Lite |
|---|---|
| `defaults`, `fallbacks` | label 10 / title 11 px, no band-step fit, facet padding and gap |
| `nestedBandPadding` | 0.2 inner and outer |
| `spellField` | escapes `.`, `[` and `]` in field names |
| `measureText` | what the host states its renderer measures with (`setTextMeasurer`: the MCP server's canvas), else the width table in a browser (`TEXT_WIDTHS`, generated from Chrome's canvas by `npm run gen:text-widths`), else Vega's 0.8 em estimate in Node |
| `spacing` | Vega's axis, legend and title defaults: tick 5, label padding 2, title padding 4, key offset 18, title offset 4, deck padding 3 |

Only Vega-Lite consumes the plan. ECharts, Chart.js and Plotly call `computeLayout` and make their own
layout decisions; Plotly shares theme grounding. Nothing in the plan is Vega-Lite specific, so each
backend joins with an emitter of its own (§12).

# §8 Sessions, pins and live layout

`openVegaLiteSession(input, { pins })` keeps a mounted chart's analysis and plan and returns
`replan(change)`. A change of rows (`{ keep }`, `{ rows }`, or `{ window: { x } }` for the rows an x
window holds) plans the same analysis for those rows into the chart's frame and holds:

| Pin | Held by |
|---|---|
| `plot` | a window into the data (`pinPlot`): the plot box, not the steps, so replanning all rows into its own plot is a fixed point |
| `title` | every replan: the mounted title fit |
| `reserve` | every replan: the room kept for the furniture, so the rows in view do not move the steps through it |
| `axisLabels` | an author or host holding a label size or angle; the plan's crowding and refusal no longer apply to what was pinned |

A change of size (`{ size }`) plans the whole chart again for the new room: the frame, title fit and
room kept are planned anew, and later changes of rows plan into that frame.

Live layout plans each zoom window from the whole-data analysis with the plot pinned
(`replan({ window, pinPlot })` through `liveLayoutPlanner`); filters replan with `replan({ rows })`.
`surface.layout.plot` reports the planned plot on charts that draw one plot at that size, follows a
filter's replan and a resize, and is undefined on composite charts, charts with a category rail, and
where a later stage changed the plot. `surface.layout.views` and `surface.layout.block` report each
drawn view's box and the block the views make with their axes and headers, read from Vega's scene
after each render (`readDrawnLayout`), each view taking the role the plan states. Positions are not
planned: Vega sets axes past what panels draw, which only the render knows; a static compile reports
sizes only.

**Live or rebuilt.** A chart on screen is always some plan's chart. When what it shows changes (its
rows, its room), Flint plans again for what is now shown, then either moves the mounted chart to that
plan or builds that plan's chart. It never keeps the old build under new rows.

1. *Plan for what is shown.* The plan reads the rows on screen and the room there is, at mount and on
   every change. A mount is the case where nothing is built yet.
2. *In place when the build is the same.* Where the next plan builds the same chart (the same marks,
   layers and encodings) and differs in values, the values are pushed, and the reader follows the
   change: a mark and its axis move through one scale.
3. *Rebuilt when the build differs.* Where the next plan needs another chart, that chart is built and
   the two trade places. The reader's committed state is handed over.
4. *A value belongs in a signal.* What the plan decides for the rows or the room is a value a signal
   can carry. One still written into the spec as a constant is a known gap, listed by a test whose
   list may only shrink, and not a reason to rebuild.

What is worth keeping live answers "how much": a quantity that common steps (a filter, a zoom, a
played field, a resize) move, and that the reader should see move. What is worth a rebuild answers
"what is drawn": a decision that changes which marks there are or how they are wired, and that is rare
on any one chart. A designer would call the first the same chart adjusted, and the second another
treatment.

| Live | Rebuilt |
|---|---|
| Band step, plot size, scale domains, planned axis ends | A layer that appears or goes (value labels, direct labels, a rule) |
| Tick values and their labels | The form of a label (mid-segment or bar end, inside or outside) |
| Label limits, font sizes, offsets, the room a title takes | A key turning from a column to a row, labels turning |
| The threshold under which a label is dropped | The shape of a facet grid, a card per row |
| Colour and key domains (held at the whole data's) | The type of a scale |

A rebuild is cheap for the reader, since their state is handed over and marks that name the same
elements morph, so a second layer kept only to avoid one is not worth its weight.

**Resize in place.** A mounted chart binds its layout values to one signal (`bindLiveValues`): each axis, title, key, header, scale and mark property
that holds a layout value becomes a read of that signal, and value signals carry what an expression
would otherwise embed (temporal tick planner inputs, the zoom margin). `surface.relayout(size)`
replans at the new size, shapes the next Vega spec as the mount did, and compares it with the mounted
one (`liveValuesChange`): where the two differ only in bound values, signal values, the view size and
the rows of inline datasets that are otherwise unchanged (rows the plan works out for the room, such as a
label's cut), it pushes them and runs Vega's enter set (Vega encodes key labels on enter only); otherwise
it resolves false. The replan is for the rows on screen, a filter's or a host's. A push keeps
selections, filters, zoom and updates. Where the renderer resolves false, the surface builds the chart
again for the room, as it does for rows the chart was not built for: the new chart takes the host's
updates, the filters, and what the reader selected, hid and zoomed to, and swaps in without motion.
A resize that crosses a decision of structure (a key moving below the plot and turning to a row,
labels turning, a layer added) keeps the reader's state. Only a chart that scrolls its categories
cannot be built again in place; `relayout` resolves false for it and React remounts.

**Rows in place.** The same rule holds when the rows change. A chart whose filter starts narrowed is
built for the rows it first shows (`mount` takes them as `rows`), not for every row. On each later
change of rows, a filter's or a host's, the chart replans for them and makes the comparison a resize
makes (`liveValuesChange`), against the plan it last drew: where the two differ only in what a resize
may push, it swaps the rows and pushes those values, so a label that turns for more bars turns;
otherwise the surface builds the same input again for those rows and the two charts trade places, as
a new input does. Rows and room are compared the same way, so a value the plan decides is either set
or built, whichever change moved it. The chart makes that comparison
for the rows it is left holding, however they changed: rows an update names, a cleared filter, an
update a host removes or replaces (back to every row where no update names any). The chart built in its place holds what the one it replaces held, in the same order, so the rows
shown are the same on either path: the host's updates, the filters, and the reader's committed
updates (a selection, hidden series, a zoom), each as it was given; a gesture under way and a
brushed region do not carry. An update that names rows is held even while a later one's rows are the
ones shown. A filter is not one of those layers: rows a host names are the chart's data, the filters
narrow them, and each control offers the values those rows hold (a held value they no longer have is
let go, and a field that always shows one value moves to its first). A host that wants another slice
of the same data moves the filter with `dispatch`. `setUpdates` replaces the host's updates and
leaves the reader's, on either path. A new input is built for the rows the host's updates name,
which stay the chart's data until the host clears them. On either path a zoom window is kept while it still lies inside what the axis spans for the new
rows, and released when any of it reaches outside, so the axis then shows its new range: a reader
zoomed into a stream of rows keeps the window as rows arrive, and rows with a smaller range than
the window are never left half off the plot.
The playground's Updates and rebuilds page (`animation/updates`) shows each case on a live chart.
`tests/filter-rebuilds.test.ts` lists the sampled filter steps that rebuild (a label layer that fits
only some rows, a card per row); the list may only shrink. `tests/fixtures/rows-rebuilds.json` lists
the sampled charts built again when sent half their rows, and may only shrink too. A list of values
an expression writes out (a stack's order, the wrapped text of a label) is held in a signal of its
own (`bindExpressionLists`), and a palette as long as its series is a bound list, so rows that change
one change a value. What still rebuilds holds a single value from the rows in an expression (the
count in an "Others" slice, a date at an axis end, a density's extent) or a property only some rows
call for (a key title's side, a label offset). A chart with a category rail and
a map bind no layout values: for those the marks are compared (`structureOf`) and the steps, sizes
and axis ends are pushed, so another layout value keeps its mounted one.

**Direction: the plan names what is live.** The comparison reads the compiled spec, so it compiles the
next plan on every change, knows a layout value by the name of the Vega property that holds it, and
serves one backend. The plan is the source of those values. Where each decision the plan makes has a
name and each backend states how it sets that decision on a mounted chart, a change compares two
plans: it pushes the decisions that moved, and builds again where one moved that the backend cannot
set. That needs the plan to cover every decision that takes room (§4) and each backend to realize
them, so it is reached a decision at a time, starting with the ones that rebuild today. Planned axis
ends, calendar ticks and the label thresholds are already held this way. Until a decision is named,
the spec comparison decides it, and afterwards it stays as the check that a push and a first paint
draw the same chart.

# §9 Checks

- **Structure drift** (`tests/chart-structure.test.ts`, §5).
- **Views** (`tests/plan-views.test.ts`): every chart of several views, in no theme and each preset,
  draws the planned views (each view's plot size, panel and view counts, the grid) as Vega's
  scenegraph reads them, and the planned gaps as Vega's layout padding; a list of known departures
  fails when an entry goes unused.
- **Honour** (`tests/plan-honour.test.ts`): `vegaLiteHonour` plans and emits a chart and reads every
  decision back from the spec (each view's tick labels, ruler and zero, orders and size ranges, facet
  gap and scales, a flat y title's lift, series-end names, each key's edge and columns, value labels,
  the fitted title, the plot), Vega's defaults standing for what the spec leaves unstated. Over every
  generated case it expects no departure outside a list of decisions composites still make
  themselves; an entry that stops departing fails too. Cross-checked once against Vega's scenegraph.
- **Purity**: a session's replan of all rows gives the compiled spec, and A → B → A gives A; a
  replan at a size gives a fresh compile at that size (all 5,352 corpus resizes, shrinking and
  growing, facets included), and a window gives the rows it keeps.
- **Live values** (`tests/live-values.test.ts`): a pushed resize draws what a fresh compile at that
  size draws, compared as SVG. Over the corpus at ±25%, 3,931 pushes draw the same, 44 with the canvas
  1 px wider from Vega's incremental bounds. In a browser, after a pushed resize a click selects
  through the new scales, a zoom carries on, a filter's steps and plot match a fresh mount, and a
  host note stands where a fresh mount puts it.
- **Comparison page** (local tooling): every chart × theme case compiled and rendered against a
  baseline commit. A move must render identically; a fix is reviewed case by case on its Fix cases.

# §10 Milestones

| # | Milestone | Status |
|---|---|---|
| 1 | Comparison page and baseline | done (local tooling) |
| 2 | `analyze` stage, one semantics pass | done |
| 3 | Plan stage; planned plot equals drawn plot; `surface.layout` | done for single-view charts |
| 4 | Resize through `replan` | done: in place where the chart keeps its parts (55% of corpus resizes at ±25%), remount otherwise |
| 5 | Theme room decisions in the planner | done: labels, title, keys, value labels, ruler, facets, dots, room kept |
| 6 | Live layout on `replan` | done |
| 7 | Filters on `replan` | done; a filter pushes each plain size its replan changes (steps, view and rule widths), not labels and ticks |
| 8 | Composite charts: a plan for their views | done: views planned (§4.9), titles, keys and closing rules across them, drawn boxes in `surface.layout` |
| 9 | Planner review: coverage, faithfulness, cost | cost done (§11, against the compile before the redesign); faithfulness: the honour check covers every case with five template exemptions; coverage: the room decisions still made in emit are listed in §12 |

# §11 Cost

Compiling the comparison corpus (11,157 cases) in a browser took 1.6 ms a chart before the plan,
3.9 ms with the theme's room decisions and measured text in it, and 1.17 ms after a profile of the
planner by stage; planning views brings it to 1.33 ms, since Bar Table and Sparkline still run their
sizing again when they build their spec, and facet charts are laid out twice (§4.9). Three hot spots made the difference, each fixed as a move
(every compile unchanged):

| Hot spot | Share before | Fix |
|---|---|---|
| The spacing ruler built and measured the labels of every 1, 2 and 5 step down to a thousandth of the span | 30% | steps tried nearest the desired one first; the first that passes is the answer |
| Text width: a regular expression per character and a font-stack parse per call | 22% | code-point ranges, the family resolved once per measurer, widths kept per text |
| The key planner fitted each key at every edge and re-wrapped every label for each column count | 27% | opposite edges share one fit; wraps and their costs kept per width and line count |

Now no stage dominates: placing keys 13%, theme grounding 13%, analysis 20%. A mounted chart for a
room costs 0.17 ms more to bind its live values; a relayout costs 1.5 ms (replan 0.84, Vega-Lite
compile 0.57, compare 0.08), against a remount that also parses the Vega spec and mounts the
interactions again.

Against the compile before the redesign (e55b7dd), measured 2026-10-12 in a browser, best of three
rounds over the same 11,171 cases, and over every eighth case for what a reader waits for (Flint
compile, Vega-Lite compile, Vega parse and first run, headless):

| Per chart | Before | Now |
|---|---|---|
| Flint compile alone | 1.54 ms | 1.33 ms |
| Mount | 4.9 ms | 4.8 ms |
| Resize by −20% | 4.4 ms (compile and mount again) | 3.7 ms (pushed in place for 46%, remount otherwise) |
| Filter keeping half the rows | 3.6 ms (compile and mount again) | 2.6 ms (replan, push sizes and rows) |

The plan does more than the old compile did, but the profile fixes above more than pay for it, and
a mounted chart no longer compiles and mounts again for each resize or filter.

# §12 Open items

| Item | Revisit when |
|---|---|
| A chart's block is its plot or views widened by 7% for axes plus the category labels; measured axes and headers would make it exact | the block box, checked against Vega's drawn size |
| Estimates the plan still makes where a measurer is at hand: the block's 7% axis allowance and its category gutter at 0.55 em, the value-label inset at 0.8 em a character, facet headers at 1.7 × their size | each measured, or read back from the drawn chart and checked (2b) |
| Theme settings in areas Flint leaves to the backend (tick thinning on index axes, units on ticks): either moved into the plan or stated as unsupported so a theme stops expressing them | a decision per setting |
| Facet headers of more than six panels set 9 px in emit, over the theme's size the reserve measured; header limits are a fixed rule | headers planned with the reserve |
| A theme that thins index-axis ticks (`tickLabels`) chooses them in realization with a 0.6 em estimate, and the temporal tick planner then skips that axis | the theme's tick preference goes to the planner |
| A theme's units on ticks and titles ("420 ppm", "(lb)") are added after the plan measured labels and the reserve | units in the plan's label text |
| Band-end names (stacked areas) are placed inside or outside in emit with a 0.55 em estimate; the reserve counts other weight and size | series-end naming for bands in `planLegendPlacement` |
| A row-faceted chart folds its y title into the row header after the plan counted a turned y title | the plan folds it |
| Room no reserve counts: outside value labels' fallback padding, flipped inside labels, the masthead tab, the statistics caption, Gantt duration labels | the block box |
| Dots on a line shrink by view width in realization and by canvas width in the template, beside `plan.pointSize` for clouds | dots on lines in `planPointSize` |
| A theme's closing rules wrap the chart after the plan, their room unplanned (826) | the block box |
| A violin sizes its panels for no gap and draws the facet gap | the block box |
| The honour check's Bar Table and Sparkline exemptions (y labels, orders, independent y) | declarations, with the fixes |
| Planned view positions and an exact block: Vega sets axes past what panels draw and labels past plot ends; reaching 1 px would rebuild its layout (single charts measured 52% exact) | a host that needs positions before render |
| Resizes that remount: a part appears or goes (a label angle, a key's direction or columns, rows an overflow drops), or a number emitted inside an expression changes (value-label thresholds, temporal label sets, facet column counts); 45% of corpus resizes at ±25% | emit states those as values a signal can carry |
| A filter pushes its replan's plain sizes, not its ticks, domains and labels: those sit in expressions that name the rows (label lookups, value-label thresholds), so its spec differs from the mounted one in shape for nearly every chart; a filter that changes a wrapped facet's column count keeps the mounted panels | emit states those as values a signal can carry |
| Live values are bound only on charts mounted for a room | a host that resizes a chart mounted without one |
| ECharts, Chart.js and Plotly on the plan | each backend gets an emitter that reads it |
| Per-kind key options (`legend.valueKeys`) | a theme needs a key to values placed apart from its series key |
| One pass of measuring room kept; width under-kept by a median 5 px | a case where it matters |
| Node renders measure text with Vega's 0.8 em estimate while a rasterizer draws real glyphs | a fix that switches the Node renderer and the estimates together |
| The temporal tick planner measures with a canvas or 0.8 em | the same fix |
| Live ticks on narrow windows plan one tick more or fewer than a fresh compile (10 of 64 checks) | the live tick planner clips to the data extent |
| Live layout binds only the y label size | a live chart whose y labels change between windows |
| A step near the midpoint of two candidates is decided by d3's threshold | a fix that breaks near-ties by wasted room |
| Fixed ends no 1, 2 or 5 step lands on (latitude ±90) | a fix that tries 2.5 and 3 steps |
| Analysis cache across charts; memory a kept analysis adds | measured need |
| Update scheduler; hysteresis near thresholds; author pin syntax; `set-data` opt-in | a live mode that needs them |
| Surface chrome, notes, radial and treemap labels in the plan | the composite view model |
| ECharts reads a pixel `labelLimit` as characters; ECharts `getComponent` on quick destroy; Chart.js README on `responsive` | separate fixes |

# §13 Decision record

Each decision kept its method when it moved into the plan; fixes corrected inputs. The record below
gives the reason for each choice and what it changed.

**Stages and sessions**

- One semantics pass after a type pre-pass: the preliminary pass did the full work twice (a 7,200-row
  line chart 53 → 44 ms).
- Live layout faithful to `plan(analysis, { window })`, not to a fresh compile of the window: a window
  keeps whole-data facts and the mounted plot.
- A pinned plot holds the box, not the steps: deriving steps from the box made labels jump when a zoom
  returned to the full range.
- Resize pushes the replanned values in place where the chart keeps its parts. The setters are
  generated from the compiled spec, not a hand table: the values a resize changes run across axis,
  title, key, header, scale and mark properties, and size alone serves 1.5% of resizes. The comparison
  with the next spec decides push or remount, so a value the binding misses remounts rather than
  drawing wrong.
- Values an expression embedded became value signals (temporal tick inputs, the zoom margin), so a
  zoomed chart keeps its zoom through a resize.
- The planner's cost is fixed by search order and kept results, never by a cheaper rule: each fix
  is a move, so the corpus compiles the same.

**Views**

- The view tree states what is drawn, so the check against Vega is exact; where a template asked
  for a gap Vega-Lite never drew (a violin's touching panels), the plan keeps the gap readers saw.
- Facet panels are laid out for the gap drawn between them, one correction like the room kept for
  furniture (2,324 compiles). Emit writes the gap where Vega-Lite reads it; a theme's `{ row, column }`
  gap had made the violin's rows collide.
- Templates measure their text as the plan does, in the theme's body family (378 compiles); a
  template's own config stands where the layout sets nothing (480).
- Facet panels draw the theme's ruler like a single plot of their size; a y that wrapped panels
  scale for themselves keeps its own. A faceted chart's theme labels join the panels' spec; they had
  been dropped beside the facet (610 compiles gain them).
- Every faceted panel stands on a floor drawn as the x axis line, at its own bottom edge, and the
  axis draws none: the theme's lowest gridline floated above padded panels, doubled the bottom row's
  line, and was missing for a facet given as a channel. Stacked panels keep the room their y ruler
  labels take where rows meet, unless the theme flushes them; a violin grid's columns touch.
- A chart of several views is titled and keyed across the width its views span, by the method a
  single plot uses (252 compiles); the theme no longer measures one panel from the spec.
- A faceted chart's y axis stands 1–4 px past the panels, where Vega lays it beside what the panels
  draw; laying out by the panels' edges (`bounds: 'flush'`) crowded a facet's field title into its
  headers. An axis without a line drops the ticks that could not meet the grid instead, and the
  1 px that remains under an axis line is left.
- Positions are reported, not planned: measuring the block to 1 px means simulating Vega's
  bounds-based layout, which the plan does not do (it stays cheap, above); a mounted chart reads its
  views and block from the scene, exact and cheap. Titles, keys and closing rules use the block
  estimate, where a few pixels do not show.
- A theme's closing rules are planned: sized to the block without the canvas floor a title keeps,
  their room taken from the plot where its height is stated (905 compiles); a theme carrying its grid
  past the plot as ticks has that room kept (308).

**Plot shape** (§4.10)

- Shape rules by axis roles, not chart type: perception research supports banking for lines only
  (and finds no single right ratio even there), scatter's square is weak and task-dependent, and
  tools (Vega-Lite, Observable Plot, Datawrapper) and houses (BBC 640 × 450, The Economist by column
  width) key shape to scale type or set one shape for everything.
- Bands and cells shaped per band or cell, not per plot: the plot's ratio is an output of the count.
- The base widens a window rather than setting the ratio: a base that set it made shape arbitrary
  (a 900 × 100 strip, a 9:1 scatter); a base that set nothing made the chart ignore the author.
- Full follow within the window, slow follow past it: a fixed shape makes a resize feel dead, full
  follow distorts; a discount inside the window would only leave readable room unused.
- The tall side discounted harder, with floors: tall plots exaggerate slopes and stretch clouds;
  phones still need near-square, so the line range starts at 0.8.
- `γ`, `β` and floors are Flint's, ranges the theme's: how a chart degrades is not house style.

**Templates**

- Templates describe structure, checked against what they build: the alternatives were a second plan
  phase after `instantiate`, splitting every template, or measuring the emitted spec, each either
  Vega-Lite specific or too large. The check is what makes stated facts safe.
- Structure by meaning, not by Vega-Lite's view of it: value labels stay off computed measures, a
  candlestick no longer titles its axis with its layers' fields (107 renders).
- Declared band shapes rather than emitted padding: every span exact without reproducing Vega-Lite's
  per-mark defaults.
- Templates state baselines, extents, orders and their own tick labels: a template's own method is the
  reference, and the plan reads it instead of contradicting it (the calendar's month initials were
  anchored for a −90° turn they never took; 48 renders).

**Ownership**

- One owner per decision: the plan owns a decision only where it can state a value the backend must
  follow; nothing is half-owned.
- The plan owns the ruler whole (domain, step, values): Vega drew the theme's spacing within 10% on
  24% of themed axes from a tick-count hint (1,245 renders; spacing median 1.11 → 0.93 of the target).
- The plan stays cheap: it decides from aggregates and simple rules and never simulates the backend; a
  backend fact comes from its profile.
- Theme style without room is the theme's; room is the planner's within the theme's preferences
  (§6). Ranked edges, arrangement and title position are preferences with costs, not hard lists: seven
  of eleven presets name a single edge, so a tall key would otherwise have nowhere to go.
- The theme states intent, the planner computes pixels: key alignment rather than a gap.

**Fixes to inputs**

- A stack is a band holding several rows, not a colour on bars: grouped percentages stop clipping,
  heatmaps stop squeezing (128 renders); value labels follow the same fact (22).
- Text measured as the renderer measures it (108 renders); keys measured from their labels, so keys
  that fit share a row.
- Room kept measured from what the plan decided, replacing fixed margins that charged a key on
  presence alone (2,379 compiles; steps median +3 px).
- One straight-label rule instead of two estimates; names too wide turn −45° or upright by the band
  (968 axes leave Vega-Lite's upright default).
- Dots sized against the plot they are drawn in, not the layout's subplot (132 renders).
- Realization's decisions after the plan moved into it: the theme's size range, value-label headroom
  on shared scales, whether a chart prints its own end labels.
- Reports list departures only: confirmations were most entries and the duplicate decisions most of
  the bytes.

# Appendix: where each decision is made

| Decision | Where |
|---|---|
| Types and semantics | `analyzeChart`, `core/analyze.ts` |
| Overflow truncation, facet grid | `filterOverflow`, `computeChannelBudgets`, before the plot |
| Plot size and steps | `computeLayout`, `core/compute-layout.ts`; `planPlot`; band shapes |
| Room kept for the furniture | `measureReserve`, `core/furniture-reserve.ts` |
| Tick labels and angles | `planAxisLabels`, `core/axis-labels.ts` |
| Axis titles | `axisTitles`, `core/structure.ts` |
| Domains, extents, band spans | `measureDomain`, `measureExtent`, `continuousBandSpan`, `core/measure-domain.ts` |
| Ruler | `spacingRuler`, `core/ruler.ts` |
| Title fit | `planTitle`, `core/title-plan.ts` |
| Series naming | `planLegendPlacement`, `core/series-end.ts` |
| Keys and key layout | `planLegend`, `core/legend-plan.ts`; `planKeyLayout`, `core/legend-layout.ts` |
| Value labels | `planValueLabels`, `core/value-label-plan.ts` |
| Orders and size ranges | `categoryOrder`, `sizeRange`, `core/channel-decisions.ts` |
| Dots | `planPointSize`, `pointPadding`, `core/plan.ts` |
| Facets and a flat y title | `planFurniture`, `core/furniture-plan.ts` |
| Theme grounding | `groundTheme`, `core/theme/ground.ts`, in the plan |
| Styling | `realizeThemeVegaLite`, `vegalite/theme.ts` |
| Temporal ticks | the plan's labels, written in emit; planned again where a later stage changed the plot |
