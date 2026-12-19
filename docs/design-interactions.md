# Interaction Design

How a Flint chart behaves when a reader clicks, hovers, drags, or presses a key, and how a
chart type decides which of those behaviours it can honour.

> This document explains the model. For the authoring guide, see
> [Using interactions](interaction-spec.md). For the API surface, see the
> [API reference](api-reference.md).

## Table of Contents

- [§1 Overview](#1-overview)
- [§2 The interaction model](#2-the-interaction-model)
- [§3 The specification](#3-the-specification)
- [§4 Chart semantics](#4-chart-semantics)
- [§5 Capabilities and admission](#5-capabilities-and-admission)
- [§6 Reset](#6-reset)
- [§7 The pipeline](#7-the-pipeline)
- [§8 Hosts and discovery](#8-hosts-and-discovery)
- [§9 Extending the model](#9-extending-the-model)
- [Appendix: the declaration table](#appendix-the-declaration-table)

---

# §1 Overview

A Flint chart is three documents in one `ChartAssemblyInput`:

| Document | Says | Read by |
|---|---|---|
| `chart_spec` | what the chart means: type, encodings, properties | every assembler |
| `theme_spec` | how it looks | the Vega-Lite assembler |
| `interaction_spec` | how it behaves | the Vega-Lite interactive surface |

The assemblers never read `interaction_spec`. A static render is untouched by it. Only
`mountChart()` does, after the chart is assembled.

Behaviour comes from **presets**: named interactions Flint ships, such as `click-highlight`
or `navigate`. Code reaches a preset through a factory, `clickHighlight({ dimOpacity: 0.2 })`.
A spec reaches the same preset through a name,
`{ "type": "click-highlight", "options": { "dimOpacity": 0.2 } }`. The registry maps the name
to the factory, so the two are two spellings of one definition. Everything below applies to
both.

Two facts about a chart decide what it can honour, and they are answered in two places:

- The **chart type** declares the properties it offers, in its template. This is static, known
  before any data.
- The **data** confirms the properties that depend on it, at assemble time: a legend needs a
  discrete legend channel bound, navigation needs a continuous axis.

Admission compares what a preset needs with what this chart, type and data together, provides.
A spec entry the chart cannot honour is dropped with a warning, and the chart renders. A code
definition the chart cannot honour throws, because a developer sees the exception.

# §2 The interaction model

## §2.1 Definitions

A preset factory returns a `CanvasInteractionDef`:

| Field | Role |
|---|---|
| `id` | names the interaction in updates and in the `flint-interaction` event; defaults to the preset name |
| `preset` | the preset that made it; admission reads its requirements from the core table |
| `eventSource` | the trigger: an element click or hover, a drag region, a navigation gesture |
| `reset` | the gestures that return it to neutral (§6) |
| `affordances` | the kinds of hit it affords (`mark`, `legend-item`, `axis-label`, `plot`), each with its cursor and hover; the runtime dispatches a hit only to the interactions that afford its kind |
| `handle(event, context)` | turns a resolved semantic event into a `ChartUpdate`, or `null` |
| `origin` | `'spec'` when the resolver made it; absent for code |

An `ExternalInteractionDef` has no gesture. A host drives it through `surface.dispatch(id,
payload)`, and its `handle` turns the payload into an update. Linked dashboards and stories use
it.

## §2.2 Event sources

Three families, and admission reasons about them:

- **element**: a click, hover, long press, double-click, or inspect on marks, legend items, or
  axis labels. Needs marks that resolve to data.
- **region**: a drag that draws a rectangle, an interval along one axis, a lasso, or an angular
  sector, and resolves the marks inside. Needs a plot with a drag region of the right kind.
- **navigation**: a drag that pans and a wheel or pinch that zooms continuous axes, or a
  projection's extent on a map. Needs a navigable axis.

## §2.3 The update language

A `handle` never touches the DOM. It returns a `ChartUpdate`, `{ id, ops }`, and the runtime
applies it:

| Op | Effect |
|---|---|
| `set-style` | emphasise or mute targets, hide a series |
| `annotate-text` | pin or clear an annotation on a target |
| `set-viewport` | move a continuous domain or a projection |
| `set-order` | reorder a discrete domain |
| `set-overlay`, `set-freeform-overlay` | draw a guide or a free path |
| `set-data` | replace the rows a layer shows |

Targets are references to resolved elements, `{ visual, elements }`; selectors by row key,
`{ select: { key } }`; or, for `set-style`, sets by condition, `{ select: { where } }`, each field
`in` a list or within a `range` as filters write it. A key and a where compile to one predicate,
so they match by one rule. Hosts apply the same language from outside through
`surface.applyUpdate()` and `surface.setUpdates()`, so a story step and a click produce the same
kind of change.

## §2.4 The surface

`mountChart(container, input, options)` returns an `InteractiveChartSurface`:
`ready`, `warnings`, `layout`, `applyUpdate`, `setUpdates`, `clearUpdate`, `dispatch`, `getState`,
`onChange`, `refresh`, `destroy`. The container emits a `flint-interaction` DOM event for every
semantic event, with the interaction id and the resolved target, so a host can listen without
knowing the preset.

The chart also owns its state, and a host reads it instead of replaying the gestures.
`getState()` returns a `ChartState`: the emphasized marks (`selected`, previews included, and
`entries` to tell each update's share apart), the hidden legend values, the shown viewport, and
the rail windows. Each mark's `value` is its meaning in field terms: a bar's category and
measure, a legend item's channel and value, a histogram bar's field and range. It holds the
chart's own columns, never a column the renderer added to the drawn row or one the chart
computes to tell its marks apart. Where a mark shows something computed, the chart template
states it by name: a box's statistics under its measure (`{ Mass: { q1, median, q3 } }`), a
calendar day and its total under the date and value fields with its `week` and `weekday`, a
waterfall step's running total as `from` and `to`, an ECDF point's `share`, a density curve's
measure and `density`. A slice that sums a palette's folded tail holds the folded field (`Others
(4)`). A stated name stands in place of a column of the same name, which stays in the mark's
`records`. A selector names a mark by the fields that tell its marks apart, under the names its
value gives them and under any theme, and by a name that states one value (a calendar's total, a
step's `to`). A field a mark spans a range of is named by a value in that range (a histogram bar
by `Score: 25`); the bar that ends at the field's largest value holds it. A value a mark reports
without being told apart by it (a waterfall step's amount, a histogram bar's `count`) and a
group such as a box's statistics are not selected by. A theme that folds a palette's tail leaves
the folded field as what tells the marks apart: a slice that sums the tail is selected by its
label, and the key's label for a tail the chart does not sum names no mark.
`onChange(callback)`
fires after each render with a `ChartChange`: the phase (`preview` while a gesture runs, `commit`
for a committed change or a host call, `cancel` when a gesture ends with none), the gesture's own
hit and geometry, and the state after the change. The DOM event is the raw gesture record, fired
before the chart reacts; `onChange` is what the chart shows, fired after. The rows stay with the
host: it queries its own data from the values and the geometry, and the chart hands over no copy.

## §2.5 Motion

A committed update eases from what the chart draws to what the update says; a preview shows at
once. The phase decides, not the source: a click, a legend toggle, a brush release, a reset, and a
host's `applyUpdate`, `setUpdates`, `clearUpdate`, or `dispatch` commit and move, while a hover, a
pan, a wheel zoom, a brush in progress, and a host call with `phase: 'preview'` follow the hand.
A host that streams a drag sends previews and commits where it lets go; `phase: 'cancel'` drops
the preview with that id.

`transition` is the one knob. The first one named wins: the call's, the interaction's (every
preset takes `transition`), the chart's (`interaction_spec.transition` or
`mountChart({ transition })`), else 300 ms. `{ duration: 0 }` or `false` jumps, and
`prefers-reduced-motion` turns every duration off. The same transition names its easing,
`ease-in-out` by default or `linear`, and the chart's own transition takes `reveal`, which
animates the first paint. Motion is interaction state, not style: `theme_spec` does not carry it,
the assemblers never read it, and a static render has none.

### One model

Every animation is a change from one drawn scene to another. A committed update changes the chart
on screen into itself with the update applied; a new chart type changes it into the next chart; a
first paint changes an empty chart into the chart. In each, an item leaves, stays or arrives,
matched by meaning: an element by its identity, a scale by its name, an axis label by its value, a
legend entry by its value, a note by its target. One plan states what names an item and how the
stages of a change are timed. Two drawers read it, and each pairs the items it draws: one moves a
chart in place, pairing each mark with where it stood; the other draws two charts on a layer while
they hand over, pairing their outlines. The plan says whether an arriving item fades in or is built; a further
effect would be a further name there, read by the drawer that draws it.

### What moves and what fades

What moves follows from why it moves: so the reader can follow what changed. Three rules decide.

A mark and the axis it is read against move through the same scale; what is animated is the
mapping.

A change is read in two steps. Flint first says what kind of change each item went through, and
that is not a choice: an item arrived, an item left, a quantity changed (a position, a length, an
angle, a size, a colour), or a word changed (the side a label hangs from, its text). Each kind is
then drawn by an effect, and the effect is a choice with a default.

| Kind of change | Default effect |
|---|---|
| Arrive, leave | fades in or out where it stands |
| A quantity changes | moves from the old value to the new one |
| A word changes | switches once, set back by what the switch moved it, less as the change runs |

The defaults follow one reading: a move says a value changed and a fade says a thing came or went.
So only what exists on both sides of a change moves, and what has no counterpart fades: its
presence changed, not its value, and a bar that shrank to its baseline would say its value fell
to zero. Flint never picks an effect that reads as another kind of change; an author may.
An axis label is one case of each: it glides with its band and turns to its new angle, both
quantities, and takes its new anchor at once. A chart's title does not move; an axis title names
its field and follows its axis when a change of chart moves it.

*Proposed.* An effect is a name in the plan, and a drawer draws the names it knows. A further effect
(a drop, a dissolve, a curved move, a number that counts) is a further name, stated against what
every item has (opacity, an offset, a size about an anchor, a clip, the path of a position) and not
against a mark type, so one definition serves every chart type. `transition` names the effect of a
kind (`{ arrive: 'drop' }`) where it names the duration and the easing today.

A change runs in stages, leave, move, arrive, and every item plays in the stage of its kind: an
axis label that arrives waits for the arriving marks. The steps inside one effect, a drop that
overshoots and settles, are that effect's own curve over its stage.

*Direction.* A change is read best one cause at a time. Every frame stays a true chart: a mark
always moves with its axis, never ahead of it or behind it. What can be split is the cause. When
the data changes and the axis rescales in the same update, the axis rescales first with the marks
keeping their values, then the values change under the new axis. Simple changes keep running
together.

Three things can be chosen, each on top of what Flint decides:

- **When.** The stages of a change and their order, one cause per stage.
- **How.** The effect that draws each kind of change, and its easing. An effect is stated against
  what every item has, never a mark type. Flint's defaults never show a value the data does not
  hold. An author may choose otherwise.
- **Between chart types.** A change of chart is one more kind of change: of coordinates (bars to a
  pie), of aggregation (segments to totals) or of orientation (columns to rows). Each has named
  effects (curl, dissolve, turn, cross-fade), not one per pair of charts.

A preset names a set of these choices, as an interaction preset does.

A state in between, such as bars that stack before they merge, is a chart of its own. A sequence
of states is several changes in a row, each planned like any chart. Timing and states stay
separate.

A first paint builds each mark from its own zero. It has nothing earlier to contradict, so a bar
may grow and a line may draw.

### Identity

An element's identity is what it is about, not what it says: a bar's category and series, a line
vertex's x and series, a radar vertex's axis and series, a Gantt bar's task. Its values (a bar's
height, a vertex's position along its spoke, a task's dates) are what change. The chart type
declares it: by default the fields it keys on, less those a channel draws as a quantity; a type
whose roles differ (a Gantt's dates are values, a line's dates are its index, a bump chart's
rank is its value, a density's curve is its group) states its own. The data's own types add to
it: a field typed as a name of things (an ID, a place, a person or product, by the type's family
in the type registry) joins the identity, drawn or not, where it tells apart the drawn rows of
every mark, so a scatter of countries coloured by region follows each country. The check runs on
the drawn rows, and both frames of a change are keyed by the identity the old rows were drawn
with. A mark whose items one identity field tells apart on its own (a label at each series' end)
is matched by that field (unless the new items repeat it, when they are matched by their whole
identity), and a mark derived by a rule (a theme's first and last point of each series) states
what each of its items is, so both move with their series. Rows the chart's fields cannot tell
apart (two years of one country with the same value, on a chart that draws no year) are still
separate marks: each after the first is named by its place among them, so every drawn mark can
be selected, listed in the state and matched on its own. A mark that summarizes rows (a box, an
aggregated bar) is one mark for all of them, and keeps one name.

Everything that must follow an element through a change reads the same identity. A held
selection, a hidden series and a note re-find their elements among the new rows: a `where` or a
`key` runs again as the predicate it is, and an element a reader picked is found by its identity,
so a changed value never makes it another element. One that is absent recedes the rest until it
returns. A held window follows what it frames. On a time or place axis it frames a stretch of
things, and stays while it lies inside the range the new rows span. On a value axis it frames the
values the rows held when it was chosen, and stays only while the rows continue them: every
element on both sides keeps its values, and rows may be added or dropped. New values for the same
elements release it, on a chart built again as on one changed in place. The animation matches marks by it, so a value moves rather than fading out and in. Where
a chart has no identity (anonymous points, or several sharing a colour), each row is its own
element, and a change of data starts it afresh; a path no key names follows a change only when it
is its mark's one path (a regression line).

### A committed update

A committed change moves each continuous scale an axis reads from the domain drawn to the new
one, linearly or, on a log scale, geometrically, and axes, ticks and gridlines ride it. Marks
move in data units: each frame mixes a row's value toward its new one and places it through the
scale as that frame draws it, so a bar sits on its gridline mid-way. What a scale does not
explain moves in screen units: a new order (the labels and ticks of a discrete axis glide with
it, landing where the backend places them), a stack re-forming, sizes, angles, colours. A chart
whose size follows its data (a bar per category) moves to its new size with the change, and while
it moves a line clips to its plot: a stretch it lost slides out through the edge with the scale,
and a stretch it gained slides in. After a change of rows the chart at rest is the chart a
first paint of those rows would draw: the plan is made again for them, and what it decides from
the rows (a band's step, the plot's size, the ends of an axis, a colour key's entries) is set in
place. Under a filter a colour keeps its place among every row of the chart instead. Legend entries fade between shown, dimmed and hidden. A text
that says the same but for its numbers counts from one to the other ("72" to "88", "90% of 80" to
"104% of 85"), in place or across a handover. A binned colour key (a quantize or threshold scale)
moves its bins the same way, so its labels count. A mark drawn from aggregated rows is matched by
the identity fields its rows kept, and the group that clips a stack of rounded bars to its ends
moves with its bars.

A continuous axis carries its ticks across a committed change: it draws the values on both sides
through the moving scale, a value on both sides moves, one on a single side fades out or in with
the move, and each label keeps the text it shows at rest. A tick is drawn only inside its scale's
range, so one at the range's end leaves or arrives through the plot's edge as the range moves.
Axis ends the layout plan decides from the rows (a ruler's rounded domain and ticks, a dot axis's
padded domain) are planned again for the rows a chart is sent, so the scale moves to them rather
than keeping the ends of the rows it mounted with. An end the new rows plan no value for is left
to the backend, and a new room plans the ends again for the rows on screen.

The chart's title, the room each axis takes for its ticks and labels, which places the axis
title, and the room around the plot, move from one resting layout to the next, starting from the
last one, never from a preview on screen; a faceted or concatenated chart lays out its own room,
which is fitted to the new layout once the change comes to rest. Legend entries within a legend
and the boxes of facet and concatenated panels take their new place at once.

A post-encoding transform on each mark does the mixing from a frame captured before the render,
so no data transform re-runs per frame, SVG and canvas move alike, and a change mid-flight starts
from the frame on screen. A change that would jump while a motion runs (a zoom during an animated
sort) is carried to where the motion was heading, over the time it had left. At rest the
transform passes the marks through untouched, so a chart that is not moving costs what it would
without motion. `set-viewport` moves the same scales through its own domain path. `getState()`
reports where an update goes, never a frame, and a host's call resolves when the motion ends.

Rows a chart cannot take in place, because they change what it is built of (a KPI card per row),
draw it again with them, and the two charts trade places as a new input's do: marks naming the
same elements morph, the rest fade. Past 2,000 drawn items a
committed change jumps. Scales in the chart's top scope move; a faceted or concatenated chart's
own scales do not yet, and its marks move in screen units. A line in a facet cell clips to its
panel at rest too, since a clip changes the bounds the panels are laid out by.

### Stages and time

The stages of an update run in order: rows that leave fade out where they stood, what stays
moves, rows that arrive fade in; a note or an overlay the update adds waits for the marks to
land. Each stage has its own time. `duration` names the move; a fade stage takes half of it; a
stage with nothing to do takes none. So a change of values takes the duration, and a filter that
drops some rows and adds others takes twice that (150, 300 and 150 ms). When nothing stays and no
scale or size moves, the old rows fade out and the new ones fade in, each over half the duration,
so the plot never stands idle.

`linear` holds one speed and runs the leave, move and arrive stages together over exactly the
duration, so data that streams in at a steady interval slides on without stopping at each update.

The plan gives each item its own stage, so the items of one stage may start one after another
(the order of arrival, below) and still end within the stage.

### First paint

With `reveal`, the first paint is the change from an empty chart. The frame (title, axes,
legends) stands at its planned place from the first frame and the marks arrive; since nothing
leaves or stays, arriving takes the whole duration. Without `reveal` the chart appears at once.

Each mark is built from its own zero, read from what the mark draws and not from its chart type,
so a new chart type needs no rule of its own. A mark is built by the first of these it has:

| The mark has | It is built by | For example |
|---|---|---|
| An index it runs along | being revealed along that axis | a line, an area |
| An extent on a scale | growing from its base, toward zero where the scale includes it | a bar, a stack growing as one, a wedge sweeping open |
| A size | growing where it stands | a dot |
| None of these | fading in | a label, a region, a heatmap cell |

Items arrive in the order the data has. Where a field on a position axis orders them (a date, a
rank, a bin, by its type) they arrive along it, as a wave spread across the duration, so ten
items and a thousand both end on time: a line draws along its axis and points appear one after
another. Where no field orders them (countries plotted by two measures) they arrive together,
since an invented order would suggest a sequence the data does not have. `reveal: { by: field }`
states an order that is the author's: items that share a value arrive together, and the values
follow the field's own order.

### Versions and play

Some fields hold versions of one chart: each year, each scenario, is the same marks drawn again.
Which field that is belongs to what the chart is, so `chart_spec` names it on a channel of its
own:

```json
"encodings": { "x": "Country", "y": "Output", "version": "Year" }
```

The chart draws one version at a time: the first, or the one `initial` names
(`"version": { "field": "Year", "initial": 2012 }`). The first is the earliest or the smallest
where the values have an order (numbers, dates), else the first in the data. The versions are
never added together, since each is drawn from its own rows. Every backend draws that one
version, and so does a static image. The field is on no other channel: a year on a line's x is
the line, not a version of it.

Stepping through the versions is behaviour, so it lives in `interaction_spec`. Data played over
time is not a kind of motion but a source of changes: a timer, as a click is one. The control is
a row of `filter-controls` that always holds one value and plays: a play and pause button, and a
control to step by hand, a scrubber where the values have an order, otherwise buttons or a list.
A mounted chart with a version field has that row without an entry, as it has a tooltip; where a
`filter-controls` entry is present the row joins its strip. Listing the field sets how its row
plays, and `"defaults": { "version": false }` takes away a row no entry lists:

```json
{ "type": "filter-controls", "options": { "fields": ["Region", { "field": "Year", "play": { "interval": 500, "loop": true } }] } }
```

The timer steps through the versions in their order, and each step commits as a reader's choice
would. While it plays, a step moves linearly over `interval`, one second by default, so the
chart never stops between versions. A reader who touches the control pauses it, and it stops at
the last version unless `loop` starts it over. Which version is on screen and whether it is
playing are state, so no spec holds them: a chart mounts paused, on the version it draws first.

| What | Where | Key |
|---|---|---|
| Which field holds the versions | `chart_spec` | `encodings.version` |
| The version drawn first | `chart_spec` | `encodings.version.initial` |
| Whether the measure axes hold across the versions | `chart_spec` | `encodings.version.axes` |
| How the control plays, its label | `interaction_spec` | the field's entry in `filter-controls`: `play` (`interval`, `loop`), `label` |
| Whether the control is there without an entry | `interaction_spec` | `defaults.version` |
| The version on screen, whether it is playing | state | `getState()`, `dispatch(id, { field, value })` |

One preset draws three kinds of row, and they differ in what the chart knows:

| Row | Holds | Asked by | The chart without interactions |
|---|---|---|---|
| A filter | any subset, All included | a field listed in `filter-controls` | every row |
| A one-value filter | exactly one value | `all: false`, or a field where All would draw the marks over each other; `play` adds the timer | every row |
| The version row | exactly one version; it plays | `encodings.version` | one version, on axes held across them all |

The control is the same in the last two. Only the version field makes a static image, another
backend and the axes right, because no assembler reads `interaction_spec`. A highlight-mode
filter keeps every row drawn, so it cannot hold the version field: an entry that lists it loses
the field with a warning (§5). A backend that runs no interactions drops the controls with the
rest; the chart stays on the version it draws first.

A chart with a version field is planned once for all its versions, when it is compiled, and
again for what each version alone shows:

| Planned over | What |
|---|---|
| Every version | the span of each measure axis, x or y; the plot, where no band axis sizes it; colour scales; the title's fit and the room kept for furniture |
| Each version | the bands of a category axis and their order; the marks |

Each scale is decided on its own, so a horizontal bar chart's x holds as a vertical one's y does,
and a scatter holds both. The span is the union of the spans each version would be given alone
(a stack's tallest total, not the sum over the versions), and the axis rounds and ticks that span
by the rule it rounds any data with. A category axis follows each version, so a top ten stays ten
bands while its members change.

One axis cannot show versions that differ too far: where one version's largest value is a hundred
times another's, the smaller draws within two pixels of the baseline. Such a scale follows each
version instead, and the chart reports it (`version_axis_follows`). `"axes": "independent"` on
the version encoding asks for that on every measure axis. The author's choice is one for the
chart; the data's test is per scale.

Where each facet panel scales its own y (`independentYAxis`), each panel holds its own span across
the versions: the panels still differ from one another, and none moves between versions. The
hundredfold test runs for each panel, so one panel can follow while the others hold. The span is
the panel's values in every version; the backend rounds it and sets the ticks, as it does for any
panel that scales itself.

A template that builds its own scales reads the same held spans. A Bar Table's bars end on the
span of every version's rows as the table draws them, with the tail folded into "Others"; its
share column is still each version's own. A Sparkline holds each strip on its own values, as a
facet's panels do.

Three things still follow each version. A time axis, and an axis the backend computes (a count, a
binned or aggregated measure), read their span from the version's rows. A category axis's labels
take the room the version's names need, so a longer name moves the plot's edge. An axis that reads a
scale the plan does not hold (a second layer's, a template's own) is not held, and the chart
reports that (`version_axes_not_held`). Only the Vega-Lite backend holds
axes; the others draw the one version on axes planned for it.

### What decides it

| Decided by | What |
|---|---|
| The data's semantic types | which fields name an element; whether a field gives an order of arrival (a date, a rank, a bin) |
| What a mark draws | how a first paint builds it (an index, an extent, a size) |
| The chart type | the identity fields; the channel a mark draws its value along; a polar origin |
| The spec | `transition` (whether, how long, which easing); `reveal` and `reveal.by`; `encodings.version` (`field`, `initial`, `axes`) and `play` on its `filter-controls` row (`interval`, `loop`) |
| The rows of every version | the span each measure axis holds; whether a scale's versions differ too far to share one |

A field whose type is unknown takes the safe choice: its items arrive together.

### Out of scope

Out of scope by the same rules: a preview, which follows the hand (a linked chart shows another
chart's hover as a preview too, cancelled when the hover ends); a resize of the room the
host gives the chart, which changes room, not meaning; a theme, which changes style, not meaning,
and so cross-fades at most.

### A new chart type

A new chart type is not an update: it changes `chart_spec`, what the chart means, so it reaches
the chart through `surface.setInput(input)`, which `FlintChart` calls when its `spec` changes.
The next chart mounts beside the one on screen, takes the host's layers and the filters, and
the two hand over with the same `transition`, by the same rules. While they do, neither
chart draws; a layer draws both, part by part, with the backend's own renderer. What the two
share moves and resizes from one to the other. An axis's title and labels are known by the field
the axis draws and their text, so they follow the field to another side; its ticks and gridlines
by the field, the scale and their value, since they stand across the scale's direction; and,
where the field is unknown, each by its side. A domain line by its axis, a title by its text,
a legend entry by its value, a
group's box by its place.

Marks that name the same element in both charts, by the identity both share, morph into each
other: a key one item holds on each side pairs those two; a key one item holds on one side and
several on the other pairs it with each of them, so segments merge into their total and a total
splits into its segments; a key several items hold on both sides names no element. When the
parts' values sum to the whole's, each part is its share of the whole: a stretch of the whole's
value as long as the part's, in the order the parts stand along it. The parts first stack into
their shares, each in its own colour, then fuse, their colours blending into the whole's, and
end tiling it exactly; parts already in their shares only fuse. A split runs the same way
backwards. A whole that is no sum of its parts (a mean, a maximum) has them grow into it, every
copy but one fading as they move. An area keeps a point per row, so each row takes the slice of area around its
point. Where the coordinate system changes, each item is walked by role, across its band and
along its value, from the channel its chart draws the value along, so a bar's length becomes a
wedge's sweep and its base the wedge's first edge. In one coordinate system the outlines move
point to point; between two polar charts they are walked by angle and radius, whichever channel
carries the value, about a centre that moves from one chart's to the other's, so a pie's wedge
narrowing into a rose's keeps its shape.

A change that needs stages gives each of them the duration. Between a cartesian and a polar chart
there are two: the items gather into the polar chart unrolled into a straight strip, laid along
the cartesian axis that plays the angle's role (a pie's sweep along the bars' values, a rose's or
a radar's along their bands, its reach then scaled to the bars' lengths), opened before the wedge
paired with the first item along the strip; then the strip curls about the point where the ring
faces the way it does until it closes, one strip per ring when there is a pie per panel. The
other way, the stages run backwards. A template that lays its points out about a centre of its
own (a radar) states it (`polarOrigin`), so its points are read by angle and reach. Between bars
side by side and the same bars stacked there are two as well, and a bar moves one axis at a time,
so none sweeps through another: bars that come to share a band rise to their places, then slide
together; bars that stop sharing one slide apart, then drop to their places. Between columns and
rows there are three: the chart squashes onto its baseline, travels to the new one, and grows
along the new axis. Parts that stack into their whole and fuse take two, and so does a whole
that divides into shares and parts them; what has no counterpart then leaves and arrives while
they fuse or divide.

What has no counterpart plays in the stages the marks play: in one stage it fades out over the
first quarter and in over the last; in two, out during the first and in during the second, while
what both charts draw moves through both; between columns and rows, out while the bars squash,
and in while they grow, while what both draw moves as they travel. An axis on a linear or a time
scale moves on the scale the marks are drawn on: drawn in one direction by both charts, each value
stands between where the two draw it, as far as the marks have moved, and a tick only one chart
draws moves with it, fading as the other's arrive and hidden outside the plot; between columns and
rows, each chart's value axis squashes about the bars' baseline as they do. A label fades as a
neighbour comes nearer than it stood, or than its own extent. When no marks morph, the
marks have no counterparts either, and what has none cross-fades over the whole change, so the
plot never stands empty. The chart's box moves from its size to the next chart's
with them. A reader's own selections, hidden series and zoom start afresh, and a new
`interaction_spec` needs a new mount. Past 1,000 items or parts on either side, the two charts
cross-fade.

# §3 The specification

```json
{
  "interaction_spec": {
    "interactions": [
      { "type": "click-highlight" },
      { "type": "legend-toggle" },
      { "type": "navigate", "id": "pan", "options": { "axes": "y", "pan": false, "reset": ["double-click", "escape"] } }
    ],
    "assistedTargeting": true,
    "keyboardTargeting": false
  }
}
```

One plain shape, on purpose:

- Every entry is an object with a `type`. There is no string shorthand.
- Options nest under `options`. A flat option beside `type` is rejected with a hint, so a habit
  from the factory call cannot vanish silently.
- `id` sits on the entry, never inside `options`. It defaults to `type`, so two entries of one
  type need explicit ids.
- The two surface policies, `assistedTargeting` and `keyboardTargeting`, sit beside the list.
  They describe the surface, not one interaction.
- Retained state is not part of the spec. It arrives from the host through the surface.

The resolver, `resolveInteractionSpec()`, turns the spec into definitions and tags each
`origin: 'spec'`. It knows nothing about the chart. It rejects what is malformed: an unknown
`type`, a stray key, a non-object `options`, an `id` inside `options`, a missing required
option such as `groupBy`, an unknown or unsupported `reset` gesture, a duplicate id, and a
top-level key that is not one of the three, with a hint for the two keys the spec once had,
`dismiss` and `updates`. Every message names the entry by index and type.

`composeInteractiveOptions()` merges the spec with what code passed to
`mountChart()`: spec entries first, then code; a code definition with a spec entry's id
replaces it with an `info` warning; a malformed spec or a repeated code id throws; the
surface policies come from code when it sets them and from the spec otherwise; a backend that
runs no interactions ignores the spec with one `info` warning.

# §4 Chart semantics

Presets speak in data: "the bars for Asia". The renderer speaks in pixels. Each chart type owns
the translation, in `semanticInteractions` on its `ChartTemplateDef`. The assembler calls it
once per chart with the resolved encodings, and the runtime reads the result.

It returns a dictionary in three parts:

- **Roles.** `fields`, `categoryField`, `seriesField`, `legendFields`, `selectableMarks`: which
  fields play which part, which legend belongs to which field, which mark names a click can hit.
  Presets such as `click-group-focus` read these.
- **Two functions.** `resolve(event, context)` takes the physical hits under the pointer and
  returns a `SemanticTarget`: the data elements plus a visual kind and role such as `bar` or
  `legend-item`. `presentUpdate(update, context)` takes a generic update and returns the
  chart-specific version, for example where an annotation may sit on a bar.
- **Presentation.** `renderHoverStyles`, `renderSelectionStyles`, `annotationMarkType`,
  and where a template chooses its own reorder axis, `reorderAxes`.

This dictionary says **how to read** a chart. It does not say **what the chart type supports**.
Every one of the 36 Vega-Lite templates has one, so its presence carries no information about
support. That distinction is the reason the next section exists.

# §5 Capabilities and admission

## §5.1 Eight capabilities

A capability is a fact about a chart that at least one preset reads at runtime. There are eight,
`INTERACTION_CAPABILITIES` in core:

| Capability | The chart type says | The data confirms |
|---|---|---|
| `elements` | `elements: true`: marks resolve to data rows | nothing |
| `cartesian-region` | `region: ['cartesian']`: a rectangle, interval, or lasso drag resolves marks | nothing |
| `angular-region` | `region: ['angular']`: a sector drag resolves marks | nothing |
| `navigation` | `navigation: { axes?, geo? }` | a continuous field on x or y, on an unfaceted chart; or a projection |
| `reorder` | `reorder: { axes?, includeConnectiveMarks?, markTypes? }` | a discrete field on x or y, on an unfaceted chart |
| `legend` | `legend: true` | a discrete field on a legend channel |
| `discrete-axis` | `discreteAxis: true` | a discrete field on x or y |
| `index` | `index: true`: one x position reads every series | a field on x |

The three region and element capabilities are geometry, so the template is the only source.
The other five are confirmed against the encodings. `navigation` and `index` are also curated:
not every chart with a continuous axis should pan, and `index` names a reading model that only
some chart shapes have.

A polar chart declares both regions. A rectangle or a lasso resolves its arcs by pixel bounds,
and an interval brush on it is honoured as a sector.

## §5.2 What the type declares

Each template carries an `interactionSupport` block, `ChartInteractionSupport`:

```ts
interactionSupport: {
    elements: true,
    region: ['cartesian'],
    navigation: {},
    reorder: {},
    legend: true,
    discreteAxis: true,
},
```

An absent key means never. A present key means the type can have it, and the data decides the
rest. The block is the gate: if a template leaves a key out, the data cannot switch it on. The
appendix lists all 36 blocks.

## §5.3 What the data confirms

At assemble time the Vega-Lite assembler intersects the block with the resolved encodings and
writes the result into the compiled spec, beside the dictionary:

```ts
_interactionSemantics: {
    ...templateSemantics,
    chartType: 'Bar Chart',
    capabilities: ['elements', 'cartesian-region', 'navigation', 'reorder', 'discrete-axis'],
    navigationAxes: ['y'],
    reorderAxes: [{ axis: 'x', field: 'country' }],
    ...
}
```

The list above is a bar chart with no colour field: `legend` is declared but not confirmed, so
it is absent. `capabilities` is the single authority admission reads; no second reading of the
plan exists. The assembler writes `_interactionSemantics` for every Vega-Lite chart, so the
field is never absent on an assembled spec.

## §5.4 What a preset needs

One table in core, `INTERACTION_PRESET_REQUIREMENTS`, gives each preset the smallest set of
capabilities without which it does nothing:

| Presets | Require |
|---|---|
| `click-highlight`, `click-group-focus`, `hover-group-focus`, `click-annotate`, `context-activate`, `long-press`, `double-activate`, `inspect`, `accessible-navigation` | `elements` |
| `select`, `lasso-select`, `brush-x`, `brush-y`, `linked-brush` | `elements`, `cartesian-region` |
| `brush-angle` | `elements`, `angular-region` |
| `navigate`, `brush-zoom` | `navigation` |
| `legend-toggle` | `legend` |
| `axis-highlight` | `discrete-axis` |
| `drag-reorder` | `reorder` |
| `inspect-index` | `index` |

A definition reaches its row through the `preset` name its factory stamps on it. A definition
made by hand, with no preset, needs nothing; its author is responsible for it.

## §5.5 The match

`admitInteractions(plan, interactions)` runs at mount, in the compile step, with the plan the
assembler wrote:

1. For every interaction, every required capability must be in `plan.capabilities`. The first
   one missing decides the message: `Interaction "legend-toggle" requires a discrete legend;
   Bar Chart has none.`
2. A `navigate` that asks for an axis the chart does not navigate is refused by axis, because
   the capability alone cannot judge `axes: 'x'` against a chart that navigates y.
3. One trigger, one owner. `triggersOf(definition)` reads the triggers a definition takes for
   itself from its event source, its affordance keys, its state group, and its reset list: the
   navigation, region drag, and element drag slots, the plot drag, the double-click, and the
   legend, axis, and retained-focus mark clicks. For each trigger two definitions share, the one
   that can give it up and keep the rest does so through `withoutAffordances` with an `info`
   warning; otherwise the later entry yields whole, a spec entry always yields to a code
   definition, and two code definitions throw.

The origin decides the consequence. A spec entry is dropped with a `ChartWarning`,
`unsupported_interaction` or `conflicting_interactions`, and the message ends with "The
interaction was dropped." A code definition throws with the same sentence. Warnings reach
`surface.warnings`, the console once, `validateChart()`, and the MCP `validate_chart`.

## §5.6 Why two layers and not one

Inference from the assembled chart alone was the model before this one, and it admitted every
preset on every chart type: every template has a dictionary, so "has element semantics" was
always true. The data cannot say no where the type must: a heatmap binds a colour legend that
is continuous; a rose binds a nominal x whose labels are sectors; a KPI card has a rect mark and
rows but no plot to drag on. And three readers need the answer before any data exists: an agent
calling `list_chart_types`, the generated reference, the coverage view.

# §6 Reset

Every preset that keeps state carries `reset`, a list of gestures that return it to neutral:

| Gesture | Meaning |
|---|---|
| `click-none` | a click whose hit resolves to no chart element: empty plot, margin, background |
| `double-click` | a double-click anywhere on the chart |
| `escape` | the Escape key while the chart has focus |

Each preset has a default list in the registry and a supported list; the resolver rejects an
unsupported gesture and any `reset` on a preset that keeps nothing. One dispatcher per chart
runs the gestures. A gesture resets only the interactions whose list holds it, each by its own
id: retained updates are cleared, a stateful brush clears through its controller, `navigate`
and `brush-zoom` fly home through the navigation controller, and a preset with closure state
drops it through `onReset()`. The flight home, like the zoom a brush commits, animates over
the interaction's `transition`, 300 ms by default; `transition: { duration: 0 }` jumps.
Panning and wheel zooming follow the pointer and never animate.

A chart with an `escape` reset becomes focusable and takes focus on a pointer press, so Escape
reaches the chart the reader touched last and no other. Host updates applied through the surface
are never reset by a gesture; the host clears them with `clearUpdate()`.

# §7 The pipeline

```
chart_spec + data ──► assembleVegaLite ──► spec + _interactionSemantics
                                             │   dictionary, chartType, capabilities,
                                             │   navigationAxes, reorderAxes, ...
interaction_spec ──► resolveInteractionSpec ─┤
options.interactions ──► compose ────────────┤
                                             ▼
                                   addVegaLiteInteractions
                                     admit ─► plan (admitted, warnings)
                                     instrument marks, scales, signals
                                             ▼
                                   mountVegaInteractions
                                     gestures, dispatcher, overlays, events
```

Which fact is decided where:

| Fact | Decided in |
|---|---|
| what the type offers | the template block |
| what this chart confirms | the assembler |
| what a preset needs | the core table |
| what is admitted, and the warnings | the compile step, through admission |
| how a hit becomes rows | the dictionary, at runtime |
| which gesture resets what | the dispatcher, from each definition's list |
| what the chart shows now | the runtime's state, read through the surface |

# §8 Hosts and discovery

- **`mountChart()`** reads `interaction_spec` from the input and merges it with code
  definitions. `<FlintChart>` mounts through it, so a host passes the spec and nothing else:
  a chart that declares no interactions renders static, with no runtime. The MCP
  the MCP `show` card, the site editor, and the site gallery mount this way.
- **`getState()` and `onChange()`** give a host the chart as context. The MCP view sends the
  state to the model after each committed change; an application panel follows a hover or a
  brush live through the previews.
- **`validateChart()`** runs the resolver and admission against the assembled semantics and
  returns the same warnings the mount would, before anything renders. A malformed spec is an
  `invalid_interaction_spec` error. The MCP `validate_chart` returns the same list. With
  `options.updates` it also checks each update op against the chart (key rows, overlay
  encodings, the presets a viewport or an order needs) in the same pass, so an agent learns
  what will not apply before the chart is drawn.
- **`supportedInteractionPresets(def.interactionSupport)`** lists the presets a chart type
  supports by declaration. `list_chart_types` returns it per chart type, and the Vega-Lite
  reference prints it. The data can still remove one at mount; the guide says so.
- **The coverage tab** in the Interactions lab assembles one representative case per chart type
  and shows every chart type against every preset: active for that data, supported by the type
  but not confirmed by that data, or never offered.

# §9 Extending the model

**A new preset.** Add its name to `INTERACTION_PRESET_TYPES` and its needs to
`INTERACTION_PRESET_REQUIREMENTS`, both in core. Add its options type to
`InteractionPresetOptions`, its registry entry with label, gesture family, supported and default
reset lists, and its factory wrapper, which stamps `preset` and attaches the reset list. The
mapped types make a missing entry a compile error. Regenerate the reference.

**A new capability.** Add its name to `INTERACTION_CAPABILITIES` and its phrase to
`INTERACTION_CAPABILITY_DESCRIPTIONS`. Add a key to `ChartInteractionSupport` and a line to
`declaredInteractionCapabilities`. If the data must confirm it, add the fact to the assembler's
`confirmed` map. Declare it on the templates that offer it.

**A new template.** Write its `interactionSupport` block: `elements` when it has a resolver, the
region kinds its geometry allows, `navigation` when a continuous axis should pan, `reorder`,
`legend`, and `discreteAxis` wherever the geometry permits, `index` only when one x position
reads across series. A test asserts every Vega-Lite template carries a block.

# Appendix: the declaration table

Generated from the templates by `npm run gen:reference`. Do not edit the table by hand.

<!-- interaction-support:start -->
| Chart type | elements | region | navigation | reorder | legend | discrete axis | index |
|---|---|---|---|---|---|---|---|
| Area Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Bar Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Bar Table | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Boxplot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Bullet Chart | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Bump Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Calendar Heatmap | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Candlestick Chart | ✓ | cartesian | x | ✓ |  | ✓ | ✓ |
| Choropleth | ✓ | cartesian | geo |  | ✓ |  |  |
| Connected Scatter Plot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Density Plot | ✓ | cartesian | x | ✓ | ✓ | ✓ | ✓ |
| Donut Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| ECDF Plot | ✓ | cartesian | x | ✓ | ✓ | ✓ | ✓ |
| Gantt Chart | ✓ | cartesian | x | ✓ | ✓ | ✓ |  |
| Grouped Bar Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Heatmap | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Histogram | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| KPI Card | ✓ |  |  |  |  |  |  |
| Line Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Lollipop Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Map | ✓ | cartesian | geo |  | ✓ |  |  |
| Marginal Plot | ✓ |  |  |  | ✓ |  |  |
| Pie Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| Pyramid Chart | ✓ | cartesian |  | ✓ | ✓ | ✓ |  |
| Radar Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| Range Area Chart | ✓ | cartesian | x, y |  | ✓ | ✓ | ✓ |
| Ranged Dot Plot | ✓ | cartesian | x, y | connective marks | ✓ | ✓ |  |
| Regression | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Ridgeline Plot | ✓ | cartesian | x |  |  |  | ✓ |
| Rose Chart | ✓ | cartesian, angular |  |  | ✓ |  |  |
| Scatter Plot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Slope Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Sparkline | ✓ | cartesian | x | ✓ |  | ✓ | ✓ |
| Stacked Bar Chart | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Streamgraph | ✓ | cartesian | x, y | ✓ | ✓ | ✓ | ✓ |
| Strip Plot | ✓ | cartesian | x, y | ✓ | ✓ | ✓ |  |
| Table |  |  |  |  |  |  |  |
| Violin Plot | ✓ | cartesian |  |  | ✓ | ✓ |  |
| Waterfall Chart | ✓ | cartesian | x, y | rect marks | ✓ | ✓ |  |
<!-- interaction-support:end -->

Judgment calls behind the rows:

- **`elements` on KPI Card.** The template ships a resolver and an annotation presenter, so
  `click-highlight` and `click-annotate` work on the tile.
- **`reorder` absent on Violin and Range Area.** Both refused reorder before the block existed;
  Range Area's category axis is a path, and a test guards it.
- **`region: cartesian` on Bar Table, Bullet, Sparkline, Calendar Heatmap, Map, Choropleth.**
  The region controller resolves marks by pixel bounds, so a rectangle over rows, cells, or
  bubbles selects them. Only KPI Card has no drag region.
- **`discreteAxis` absent on the polar charts and the projections.** Their labels are sectors
  or place names, not categories to click.
- **`index`** on the charts whose x is a shared index across series: the line family, the area
  family, bump, slope, density, ECDF, candlestick, sparkline, and the scatter family, where the
  lab's curated index-inspection cases rely on it.
