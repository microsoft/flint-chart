# Changelog

Starting with version 0.2.1, all notable changes to `flint-chart` and
`flint-chart-mcp` are documented in this file. The two npm packages are
versioned and released together, so each release entry covers both packages.
Versions 0.2.1 and 0.2.2 were development milestones and were not published to
npm; 0.3.0 resumed public releases after 0.2.0.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A first paint can animate: `transition: { reveal: true }` on the chart (`interaction_spec.transition`,
  `mountChart({ transition })`, `FlintChart`) mounts it empty and builds each mark from its own
  zero, read from what the mark draws: a line or an area is revealed along its axis, a bar grows
  from its base (a stack as one), a wedge sweeps open, a dot grows where it stands, and anything
  else fades in. Items follow the order the data has (a date, a rank or a bin on a position axis)
  and arrive together where it has none; `reveal: { by: field }` brings a field's values in one
  group after another.
- A chart names the field whose values are versions of it on a `version` channel in `chart_spec`:
  `"encodings": { "x": "Country", "y": "Output", "version": "Year" }`. It draws one version at a
  time, on every backend: the first, or the one `initial` names. On the Vega-Lite backend each
  measure axis is planned once over every version, so a mark's position compares from one to the
  next; `"axes": "independent"` plans them for the version drawn, and a scale whose versions differ
  a hundredfold follows each one with a `version_axis_follows` note. Where each facet panel
  scales its own y, each panel holds its own span, and the hundredfold test runs per panel. A Bar
  Table's bars and a Sparkline's strips hold the same way.
- A mounted chart with a version field has a control that steps and plays its versions, without an
  entry: a row of `filter-controls` that always holds one version, with a play and pause button
  that moves at one speed and a scrubber where the values have an order (buttons or a list where
  they have none). Listing the field in `filter-controls` sets it (`play: { interval, loop }`,
  `label`), other listed fields share its strip, and `"defaults": { "version": false }` removes a
  row no entry lists.
- A `filter-controls` field that holds one value takes `play`: `true`, or `{ interval, loop }`.
- `transition: false` jumps, wherever a transition is taken, and a transition may leave its
  duration out.
- Committed chart updates animate: marks move by their identity, scales and axes move with
  them, rows that leave fade out and rows that arrive fade in, in 300 ms by default. Every
  interaction, `interaction_spec.transition`, `mountChart({ transition })` and each host call
  take a `transition` (`duration`, `easing`); `{ duration: 0 }` jumps, and reduced motion turns
  motion off. Host calls take `phase: 'preview' | 'commit' | 'cancel'`.
- `surface.setInput(input)` draws a new input in place; `FlintChart` routes a new `spec`
  through it and takes `transition`. Marks that name the same elements in both charts morph
  into each other, edge to edge by the role each edge plays (a bar's length becomes a wedge's
  sweep). Between a cartesian and a polar chart they first gather into the polar chart
  unrolled, then curl into it, one ring per panel; between side-by-side and stacked bars they
  move one axis at a time; between columns and rows the chart squashes onto its baseline and
  grows along the other axis. Segments merge into totals and totals split into segments, and
  an area's rows take the slices around their points.
- Templates may declare `polarOrigin`, the centre a template that lays its points out in polar
  coordinates of its own (the radar) places them about.
- Templates may declare `identityFields`, the fields that name an element across data changes.
  A field whose semantic type names a thing (`ID`, `Name`, `Category`, a place) joins an
  element's identity, drawn or not, where it tells the drawn rows apart, so a scatter of
  countries coloured by region moves each country. Density, ridgeline and bump charts name
  their elements by group (and week) rather than by sample point or rank.
- When nothing stays and no scale moves, leaving rows fade out over the first half of a change
  and arriving rows over the second, instead of leaving the plot idle in between. Rows a chart
  cannot take in place (a KPI card per row) draw it again, each part handing over to the one in
  its place. A text that differs only in its numbers counts from one to the other.

### Changed

- **Breaking (interactions):** A reported mark (`element.value`) names what it shows, where it used
  to carry the renderer's column names. A box reports its statistics under the measure (`{ Mass: {
  min, lowerWhisker, q1, median, q3, upperWhisker, max } }`, the parts that box part draws) in place
  of `lower_box_Mass`, `mid_box_Mass` and the rest; a calendar day reports its date and total under
  the chart's date and value fields, and its `week` and `weekday`, in place of
  `__flintCalendarDate`, `sum_<field>`, `__flintCalendarWeek` and `__flintCalendarWeekday`; a
  waterfall step reports `from`, `to` and `kind` in place of `__wf_prev_sum`, `__wf_sum` and
  `__wf_type`; an ECDF point reports `share` in place of `__ecdf`. A density curve's point reports
  its measure under the measure's name in place of `value`. A column the chart computes to tell its
  marks apart is reported only under a name its template states, so a mark under a theme that folds
  a palette's tail no longer reports `__flintColorKey`; a slice that sums the tail reports the
  folded field (`{ Product: 'Others (4)' }`). A target selector names a mark by the fields that tell
  its marks apart, under the names its value gives them: a calendar day by its date field (in place
  of `__flintCalendarDate`), its `week`, `weekday` or total, a waterfall step by `from`, `to` or
  `kind`, an ECDF point by `share`, a histogram bar by the field it bins and a value in the bar's
  range (`Score: 25`, in place of `__bin_start` and `__bin_end`). `validate_chart` checks a selector
  against the rows where they hold its fields, and leaves a value the chart computes to be matched
  when the chart draws.
- A dot chart without a theme pads a continuous axis by the dot's radius where a reading sits on the
  axis's end, as a themed chart does, so the outermost dot is no longer cut by the plot's edge. The
  axis's rounded ends and ticks are as before.
- **Changed timing:** each stage of a change takes its own time instead of sharing the duration.
  `duration` is how long what stays takes to move; rows that fade out or in take half of it each,
  so a filter that drops rows and adds others takes twice the duration (150, 300 and 150 ms by
  default). A change of chart gives each of its stages the duration (bars to a pie: twice; columns
  to rows: three times). A `linear` transition still takes exactly its duration.
- `setUpdates` and `clearUpdate` take `{ transition }` as `applyUpdate` does, so a layer can be
  cleared at once without an empty update standing in for it.
- A linked chart shows another chart's hover as a preview and cancels it when the hover ends,
  instead of committing each pointer move.
- A change that would jump while a motion runs is carried to where the motion was heading over the
  time it had left; a change too dense to move ends the running motion and settles the layout.
- A discrete axis lands where Vega places it (`tickBand`, `tickOffset`, `labelOffset` and the
  rest), and a user field named like a Vega-Lite sort index is no longer dropped from reports.
- Axis ends a layout plan decides from the rows (a themed ruler's rounded domain and ticks, a dot
  axis's padded domain) are planned again for the rows a chart is sent, so a filter's version or
  a host's `set-data` moves the axis to its own ends. They were pinned from every row the chart
  mounted with: a themed bar chart with a year filter drew both years against the sum of the two.
- Planned axis ends are always written as `domainMin`/`domainMax`, so the ends planned for later
  rows land in the signals the chart mounted with. An end the later rows plan no value for is
  cleared and left to the backend, and a resize plans the ends again for the rows on screen.
- A continuous colour key follows the rows in every theme: where a layer read the same field through
  a scale of its own (cell labels choosing their ink), the key kept the mounted domain.
- A mark whose items one identity field tells apart (a label at each series' end) is matched by that
  field, and a mark derived by a rule states what its items are (a theme's first and last point per
  series), so both move with their series instead of fading out and in.
- **Breaking:** `brushZoom` and `navigate` drop `resetTransition`; their `transition` covers the
  reset too. The `NavigationTransition` type export is replaced by `TransitionOption`. The
  default viewport motion is 300 ms (was 400 ms).

### Fixed

- A radar whose rows hold one axis value draws that one spoke, where it left an empty chart sized as
  a band axis.
- A quantitative field on colour or size no longer counts as what tells two rows apart, so a
  heatmap's week or year filter is a control that holds one value.
- Under a theme that folds a palette's tail, a mark is selected by the field the palette folds, as
  it is without a theme (`Region: 'East'`), where the selector had to name `__flintColorKey`; the
  folded field also finds the mark's rows again. A slice that sums the tail is selected by its label
  (`Region: 'Others (4)'`), and `validate_chart` says when a selector names a value that slice has
  summed.
- A histogram bar that ends at the field's largest value holds that value, as the bar is drawn: its
  `records` and `count` include those rows, where they were left out, and a selector on that value
  finds the bar.
- `validate_chart` reads a selector against the rows the chart draws from, so a position a Ridgeline
  or Streamgraph samples and a Bar Table's "Others" row are accepted, and a row the table folds away
  is reported. It reports a histogram value outside the field's range, and a key's "Others" label
  that names no mark.
- A reported element (`element.value`) holds the chart's own columns. The columns a renderer adds to
  the drawn row (sort indices, stack ends such as `sales_start`, stacking and label order) are left
  out, and a user's field that ends in `_sort_index` is kept.
- A template that reads the full table (Bar Table) draws the rows a filter leaves, not every row
  the chart was mounted with.
- A filter's row of options keeps its scroll when it redraws and shows the chosen option; a field
  that states `all: false` is the one-value dropdown without naming a widget.

## [1.2.1] - 2026-12-06

Released together for `flint-chart`, `flint-chart-mcp`, and the Copilot Canvas plugin. A security
and maintenance release: nothing a chart draws or a tool returns changes.

### Security

- `cross-spawn`, which `flint-chart-mcp` reaches through `@modelcontextprotocol/sdk`, is locked at
  7.1.2, fixing command and argument injection on Windows
  ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m),
  [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh),
  [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f)). A fresh install of
  1.2.0 already resolves the fixed version; this release moves the repository's lockfile with it.

### Changed

- CI, CodeQL, publishing and the site's deployment run on current GitHub Actions (`checkout` and
  `setup-node` v7, `upload-pages-artifact` and `deploy-pages` v5, CodeQL 4.39.5).

## [1.2.0] - 2026-12-03

Released together for `flint-chart`, `flint-chart-mcp`, and the Copilot Canvas plugin.

### Added

- `options.locale`: one BCP 47 tag for the language the chart's data is written in and its reader
  reads (#188). This release covers month and day names: those of that language, read from `Intl` at
  run time (long and short, standing alone, in a date and next to a year, always in the Gregorian
  calendar), are tried next to the English ones, so a `Month` or `Day` field in German, Spanish,
  Dutch, Russian, Japanese or any language `Intl` knows sorts in calendar order, thins to round
  months on an axis, takes its place on a cyclic colour scheme and reads as months under a key.
  Names match in the language's own casing (Turkish `KASIM`, Greek capitals without accents). A name
  one character long (Japanese `金`) counts only in a field declared `Month` or `Day`, never in an
  untyped one. English data reads as before under any locale, and unset or any English tag (`en`,
  `en-US`, `en-GB` …) changes nothing. Formatting numbers, dates and readouts in the locale follows
  later; they stay `en-US`. A tag that cannot be read leaves the names in English with an
  `unknown-locale` warning on every chart, on all six backends; a known tag without names carries
  `locale-names-unavailable`. The Python port reads the names from `babel` (`flint-chart[locale]`)
  and carries the same warnings in `_warnings`; without babel, a non-English tag keeps the English
  order with `locale-names-unavailable`. Contributed by @PhilflowIO (#188, #192).
- The first-layout search (`options.layoutSearch`, on by default wherever a `canvasSize` is given;
  Vega-Lite single views and small multiples). A chart's first layout set aside a fixed 50 × 40 px for
  its title, keys and axes, never measured, and the canvas fit repaired what that got wrong. The search
  measures that furniture and lays the chart out again with it, measuring once more where the furniture
  changed with the plot; where that layout reads well, it is kept. A first layout already within its
  canvas, with no side to gain, is kept as it is, and plots no allowance sizes (pies, calendars) are laid
  out as before. Otherwise it also tries the fit on it, the chart as v1.1 laid it out, and a second round
  after a fit that changed the layout outright (skipped where v1.1's layout already reads clearly better),
  six tries at most, keeping the one that reads best as shown. It stops early only at a layout whose plot
  stands within a fifth of the first layout's shape and whose keys beside the plot take less than a
  quarter of the canvas's width (wrapping their names may give the plot room: a scatter with five long
  names, 223 → 258 px of plot width). A planned layout gives back, once, room its own furniture leaves
  unused. What the search tried is attached as `_layoutSearch`, and every Vega-Lite spec says how many
  layouts planning it took (`_layoutsPlanned`).
- Small multiples are laid out with their furniture measured too, at most four rows deep; where that does
  not read well, also at the wrap whose grid best fills the room left (`W`), and with long keys moved
  above the panels (`K`). Every panel drawn counts by its area and every panel left out costs (a grid
  capped at the rows its room holds had dropped two of six cities); a panel under its 60 px floor costs
  in proportion, and so do the grid's shape (1–2 wide to tall) and its empty cells. An author's
  `facetColumns` stands, and a resize starts from the wrap on screen.
- Every layout the search plans keeps the plot's shape, as the aspect guard keeps a refitted one: between
  its first layout's, its base's and its banked ratio, within 1.15×, the room that frees left unused, so a
  plot is never stretched to fill what its furniture leaves (gallery at base size, 1,466 charts: plots
  more than 1.15× off v1.1's shape, 146 without the hold → 115).
- `plotAspect: { min?, max? }`: the shapes the plot may take (width ÷ height, each panel's), held by its
  free sides and ranked by in the search; a theme may state it in `compileDefaults`. Flint infers no
  range of its own.
- Cyclic colour. A cyclic field (`Direction`, `Month`, `Quarter`, `Week`, `Day`, `Hour`) whose values
  wrap the cycle (four or more, no gap over half of it) is coloured round a loop at each value's place
  on the wheel, so December stands beside January; an arc that does not wrap (Jan–Mar, only N and W)
  keeps categorical colours. A cyclic ramp takes `scheme` (`horizon`, the default, `wheel`, `twilight`,
  `twilightshifted`, `romao`) with `domain` and `bins`, and keeps it under a theme.
- `marks.stackOrder`: the order stacked bars and areas stack their series in. `firstAtBase` (the default)
  stands the first series on the baseline, or at the left of a horizontal stack; `firstOnTop` is
  Vega-Lite's own order; `largestAtBase` ranks series by their value at the run's first point. Bars,
  value labels and band labels share one order. Vega-Lite only.
- Dot fills: `geometry.point.fill: 'tint'` draws a pale fill (`fillOpacity`, default 0.3) under a ring in
  the series ink, its key swatches matching; `geometry.point.vertexFill` fills a line's vertex dots apart
  from a scatter's dots (rings on lines, filled bubbles). Vega-Lite only.
- `legend.swatch` takes `roundedSquare`, one swatch for every mark (a line series keeps its stroke) or one
  per mark family (`{ line, area, bar, point, arc }`); `legend.swatchSize` sets the chip in px.
- `chartProperties.zeroLine_x` / `zeroLine_y`: the reference line at an axis's zero. `true` rules it (at
  the field's pivot: 0, 32 for °F, a stated `divergingMidpoint`) where the house would not; `false`
  removes it. Unset, a zero that means something is ruled as the house rules it, an arbitrary one is not.
- `legend.frame` (`content` | `plot`): where a row of keys above the plot starts. Unset, it follows
  `titleBlock.frame`, so the keys start at the headline's edge.
- `IndexNumber` semantic type: a value against a base (100 = the start, or 2015 = 100), whose zero is arbitrary, so a
  line's value axis fits the data instead of reaching zero. Several series on a line that all start
  at exactly 100, typed with a generic measure (`Quantity`, `Number`, `Amount`, `Price`), are read as
  an index for the zero decision too; bars keep zero.
- Themes shape a measure ruler beyond its spacing, on `structure.axis.measure` (or `.x` / `.y`):
  `tickDensity` also takes a number of px; `guides: { min, max }` bounds the count of guides;
  `steps: '1-2-2.5-5'` counts in 2.5s too, where they print whole; `ends: 'data'` (or per mark,
  `{ bars, lines }`) ends the axis at the data, unlabelled; `restep: 'never'` keeps the step however
  empty the plot.
- An encoding turns its axis off: `axis: false` hides the axis (labels, ticks, line and title) and
  `labels: false` its tick labels. A unit the hidden axis would have carried moves to the value labels,
  else after the author's subtitle; where it can go nowhere, an info warning (`unit-not-drawn`) says so.
- `annotate-reference` update op: a dashed (or solid) line at one value of x or y, an average or a target,
  its label in a gutter the chart sets past the plot (right of it for y, above it for x) so it never
  covers a mark. The plot gives the gutter's room, so the canvas holds.

### Changed

- Stacked bars and areas stand the first series on the baseline, as most style guides draw them, instead
  of on top; a key listed down beside a vertical stack lists the series top-down, as the segments stand.
  Put a series on the baseline by listing it first in the color order (`sortBy`); a theme states
  `marks.stackOrder: 'firstOnTop'` for the old order.
- A category's locked colour (`colors`) takes its palette entry's place among the others: entries within
  OKLab ΔE 0.12 of it are skipped, so it never stands beside a near twin (`#1f77b4` beside `#4c78a8`).
- A diverging ramp whose data run much further on one side of the pivot than the other (the shorter arm
  under ¾ of the longer) is cut to the stops the data reach, anchored at the pivot, so each side keeps
  its true strength; its key reads the ends and the pivot (−10 · 0 · 50 for −0.9 … 49).
- Size and colour keys read their values as a ruler does. A size key ends at the round values at or just
  past the data (magnitudes 4.5–7.7 key 4 · 6 · 8, not 1 · 2.5 · 5), each about the size of the mark it
  stands for. A ramp labels round values inside its span, one per 40 px (stepping down on a short ramp,
  so 1M–917M reads 200M · 400M · 600M · 800M); a ramp's and a stepped key's numbers compact as the axes
  do, with exact decimals (0.2, not 0.20).
- `legend.placement` lists the edges a house allows, best first. A key goes elsewhere only where none of
  them holds it, or where staying would show the chart below the legibility floor, and the plan reports
  it (`key-placement-departed`). Within a canvas, it leaves only for an edge that gives the plot at least
  a fifth more room (five long names in a top-only house stand on the right instead of in five rows above
  a squashed plot); where leaving gains the plot little, the key keeps the house's edge.
- A row of keys above the plot starts at the headline's edge (`legend.frame: content`), past the y labels,
  as the title block does; under `frame: plot` it starts at the plot. Above a wrapped facet it starts at
  the drawing's edge too, above the first panel's header (Vega sets a facet's shared y axis past whatever
  its panels draw left of the plot, so the keys may stand a few px inside the headline's edge).
- Keys beside a single plot start at the plot's top; one too deep for the plot and the x axis under it
  rises into the band over the plot that nothing spans beside it (a flat y title, the ruler's top label)
  before it runs on below.
- Keys in a row above or below the plot are placed first and wrapped after: names flow into rows before
  one breaks onto lines, and one breaks only where its lines show it whole. A name cut short even so
  stands on one line, cut once, not on two lines each cut ("Manage… / professi…"). A broken name is
  balanced, as many lines as it needs at the narrowest width that holds it ("Natural resources, /
  construction & maintenance"). Beside the plot, long names still run to three lines.
- Under a title, the gaps from the title block to keys above the plot and from those keys to the plot
  follow the size of the title block's last line, so the header keeps one rhythm at every canvas size.
- An arbitrary zero the data crosses (°C, a year) gets no line by default, even where the house states
  `grid.zero`; `structure.axis.floating` decides the floor. A chart that asks (`zeroLine_x` /
  `zeroLine_y`, or a stated `divergingMidpoint`) gets it at the scale's pivot (0 °C, 32 °F) in the
  house's zero style, light where that axis draws no grid. Bars and areas keep their baseline at zero.
  Datawrapper states its dark zero line as `grid.zero`.
- A structure ink a house declares already as light as its presence (a grey sampled from its charts) is
  drawn as declared, not dimmed again; a darker ink is pulled back no further than the presence asks.
- `geometry.line.wash` is drawn under at most two lines; past that the washes overlap, and the lines are
  drawn plain (`wash-dropped`). A house that washes only a single series says so with a variant.
- Time axes below the hour tell the time one way: `9:45 · 10:00 · 12:00 PM`, with the opening label naming
  the half-day (`Mar 10, 2024 9:30 AM`), not `10 AM` beside `9:45` or a 24-hour context. Days step at the
  cadence itself where no month start follows (1, 8, 15, 22, 29).
- A stack's totals that print the same on every stack (shares that each make 100%) are not printed.
- Where a few guides leave much of the plot empty, a finer step stays within the house's density
  (sparse at most 5 intervals, normal 9) and may count in 2.5s where they print whole: an index at
  76–175 under a sparse house reads 75 · 100 · … · 200, not 50 · 100 · 150 · 200. Where no finer step
  fits and the data passes a guide by a third of a step or less, that end stops short on a finer
  round value, labelled: a $6.23 peak reads $0 · $2 · $4 · $6 · $7, not $0 … $8. `restep: 'never'`
  keeps the step and its ends.
- `tickDensity` reads as how many guides an axis draws, not a px gap: `sparse` about 3 intervals,
  `normal` about 6, `dense` about 12, on a chart of any ordinary size, the gap held between px bounds
  (72–240, 40–140, 28–80) so a small chart is not crowded nor a large one stranded. A number is still a
  fixed gap in px. Where the nearest round step would stand guides closer than four fifths of the gap,
  the nearest sparser step is taken, unless it leaves a tenth more of the plot empty. Date axes count
  their periods the same way (two decades: 2000 · 2010 · 2020 sparse, every five years normal) instead of the
  densest step whose labels fit.
- A declared unit is written once, in the axis title by default (`Age (years)`, `Load (%)`,
  `Population (millions)`), whether the title is the field's or the author's. Where no axis title is
  drawn (hidden, or blanked), the ticks carry it instead: every tick for a sign or a scale suffix, the
  last for a word, unless the house's `annotation.unit` says which. A title that already says the unit
  in any spelling (`Days`, `Percent`, `in millions`) is trusted and gets nothing appended, and a unit
  the number format prints (`$` from a currency format) is not repeated. `unit: 'm'` on a count or
  amount means millions, not metres: themed, the numbers print at their real size (`1.4B`, `340M`,
  ruler `500M · 1B`) and no title repeats it; where the axis title already says the scale
  (`Population (m)`), the numbers stay as stored. New `unitPlacement: 'title' | 'ticks' | 'none'`, on
  a field's semantic annotation or the theme's `annotation`, moves it. Zero on a ruler carries no unit
  (`0`, not `$0` or `0M`). A sign the axis title shows as such (`GDP per capita ($)`, `Weight (%)`)
  is not printed again on the ticks (`20,000`, `40`); a worded title (`in dollars`) keeps `$` on the
  ticks, and value labels keep their sign.
- A legend beside a short plot may run down past the plot's foot, beside the x axis, before it is
  held too tall: four entries beside a two-bar chart stand in one column in the stack's order rather
  than folding into a 2×2 grid. Only where the legend stands from the plot's top; a colour ramp still
  stays within the plot.
- A legend beside the plot stands at least 0.75 em of its own type from it, however small the canvas
  (it had been squeezed with the canvas to 8 px while its 16 px labels were not). Where it runs down
  beside the x axis, it also clears the axis's last label, which runs past the plot's end and which
  Vega does not count when it places a legend on the right (`100,000` under a size key's `1,000`).
- A plain scatter (and a regression's dots) is read against both axes alike: where a house rules its
  measure axes with a line but draws none under categories, the x axis now takes the measure line too,
  rather than leaving the dots with one half of a frame. Lines and areas over numbers still read along x.
- Compact rulers print each tick in its own unit, as value labels do (`0 · $500M · $1B`, not
  `0 · $0.5B · $1.0B`); ticks too close for three figures share one unit. A house that states
  `compact.per: 'scale'` keeps one unit per ruler, taken from its step (`500M · 1,000M`), never a
  fraction of one.
- Compact numbers: value labels compact each value on its own (`labelPer: 'value'`, the default), so
  $1.6M beside $1.3B prints `$1.6M`, not `$0B`; a label set compacted to one unit (`per: 'scale'`) falls
  back to per value wherever it would print a non-zero value as 0, or two values alike. Labels take one
  decimal below 10 and none above where that still tells them apart ($826M, $4.2M).
  `numberFormat.thousands: 'suffix'` now compacts the axis ticks as well as the labels, so one chart
  writes its ruler and its values alike, and a compacted ruler is planned for the labels it prints: a
  narrow one no longer keeps only its two ends because `$500,000,000` would not fit where `$0.5B` does.

- Slope charts (Vega-Lite) are drawn as parallel axes: a guide down each period and no frame round the plot.
  Where the values are not printed, the value ruler stands on the first period's axis and again, untitled,
  on the last (one scale, read where each line starts and ends), with no gridlines across the plot; period
  names head their axes flat, ISO dates printed as dates (`Jan 2020`); a slope may run over several periods
  (2000 → 2010 → 2020), its values printed at the first and last. Where they are printed
  (`showText`, on in editorial houses) there is no value ruler, gridlines or unit stub. The end labels stand
  in a column beside each axis, in the order the lines meet it and never over one another; where a column
  is too crowded to name every line, the biggest changes are named and the rest stay unnamed context.
  `showPoints: false` now takes the dots off, a house's end dots included. Past the palette, the colours go to
  the lines that changed most (with no house, nine inks and a grey): those lines are drawn in front of the grey
  context and always named, at the last axis in place of a key where the values are not printed.
- A theme prints value labels by habit only where it drops the value axis for them (labels or axis, not
  both, as published style guides rule), and on charts with no value axis: a pie of five slices or fewer,
  cells coloured by the measure. Economist, Swiss, Nature, Power BI and the other houses that keep their
  axis print values only when `showValueLabels` asks; Datawrapper keeps its axis for bars along time,
  grouped bars and stacks of more than three series. `validate_chart` and `show` now say when the theme
  printed values, and when it dropped the axis for them; the interaction skill asks the agent to check
  before annotating.
- Where a house prints values instead of its value axis, a stacked bar either labels every segment and
  prints each stack's total past its end (Vega-Lite and Plotly), or keeps the axis when a segment is too
  thin for its number (a chart that asked for the values keeps them, with the axis). On a navigated time
  chart the axis now comes back in the windows where the values do not print, instead of leaving neither.
- A Gridline rounding lab compares line, bar, scatter and horizontal-bar charts across four themes
  and an unthemed control, with sliders for the value range and canvas size.
- Excel charts are laid out by Flint's shared layout: a chart's size follows its bands and series as the
  other backends' do (a 60-column chart is wider than a 5-column one, three columns no longer stretch
  into slabs), with room for Excel's own labels, title and legend, and smaller type on a small canvas.
  Bar gaps keep one proportion across single, dense and grouped bars.
- Excel date axes follow the data: yearly, monthly and daily rows set the axis unit, ticks fall on
  calendar boundaries and read `2021`, `Jan 2021` or `Jan 8` instead of `yyyy-mm-dd`. Times of day draw
  on a time axis (they failed to render before), and a scatter plot takes a date `x`.
- Excel value axes stop on round numbers, keep zero where Flint does, print the field's currency,
  percent or units with grouping (no `8.7E+09`), and honour `logScale_x`/`logScale_y` on scatter plots.
  Months and weekdays are ordered as on the other backends, horizontal bars keep their values at the
  bottom, and names stay clear of negative bars.
- `renderExcelChart` takes `worksheetName` to draw on a named sheet, and places the chart beside its data.
- Vega-Lite time axes in small multiples no longer run their labels into the next panel's: where the
  opening date (`Nov 21, 2026`) would cross the gap, the axis sets its days on one row and the month and
  year on a second (`21 22 23` over `November 2026`), the plot giving the row its height. Themes choose
  with `labels.timeContext`: `auto` (the default), `inline` or `stacked`.
- Under `axisTitles: "omit"` (Datawrapper, NYT, The Economist), axis titles leave the axes by a fixed
  rule instead of always being appended to the subtitle. With a headline, only the measured axis is
  named in the deck, in plain words; an authored subtitle stands as written, and an axis replaced by
  printed values adds only its unit, where nothing else states it. Without a headline, the y title lies
  flat above its ruler, for every chart and wherever the keys stand, never as a lone header line. The
  other axis keeps its title where it is drawn, so a deck never names axes by letter ("X: …; Y: …"),
  and a column-name or overlong title stays on its axis. `Share of three reported sources, 2000 and
  2020; Share of reported generation (%)` is now the author's subtitle alone.
- The canvas fit prices an overflow in tiers. One the containment takes in (within the estimate's 5%
  margin and no more than a tenth of the plot's side) costs a little and blames no part; past it the
  overflow costs steeply up to legibility, and the parts that overflow are weighed, each on the side it
  overflows; past legibility the shrink weighs three times. A drawing a few px too tall no longer drives
  its keys off the side, nor keeps a 67% shrink over a layout that fits. Backends, which have no
  containment, keep their own judgment.
- A chart's value labels share one precision: `16.0%` beside `18.3%`, `1.00M` beside `0.42M`, whole
  where every label would end in zeros. A fraction printed as a percent no longer takes the axis's
  digits (`61.69%` beside `65.7%`), but the ones its percent points need.

### Performance

- Fewer layouts. The containment stops at a round that stands within the canvas and fills it to within
  6 px on the sides it searches, rather than halving the room to 2 px. Gallery at a 400 × 320 canvas:
  2,839 → 1,978 layouts (−30%), plots changed by at most 3 px; v1.1's path alone −47%. With the
  first-layout search, single views compile faster than in 1.1 (gallery at base size, mean 9.2 → 7.7 ms;
  in a canvas 1.5× the base, 4.0 → 3.5 ms); small multiples, laid out a second time, take about twice as
  long (10 → 24 ms).

### Fixed

- The canvas fit no longer rejects keys beside the plot for the width they take when the drawing is held in
  by its height: in a strip, that width is width a square or banked plot could not use. A 720 × 180 strip
  with `equalAxes` and seven long key names kept its keys above the plot in two rows, squeezed the plot
  and was shrunk to 67%; its keys now stand beside the plot and it is drawn at full size.
- A key pinned beside the plot (`legend: { orient: 'right' }`) in a house whose keys stand on top
  (Datawrapper, NYT, The Economist) is drawn beside it. It was planned there but emitted without its
  edge, so Vega-Lite drew it at the house's edge: a column of names above the plot that the layout
  never measured, running the drawing 20–70 px past its canvas.
- The canvas fit's estimate of small multiples, which ran 20–35 px short each way (only 9% of gallery
  grids within 5 px), now comes within about 4 px down and 7 px across. It reads the row and column gaps
  the plan gives Vega-Lite (rows were taken at the column gap), a header over every row of a wrapped
  grid, a row facet's turned labels and title beside it (the title holding the y axis's), each column's
  dots and line strokes past its panel, and each panel's height as a house's rules take it.
- The canvas fit's estimate of what stands around the plot matches the drawing more closely (width
  within ~3 px on average across 324 swept charts, from 8–31 px): an x title a house lays flat is counted,
  a flat y title is not counted twice under keys above the plot, the top tick label's half line and a
  headline wider than the chart are counted. A row of keys above the plot no longer starts past a
  y-label gutter on the left when the house seats its ruler on the right.
- A chart laid out to fit its canvas gives up the room from its base too: a base narrower than its
  canvas, whose key beside the plot ran the drawing a little past it, kept its size until the room
  passed the base, so the fit gave up and moved the key above a squashed plot instead.
- A flat y title over small multiples no longer collides. Over a single row of panels the keys above
  stand clear of it (it is lifted over the panel headers; they made room only on a single view).
  Where Vega-Lite would repeat it at the head of every row (a wrapped facet of more than one row, or
  a row facet) it is said once, in the header slot, instead of over each row into the row above.
- Lines that name their series at their ends keep their y title (NYT, Economist and other houses that
  lay it flat above the axis): the end-label layer's `title: null` dropped the whole merged axis title
  in Vega-Lite, while the plan reserved its line.
- A Regression's dense dots fade as a scatter's do; only a line that joins the dots stops the crowding
  fade, not a fitted trend.
- A rose coloured by its own category (`color` on the `x` field) draws its wedges whole. They were
  stacked on the square-root radius, and Vega-Lite drew nothing.
- A gridded scatter axis whose dots reach a round value ends on that gridline, a dot's radius past it
  (data to 100 ends on 100), instead of rounding a whole step further (0–120).
- A row of keys from the headline's edge may run as wide as the headline, so a squeezed plot no longer
  pushes a short inline key title onto a line of its own (which shrank the plot again).
- A ridgeline (or density) no longer draws a dark rule at 0 on its value axis: an area stands only on
  the axis it fills toward, and a ridge fills up from its own floor.
- A flat y-axis title no longer leaves its line's height blank above the headline: its room was taken
  from the plot and added to the top padding too.
- A key above the plot stands clear of stack totals the scale cannot give room (shares held to 100).
- A key row placed from the drawing's edge stands where Vega would stand a top key, at the depth Vega
  draws (swatch stroke, label baseline, wrapped rows): it no longer ran into the plot or past the canvas.
- A hollow dot's ring keeps a line's contrast floor: a faint series ink is darkened in its hue, as on a line.
- A time axis never loses its date: where the opening label cannot fit among the others, it comes first,
  or the date stands on a second row.
- Names set above their bars again remove the rule up the zero line where the house runs its gridlines
  into the label gutter.
- Category, series and table orders no longer depend on the language of the machine that runs Flint:
  names were compared in its default locale, so a Swedish one put `Århus` after `Zürich`. They are
  compared in English, as everything Flint prints is `en-US`.
- A missing heatmap value is no longer drawn as 0. In ECharts (Heatmap, Calendar Heatmap) and
  Plotly (Heatmap), a colour value that is null, empty or not a number adds nothing to its cell, and a
  cell with no value left is not drawn, as a cell with no row already was; a measured 0 keeps its
  cell, and the colour scale is no longer stretched down to 0. Contributed by @PhilflowIO (#189, #190).
- An aggregate skips missing values, as Vega's does, instead of counting them as 0: `[4, null]`
  averages to 4, not 2, and a group with no value left has none (no mark) rather than a 0. On every
  backend; it also keeps a heatmap cell whose several rows are all missing from being drawn as 0.
  Reported and analysed by @PhilflowIO (#187).
- A small panel takes a finer measure step where the theme's few guides leave much of it empty: a
  finer step's guides may stand a quarter of the axis apart, not only half the theme's spacing, so an
  11-panel CPI grid under a sparse house reads −100 · 0 · 100 · 200, not −200 · 0 · 200 for a dip of 5.
- A house's dark baseline (Datawrapper's, or any stated with its own ink or weight) no longer runs along the
  floor of a value axis that does not start at zero, where it read as a zero line; only
  `structure.axis.floating: 'keep'` draws it there.
- A very short value axis (an 18 px spark) ends on the first round step past its data (0–20K for
  19.4K), not on one that dwarfs it (0–100K). A year axis steps evenly, without an off-step first year
  before its first tick (1960 · 1980 …, not 1950 · 1960 · 1980). A date axis whose density no step
  meets takes the step nearest it, never the finest that fits, so a sparse house is never denser than
  a normal one; a navigated bar chart whose window holds eight dates or fewer names every one, as the
  chart compiled for the window does.
- A wide, short single chart (a slide's strip, 806 × 176) keeps its theme's tick size. Type shrank by
  the plot's shorter side, as small-multiple panels do, so the strip read as a small chart and its
  ticks fell to 8 px; a single view now shrinks only where its area is small. Dates or numbers along x
  drawn in bands (61 yearly columns) are sized as the ruler they are drawn as, thinned, not to one
  band's width, so they no longer pull the value axis's ticks down with them.
- A theme's rule below the title (`furniture: headerRule`, or a `belowTitle` rule) runs across the
  drawn chart, from the left of its category labels to the right of its key, as the title and a
  footer rule do. It used to start at the plot's origin and run the plan's estimate of the block,
  so it overshot past the plot or fell short of the key, and could widen the canvas. It is drawn on
  the canvas, level with the room the chart keeps for it between the title block and the plot.
- A theme's rules divide the chart from what is above or below it, so they are drawn only where there
  is something to divide: a rule below the title only under a headline, deck or figure label, and a
  `footerRule` (the BBC's) only over a source line. A chart without one keeps the room for its plot.
  Boards follow the same rule for their heading and source.
- Linear measure axes end on a labelled guide: the theme's spacing sets the step, and each free end
  is the first guide at or past the data (data may reach a guide, never pass it). Where those few
  guides (five intervals or fewer) would leave more than a fifth of the plot empty, a finer 1, 2 or 5
  step draws more guides, the one leaving least empty, where it gives back at least a third of it and
  its guides stand no closer than half the theme's spacing. An end clears a dot's radius, and a value
  label moved outside a bar too short to hold it, so a short negative bar's label no longer runs over the category names. Room
  never crosses zero. Guide spacing still comes from the theme's `tickDensity`; charts without a theme
  now get the same ruler at the default spacing, and navigated live windows draw the ruler their plan
  sets.
- A bar of zero prints its value label past its end, as a short bar does, instead of inside a bar
  with no length.
- Vega-Lite date-axis labels remain visible when tick dates reach the renderer as strings, and
  wrapped small multiples no longer label the unused slots in their final row. Multi-year facet
  axes prioritize the actual start and end dates, with their year labels kept inside each panel.
- A stacked bar, area or streamgraph whose colour is an ordinal series (`type: 'ordinal'`, drawn as a graded ramp)
  stacks in the series' own order, as its legend reads, instead of alphabetically (`1, 11+, 2–3, …`).
  Its value labels, which already followed that order, sit on their own segments again.
- Names set above their horizontal bars (Datawrapper's `labels.rowNames`) add their line to each band
  instead of doubling it. A few bars stretched over a tall canvas no longer float under a bar's height
  of air above each name, and keep the thickness they have with the names beside.
- A key goes where its box has room. Beside a plot already as wide as its box, a key that would push
  the drawing past the canvas (and get it shrunk) now stands in rows above or below, which may run past
  two lines and take the height the box leaves; a plot with room at its side keeps its key there.
- Each row of a key above or below the plot is as tall as its own longest name: one name wrapping onto
  a second line no longer makes every row two lines tall.
- The canvas fit's shape check counts only what is around the chart pushing the drawing further from
  its box's shape than the chart area stands: a title or keys that bring a wide plot's drawing nearer a
  4:3 box no longer count as stretching it, so a wide plot keeps its keys above it. The plot's own shape
  stays the plan's and the refit's (which grows a side only within its base's range of shapes).
- The canvas fit estimates a drawing nearer what is drawn, so its first layout holds: it counts the line
  a house moves an axis title to above the plot (Datawrapper, NYT, The Economist, Apple, BBC: the
  height was one line and its gap short), pads a chart with no house as the renderer does, and
  measures the labels of counts, densities, fitted lines and named weekdays. Across the gallery at a
  tight canvas the height estimate's mean miss falls from 21 px to 5 px, and charts the fit wrongly
  judged to fit their box from 181 to 109.

### Security

- Dependency updates for Dependabot alerts: `react-router` / `react-router-dom` 7.18.7 (cross-scheme CSRF,
  XSS in meta refresh), `minimatch` 11.0.9 (quadratic compile time), `glob` 14.0.6 via `rimraf` 6.1.4
  (unbounded brace expansion in `ignore`), and `ws` 8.23.0 (pong DoS). All are build, test or site
  dependencies; the published packages' runtime dependencies are unchanged.

## [1.1.1] - 2026-11-16

Released together for `flint-chart`, `flint-chart-mcp`, and the Copilot Canvas plugin.

### Changed

- `flint-chart` no longer ships source maps. The package downloads at 15.6 MB instead of 48.6 MB
  (64 MB unpacked instead of 220 MB), which brings it back under jsDelivr's 150 MB limit: jsDelivr
  could not serve 1.1.0. Nothing a chart draws changes; a stack trace into Flint now points into
  its bundles, which are not minified, instead of its TypeScript sources.
- On a canvas smaller than its theme's own size (a board cell, a thumbnail), a Vega-Lite chart's key
  and header come in with it. A colour ramp slims from 16 px to as little as 8, the gaps between the
  title, the keys and the plot shrink by the same share of the room, and a key's text is never set
  larger than the axis labels beside it, so a small chart no longer pairs 8 px row names with an 11 px
  key. At the theme's size or larger, and where no size is given, nothing changes.
- A stepped colour key (bins of one quantity, as Datawrapper draws them) above the plot is measured as
  the one bar it is drawn as, so its title stays beside it instead of moving above it, and the key may
  run over the row names' gutter, as the title does.

### Fixed

- A live chart (`mountChart`, or a `flint-chart/react` component) loads its backend's renderer
  without a bundler: from a CDN such as jsDelivr, from the package's files served as they are, in
  Deno, or in Node. The lazy imports named the renderer without its extension, which only a bundler
  (or unpkg's redirect) resolved, so the chart never drew there. ES modules now load `.js` files and
  CommonJS loads `.cjs` files.
- `validate_chart` returns its result as JSON again on every backend
  ([#179](https://github.com/microsoft/flint-chart/issues/179)). 1.1.0 returned only a prose report
  for `vegalite`, while the other backends returned JSON, which broke hosts that parse the result. The
  JSON now comes first, and also in `structuredContent`; for `vegalite` the report follows as a second
  text block.
- A calendar heatmap's title is broken where the chart is drawn as the plan laid it out. Its weekday
  names, which the chart derives, were measured as empty when the drawn title was fitted, so a deck
  could wrap there and not in the plan.

### Security

- `flint-chart` requires `echarts` 6.1 or later and `vega` 6.2 or later, which fix cross-site
  scripting flaws (it accepted ECharts 5 and Vega 5 before). An app with ECharts 5 or Vega 5 of its
  own keeps it; Flint installs its own copy beside it.
- `flint-chart-mcp` moves to zod 4 (from 3), which fixes a memory exhaustion on oversized input, and
  takes patched versions of the libraries its HTTP server runs on (hono, @hono/node-server,
  body-parser, qs, fast-uri). Its tools' input schemas keep their shape, and `show` still defines
  each chart field once; a rejected argument now reads, e.g., "chart_spec.chartType: Invalid input:
  expected string, received undefined" instead of "Required".

## [1.1.0] - 2026-11-15

Released together for `flint-chart`, `flint-chart-mcp`, and the Copilot Canvas plugin.

### Added

- Maps draw the boundaries `chartProperties.boundaries` names. `"world-bank"`, the default world
  map, is World Bank Official Boundaries (CC BY 4.0): areas of non-determined legal status are
  regions of their own, the borders they share are dotted, and the map credits the World Bank at
  its foot, with its disclaimer on hover. `"natural-earth"` draws Natural Earth's de facto borders.
  A chart can instead give a file of its own, by URL or inline:
  `{ url | values, feature, ids, key, disputed, attribution }`. `ids` says what the file's feature
  ids are (`iso-numeric`, `iso3`, `iso2`, `fips` or `as-is`), and the rows are read into that form,
  so country names and codes still join a file keyed by ISO alpha-3. A file of country codes is
  framed and drawn as the world map is; one keyed by FIPS or by its own keys is fitted to its
  shapes. A name Flint does not ship, or a malformed file, draws the default with a warning.
- The named boundaries are published at `https://microsoft.github.io/flint-chart/geo/v1/`, a
  version whose files never change once deployed, so a compiled spec draws them wherever it is
  rendered. Flint's renderers load the copies bundled in the package on a map's first draw and
  fetch nothing; `withBundledBoundaries` gives a Vega view of a host's own the same loader, and
  `inlineBoundaries` (new `flint-chart/geo` entry) writes them into a compiled spec for a renderer
  with no network. Sources and licences are in `src/geo/NOTICE.md`.
- A map frames its data (`chartProperties.fit`: `auto`, `data`, `continent`, `whole`): the
  country, region or continent the rows cover, drawn in a projection centred on it, Antarctica
  only where the data names it. The plot fills the canvas once the title and keys have their room.
  A globe (`projection: "orthographic"`) floats with its sea and rim and hides its far side; a
  world map sharpens from the coarse to the medium boundaries as it is zoomed; a flat map can be
  dragged half its plot past its edges.
- Choropleth classes (`classes`: `auto`, `quantile`, `equal`, `jenks`, `continuous`; `classCount`
  3–9), map styles (`mapStyle`: `auto` from the theme, `light`, `muted`, `atlas`, `dark`,
  `minimal`), `graticule` and `borderWidth`.
- A `Map` with an `order` encoding joins its points into routes: one per `detail` value, else per
  value of a categorical `color`, which the route takes. A route of stops bows each leg to the left
  of travel (so a leg out and the leg back part ways) and puts an arrowhead at its end, short of the
  stop's dot; a track of more than 24 legs follows great circles with one head at its end.
  `chartProperties.arrows` (default `true`) turns the heads off and `curve` (`auto`, `arc`,
  `great-circle`, `straight`) chooses the legs. The lines are geoshapes the projection draws, cut at
  the antimeridian and hidden past a globe's horizon, over a casing in the ground's light; each
  head reads its heading from the live projection inside the spec, so it turns with a pan, zoom or
  globe drag in any Vega renderer. Plotly draws the same routes, its heads at mid-leg.
- A `Map`'s `strokeWidth` channel sets each leg's width, from the row it leaves (zero-based, 1 to 8 px,
  with a line-width key), as Data Formulator draws flows; `size` stays the dots' area on a route map as
  on any point map, so one map can widen its legs by one measure and size its stops by another. Each arrowhead is sized to its line and joined to it — the line
  ends square inside the head — and set on its line: its tip at the stop and the middle of its base
  on the line a head's length back, however sharply the line turns there. A leg too short on screen
  for its head shrinks it to fit, and below 60% of its size keeps its line alone. Both are worked out
  through the live projection (the head's on its own data, its tail of points projected once), so
  they follow a pan or zoom. A route is
  drawn as its arrows alone: its stops are not drawn, but still carry the tooltips, the hover and
  notes on a stop, and the colour key. A route without a series colour takes the theme's mark colour
  (a neutral ink beside points coloured by another field). Lines are square-ended and mitred, and a
  hairline halo — white on a light map, the ground on a dark one, as Data Formulator draws it — runs
  round the line and its head alike. Route
  expressions use only functions a CSP-safe Vega (`vega-interpreter`) provides.
- A route's legs are targets, as a line chart's segments are: each is keyed to the row it leaves
  from, so hover, emphasis and hiding reach it with its stop, and `annotate-text` with
  `visual: { kind: 'path' }` notes the leg, the caption seated on its curve and joined to it by its
  leader. The leg is not drawn again over itself, which would cover the stops and heads it meets.
  Notes on stops and `annotate-enclosure` round groups of stops work as on any chart.
- On a map, `set-overlay` and `annotate-region` are placed by longitude and latitude through the
  map's projection, following a pan, a zoom or a turning globe: an overlay's `longitude` and
  `latitude` (with `longitude2` and `latitude2` for a rule or a rect) place points, text, lines along
  great circles and boxes; a region's `longitude: [west, east]` and `latitude: [south, north]` shade
  the box between them, its edges along the meridians and parallels.
- `keyType` declares what a choropleth's key holds (`iso3`, `iso2`, `iso-numeric`, `country-name`,
  `us-state`, `fips`), so "CA" reads as Canada or as California. The join keeps every region (no
  value: the no-data fill), combines rows that name one region by the encoding's aggregate, and
  warns of keys that match no region, groups of countries ("World", "OECD"), countries the map
  leaves out, and a total coloured by area.
- A template can owe a credit for what it draws (`ChartTemplateDef.credit`): a line of its own at
  the chart's foot, with a link and a note on hover, drawn whether or not the chart gives a source.
  A template can grow its plot to the canvas (`fillsCanvas`), its furniture measured first.

- Two update ops that annotate a stretch of the chart or a group of its marks, after Blabber's
  `region` and `enclose`, in Vega-Lite. `annotate-region` shades a period, a band of values, a
  box or a run of adjacent categories, with an optional caption centred on it, clear of the
  series it crosses, or outside on a leader when nothing inside is clear. Its options are
  `color`, `opacity`, `layer: 'under' | 'over'` and `placement`. Regions on one chart take
  distinct muted washes. A wash under the marks is cut away where they stand; over an area or
  a heatmap it is drawn over them. `annotate-enclosure` outlines each target group: bars and
  cells by a rectangle, other marks by a padded hull, pie slices by their own wedge.
  `shape: 'ellipse' | 'circle'` is also offered. A cluster that shares a colour is outlined in
  it, any other group in Blabber's neutral grey, over a thin halo of the page so the line reads
  on dark marks, and one caption is shared, with leaders to two or three outlines (`connect: 'auto'
  | 'all' | 'none'`). Both are named, so several stand together, and `value: null` clears
  one. `validateChart` checks a region's bounds against the chart's axes. A captioned stretch of x
  whose marks reach too near the plot's top for its caption (`AssembleOptions.regions`, set from
  the first updates) gets room as a note does. The axis runs on past the stretch's tallest mark,
  enough for the caption just inside the plot's top with 8 px of air. A stretch that has room
  above its marks, or a line that has room below, takes none. A histogram's bins and counts are
  worked out as Vega bins them, so its notes and regions get that room too. A histogram's bars,
  standing on one baseline, are not taken for a heatmap's cells, so a region's wash stays under them.
  The caption on a mark is now `annotate-text`;
  `set-annotation` stays as its older name.
- ECharts, Chart.js and Plotly lay out their frame with the layout's own rules, in each library's
  look: a headline and deck broken to full lines with no widow (set a size down where that fits one
  line), band labels wrapped, turned, thinned or cut by the shared band-label plan, axis gutters and
  names measured (a title longer than its axis on two lines), keys with long names on lines beside
  the plot or moved to the foot, many lines thinned, and a canvas fit that holds key names short,
  moves keys to the foot or lays the plot out smaller where the host would otherwise shrink the
  drawing past legibility. ECharts and Chart.js now draw `chart_spec.title` and `subtitle`. The
  verdict rides on the spec as `_canvasFit`. The dev site's *Backend layout* pages draw the
  Vega-Lite layout labs' cases in each backend.
- Themed Plotly charts draw the house's header (`planHeader`: tabs, rules) and source line
  (`planSource`), start the headline, key and source at the chart's left edge, stand the value
  axis on the right where the house does, title the key where the house titles keys, and give
  back foot room kept for names the house laid flat or an axis title it moved into the deck.
- Each backend states how its library draws the layout's furniture in a profile (`BackendProfile`:
  key entry geometry, row wrapping, axis label and title spacing), read off the library's defaults
  and source, and the shared estimators (`keyBlock`) measure with it. Plotly's keys, margins and
  facet grids are now measured as Plotly draws them: no fixed 64 px gutter, keys estimated as
  Plotly wraps them (a grid at the widest entry), axis titles taken away removed rather than left
  empty, a tall key of long names stood beside the plot where that fits the box, and facets with
  one shared title per axis, x labels only under each column's last panel and flat thinned times.
- Plotly bars over a run of dates (a temporal field on the band axis) stand on Plotly's date
  axis with its calendar ticks, flat and thinned, rather than one turned label a month. The
  backends' canvas fit scores a treatment by how far its host would shrink the drawing as well as
  by its flags, and may set the key's text a size smaller (`canvasTreatment.keyScale`, 10 px floor).
  Key names held short by the canvas fit are held to the same width in every backend, past each
  library's own symbol room (Plotly's key had left its names 70 px, so the treatment did nothing).
- A narrow chart's title (two bars under a long headline) is broken to the width its box allows,
  not the chart's own, and the drawing widens to hold it: the backends no longer stack a headline
  into many lines over a thin plot. Plotly measures a house's headline in the case it draws it
  (an upper-cased headline had run past the figure's edge).
- A Plotly key that a house sets in a row above or below the plot sets its names for the row (whole,
  or broken where that lets more share a row) rather than keeping names broken for a column beside
  the plot.
- Plotly scatter and line axes start and end on labelled ticks, as Vega-Lite's nice domains do (a
  range rounded out to its tick step, a step further where an edge bubble would be clipped), and a
  log axis over a few decades is labelled at 1·2·5 of each decade where those labels fit.
- A Plotly pie whose slice names run long beside its radius names its slices in a key beside it
  (long names on lines) and prints the shares inside, rather than standing the names outside and
  shrinking the pie to a small disc among them; a house's key on top stands beside a pie.
  A themed pie whose callouts would stand outside it is keyed too (in the house's row where it
  fits), so Plotly's automargin no longer moves the plot, and the header hung from it, after the
  frame placed them.
  Plotly pies and donuts take a `sliceNames` chart property (`auto`, `onSlices`, `key`), which a
  house may also set in `chartDefaults`, to keep the names on the slices or always set them in a key.
- A Plotly key in rows above or below the plot flows, each entry its own width, rather than standing
  as Plotly's grid at its widest entry, where one long name left one entry a row.
- Plotly facet panels are ticked from their own height (y) and width (x), the range rounded to the
  step; a house's tick count is no longer shared out over the grid, which had left a panel's y axis
  two labels (0, 20).
- Plotly facet panels tick their years by the width each panel is drawn at, with Vega-Lite's
  temporal rule: the finest calendar step (1, 2, 5, 10 … years) whose labels stand apart by half
  of each one's width and 0.6 em. Plotly's own `nticks` had left a wide panel two labels.
- Plotly keys in rows are measured as Plotly wraps its grouped rows (an entry steps on by its gap,
  its text box a little wider than its advance), so a key on top no longer runs its last row into
  the plot; a key at the foot stands under the x labels in room of its own rather than letting
  automargin take its height from the plot; a few px separate a title from a key hung under it; and
  a time axis's labels are measured as Plotly prints them (a second line for the year under days).
- Plotly draws a key to a size channel, which Plotly has none of: a few round values
  (`roundSample`, as many as the edge holds) as circles at the size the chart draws them, with the
  field's name, in a row under a key in rows or beside the plot under the colour key.
- Cartoon's dots are solid (`marks.point.opacity: 1`): stickers stack, the dark edge of one keeping
  the one beneath readable, in Vega-Lite as in Plotly, whose dots now take a house's outline.
- The backends' canvas fit may set the library's type a size down (`canvasTreatment.labelScale`,
  `titleScale`: Plotly 12 → 10 px ticks, 14 → 12 px axis titles, 17 → 14.5 px headline, never below
  10 / 13 px), alongside key names and key text; type is taken smaller only where the host then
  shrinks the drawing less by enough that the text reads at least as large on screen. A Plotly key
  is set at its ticks' size (12 px), not the axis titles' (14 px).
- Plotly sizes a bubble chart's points on one scale over every series, from zero, as Vega-Lite does
  (a house's size range had been applied to each series apart, so each series' largest bubble drew
  at the largest size), and draws them largest first, so small bubbles stay in sight.
- Plotly leaves off the line along the index axis where the value scale's floor is not zero and the
  house grids its values (`floating: 'omit'`), as Vega-Lite does: zero carries the base (no second
  baseline under a scatter that crosses zero). A banded axis of dates names its bands as a calendar
  does (`Jan` over `2025`, `Mar`, …), flat, every few bands where one will not hold a name, as
  ECharts and Chart.js already did, rather than one turned `2025-01` a band.
- ECharts binned colour scales break at round values (`roundBinEdges`), labelled as ranges; a
  continuous size or colour ramp beside the plot stands from the plot's top with its title
  centred over the bar.
- A spec carries its own `updates` (`ChartAssemblyInput.updates`): the notes, overlays, emphasis and
  viewport the chart applies once it is drawn, the same layers a host passes to `mountChart` or
  `<FlintChart updates>`, so a copied spec keeps them. The spec's are applied first; a host update
  with the same id replaces the spec's; `validateChart` checks both. The interactive runtime applies
  them; a static output (`assembleVegaLite`, `renderSvg`, the other backends) draws the chart without
  them, with an `info` warning (`updates-not-compiled`).
- A `Map`'s `text` names its points beside them, as an atlas names its places: each label is placed
  at compile time, through the projection the map will draw, right of its dot, else left, above or
  below — clear of every dot, every label placed before it, the plot's edge and, where it can, a
  route's lines. The largest dots are named first where `size` sizes them; a point whose label has no
  room is left unnamed, with an `info` warning (`map-labels-dropped`). A label keeps its point and its
  offset in px, so it stays beside its point through a pan, a zoom or a globe's turn.
- A `Choropleth`'s `text` names its regions at their middles, through the live projection, each
  shown only while its region is wider and taller on screen than its label: a small region's name
  appears as a zoom brings it close. Each label is white or a dark ink, whichever reads better on its
  region's fill (its colour scale's own value, so classes and schemes are followed), haloed in that
  fill: unseen inside the region, readable where the label runs past a coast.
- A `Map`'s `shape` tells its points apart by symbol (filled, with a key), as a scatter's does.
- Plotly draws a map's `text` beside its points and a choropleth's at its regions, and a map's
  `shape` as its markers' symbols.
- `mapStyle` takes a style of the caller's own besides the named ones: `{ base?, sea?, land?,
  coast?, border?, noData?, graticule?, disputed? }`, a named style (`auto` when unset) with any of
  its colours restated. A stated `sea` fills a flat map's plot as well as a globe's water. A
  property's other accepted values (a `boundaries` file, this style) are now listed in the chart
  reference.
- An overlay's `style.fontStyle` (`'italic'`) sets its text in italic, as a map's sea names are.
- A route map's `stops` property draws its stops as dots: `'all'` (or `true`) at every stop, `'ends'`
  only where each run of legs in one colour starts and ends (a chapter of a voyage), the stops between
  marked by their arrows alone. Dots are one size (from the routes' typical width, 2.5–4 px), sized by `size`
  (zero-based by area, 2.5–7 px, with its own key; `size` draws them at every stop unless `stops`
  says otherwise), or all at `stopRadius`. Plotly draws them alike. A leg leaves from
  the edge of its dot's halo and its head's tip stops at the next one's.
- `list_chart_types` with `chartType` returns that one type in full: what it is for and how its
  channels read, the guidance that applies whenever it is used, its `chartProperties` (values,
  default and effect) and its interaction presets. A near name (`"scatter"`, `"choropleth map"`)
  resolves when it points at one type.
- The MCP server serves a fifth skill, `app` (`flint-app-author`, also the resource
  `flint://app-skill`): writing code that uses `flint-chart` in an app, a React component, a
  notebook or a script, mounting a chart with interactions, reading selections and applying updates.
- A board's `colors` binds colours to values, per field (`{ "Category": { "Jewelry": "#c0392b" } }`):
  every chart on the board that colours by the field takes them, under any colours the chart binds
  itself, so a value keeps one colour across the board and across turns.
- `resolveDisplayAggregate` and `resolvePivotAggregate`: how a chart combines a measure's rows for a
  label or share, and how an exporter that pivots raw rows reduces several rows on one cell.

### Changed

- **Visible change:** world maps draw World Bank Official Boundaries, credited at their foot,
  where they drew Natural Earth's; choropleths are classed in five quantile classes where they
  shaded a continuous ramp; a map frames its data rather than the whole world; and maps (`Map`,
  `Choropleth`) draw no house chrome (header, rules, logos, footer credit) unless `chrome` asks.
- **Visible change:** on a dark map style the borders are gaps in the ground's colour rather than
  bright lines, land and no-data regions are lifted off the dark water, and points wear a thin ring
  so they hold against both. A map's credit is set a size under the source line (0.8 of it, 9 px
  floor), and a point map's land is outlined at the map's own border width (0.4 px on the world,
  0.5 px on the US) rather than 1 px; borders keep their width at any zoom.
- **Visible change:** a point or route map left to the theme stands on a reference map's ground:
  water fills a world map's frame in a cool tint, land lies light on it, the coast outlines the land,
  and the borders between countries are thin lines drawn over that outline (a mesh of their own)
  rather than gaps, which vanish between regions of one fill. A US map, or land of the caller's own,
  stays on the page with its land toned. Every style outlines a point map's land at its coast.
  Choropleths take the same ground: water behind a world map, regions outlined at the coast, and the
  borders between them thin lines of their own (a mesh over the regions) rather than white gaps; a
  US map stays on the page. A map of runtime levels (`level: 'auto'`) keeps its outlines.
- A map keeps its frame's shape and grows until one side meets the canvas; its key stands on the
  side with the room left over (beside a wide map in a tall box, above or below a tall one) when
  that leaves the map larger.
- **MCP:** the chart view carries no boundary files and declares
  `https://microsoft.github.io` in its CSP (`connectDomains`); a map fetches its named boundaries
  from there.
- A note on a bar whose value is printed past its end continues the printed value instead of
  pointing past it: it stands after the label, joined to it, so "0.616 — Down from 0.706 before
  taxes" reads as one statement rather than a value label and a second annotation.
- **Visible change:** `set-style` emphasis (`state: 'emphasized'` or `'focused'`) recedes the other
  marks to 0.6 of their own opacity by default instead of to 0.25, so the rest of the chart stays
  readable. A new `emphasis: 'light' | 'strong' | 'exclusive'` sets how far they recede (0.6,
  0.35, 0.2 of their opacity, so a dot drawn at 0.7 recedes from 0.7), like a note's `highlight`;
  `mutedOpacity` still states the receded opacity outright, and the presets keep their 0.25.
  A region caption asked for a side its region is too narrow for stands as near that side as fits.
  The value labels of the marks set back recede no further than half, and a label drawn on its
  mark switches to the page's ink, so values stay readable under every house: before, faded bars
  kept a label ink chosen for the full-strength fill (black on dark blue, white on pale blue).

- **Visible change:** a note that points at one mark (a dot, a bar's value end, a cell, a line's
  point) is now drawn as a caption beside the mark instead of a card, in Vega-Lite. The caption
  uses the chart's own axis-label face one size up, haloed in the chart's background. A short
  leader to the mark's outline is drawn only when the caption stands off the mark or another mark
  sits as close. Placement (`core/annotation`) tries a ring of seats around the mark and keeps the
  cheapest. Leaving the canvas costs most, then covering marks, text or lines, then leader length.
  Notes are placed one at a time, each clear of the captions and leaders placed before it. There is
  no joint search. Notes on a stretch of a line or area, a slice, or a region keep their card.
  Restyle captions with `--flint-annotation-color`, `--flint-annotation-halo` and
  `--flint-annotation-line-color`.
- **Visible change:** the chart now helps its notes. A note's `highlight` sets how much the
  mark it names stands out. `'light'` is the default: the mark is lifted above its
  neighbours with a halo, a line's point is drawn as a dot in the line's colour, and a bar
  or cell gets a faint outline. `'strong'` adds a ring round a dot and a full outline round
  a bar. `'exclusive'` is strong and fades every other mark, as `set-style` `emphasized`
  does. `'none'` leaves the mark as drawn. The notes a chart mounts with (its first
  `updates`, or `AssembleOptions.notes`) also get room: a noted mark at the top of a measure
  axis (the tallest bar, a peak) makes the axis run on just far enough for the caption and the
  nearest seat over it (0.9 of a font size), ending at a fine round step (a twentieth of the
  span) rather than the next major tick, so a one-line caption takes about 30 px. This uses at
  most a third of the axis and keeps any domain end the spec states. Long captions now
  break into even lines, preferring a break after a colon or comma, instead of leaving one
  word alone on the last line. A caption too wide for the gap beside its mark may stand in two
  even lines. A note on a bar's value stands past the value face, centred on it (or slid aside
  as far as its own edge), with a straight leader to the face's centre, as Blabber's bar
  captions do; the ring round the bar's end is only an escape. A note now resolves to its mark
  rather than to the mark's value label.
- `validateChart` now gives an info `note_repeats_chart` when a note repeats a value the
  chart already prints on its mark, such as "Online leads: 61" over a bar labelled 61. A
  note should say what the chart does not. The interaction skill now says so too.
- A heatmap's cells along a time axis now tile. Each date stands for the period it repeats at,
  read from the values, whatever the field's type or form (dates, timestamps, epoch
  milliseconds): its month, quarter or year where the dates step by months, whatever day each
  falls on (month ends, the 5th, quarter ends); a day, a week or an hour where they keep an
  exact step; until the next date where they keep about one (13 or 14 days, the 1st and 15th).
  Before, a cell took the smallest gap in days, so month ends and dates 13 or 14 days apart drew
  one-day slivers; a whole run of months is no longer turned into named bands. A missing period
  stays an empty gap, and dates that keep no step are still named one band each. The axis title
  no longer reads `Date, __cell_x_end`. The same reading decides whether dates on a bar chart
  are a run of time: dates about 45 days apart, which read as sparse snapshots in days, now
  stand on a time scale; eight or fewer are still named one band each.
- A continuous colour key shortened to stand beside a short plot keeps round labels (−40,000 …
  40,000). Vega-Lite labelled a ramp given a length under 200 px at its two raw ends only
  (−53,901 and 43,635).
- A stepped colour scale — a house that bins its ramp (`consumption: 'quantize'`: pop, swiss,
  cartoon, de-stijl) or an author's `bins` — is cut at round values (`roundColorClasses`). The
  step is round (1, 2, 2.5 or 5 of a power of ten), chosen by Talbot, Lin & Hanrahan's extended
  labeling score; a diverging field's pivot is a break, and each side takes only the classes its
  data reaches, the short arm the pale end of the ramp. A heatmap of −6.7 … 33.5 °C reads 0, 10,
  20, 30, where equal cuts of a domain made symmetric at ±33.5 read "−20, −7, 7, 20" for breaks at
  ±20.1 and ±6.7 and left two cold classes empty. A house's count is a target (about 5); an
  author's `bins` is held where a round step closes that many classes, else the outer two open.
  Neither side of the pivot takes more than four classes where a coarser step holds it, and each
  class takes the colour at its far edge, so the classes beside a break show their sign. A pivot
  the type always has (`Correlation`, `Sentiment`, a stated `divergingMidpoint`) centres a neutral
  class instead; the new `divergingNeutral` annotation sets its half-width, or `false` for a break.
  Vega-Lite draws a threshold scale whose key prints each break in full; ECharts' author bins break
  at the pivot too. Grounding reports a diverging ramp whose arms differ by more than 3 L* at
  mirrored points (`diverging-ramp-unbalanced`): pop, de-stijl, swiss and cartoon do today.
- Every `annotate-text` note is a caption after Blabber's `text`: plain words in the chart's label
  face, haloed in the page, with a leader only where the caption is not plainly beside what it
  names. The card (a bordered, shadowed box) that notes on a stretch of a line or area, a pie
  slice, a whole shape, a map region or a bullet's two parts still drew is gone; a host that wants
  a callout box draws one with `set-overlay` or `set-freeform-overlay`. Each note is placed by the
  same lightweight search, from places that suit what it names: a stretch at its middle or a
  quarter along (an area's caption off the side away from its fill), a slice from inside its wedge
  out past the pie, a violin at the ellipse its box holds, a region at its middle with the other
  regions as ground. `highlight` now marks these too: a stretch is drawn again in its ink, a slice
  or a shape faintly outlined. A bullet's note names its actual bar, with one leader.
- `AnnotationSpec` is what an update writes: `text`, `anchor` and `highlight`. The `candidates` and
  `subject` a template's presenter adds are on the internal `PresentedAnnotationSpec`.
  `AnnotationCandidate`'s `anglePreference`, `textAlign`, `maxDistance`, `priority` and
  `connectorAnchors` are ignored and deprecated.
- Annotations take their colours from the house and read on its page and on its marks. A note is set
  a step heavier than the chart's labels (semibold over regular ones) in the primary text ink, so it
  is not taken for a label beside it; a house's `type.annotation` role sets it otherwise. Leaders
  are Blabber's neutral grey. A region's wash is the house's `ink.accent` where that stands apart
  from the page and every mark (in most houses it is the data's own ink), else the hue of the
  house's categorical palette furthest from them (never a grey), else a callout hue. Halos are the
  plot's own surface, and a caption standing on a wash has none. A cue drawn on a mark (an area's
  edge, a dot on its fill) is in the note's ink or the page's colour, whichever reads on the mark.
  A stretch of an area is cued in that ink, not its own fill; one too short to read is cued as a dot.
- A note's leader leaves its mark square to the side it names and is never drawn along the mark's
  own edge. From a bar's value end it runs out along the bar first (at least ~0.7 of a font size)
  and turns square toward a caption that is not straight ahead: down into one below the end, or
  along and in to one beside it. A leader that would graze a cell's or a bar's side runs out from
  it the same way.
- `Number` is a measure whose additivity is unknown: it is no longer summed or stacked by default.
  Where a chart combines its rows (a bar's label, a share of the total) it takes the encoding's own
  `aggregate`, else the mean; exporters that pivot rows (Excel, Image-Charts) do the same. A total
  should be typed `Count`, `Amount`, `Quantity` or `Profit`. An untyped numeric field still sums.
- The value axis of a distribution (Boxplot, Violin Plot, Density Plot, Ridgeline Plot, ECDF Plot)
  fits its data instead of reaching to zero: where values fall is the read, not a length.
- A bar split only by `detail` reads as one bar: its segments stay for selection and links, but it
  draws no seams between them, and its value label and layout use the bar's total.
- A "% of total" label is offered only for a measure whose rows add up.
- Tooltips are set in the house's label face, at its label size kept between 11 and 13 px.
- Hovering a line shows its vertex as a dot a little wider than the line, in its colour; a hovered
  point is redrawn a little larger, outline and all.
- `swiss` sets its labels in the structural ink and its areas as flat fills under their own edge;
  `pop` keeps solid areas parted by its black separator.
- `show` reports what keeps a chart or board from drawing ("Fix before it draws") apart from what it
  draws with ("Noted"); a board says a finding several charts share once, under all their ids.

### Performance

Contributed by Shayne Boyer (@spboyer, #160). Output is unchanged; each change ships with the
script that measured it.

- Trimming an overflowing category axis to an explicit order looks values up in a set instead of
  scanning the order for each one, in JS and Python: at 10,000 categories, 118.6 ms → 6.3 ms (JS)
  and 420.8 ms → 2.2 ms (Python). Duplicates, missing entries and descending order behave as before
  (#167).
- Sort repair skips enumerating rows and fields when no sort needs a raw-field lookup (100k rows ×
  10 fields: ~21 ms → ~0.001 ms) and otherwise collects the fields once, without a rows × fields
  intermediate (~21 ms → 6.5 ms, ~44 MB → ~16 MB allocated per call) (#168).
- Python: temporal columns are inferred one at a time instead of holding every first-row column
  vector, cutting peak memory by 90% on a 10k × 20 numeric table and 16% on a mixed temporal one;
  timing is unchanged (#169).
- Python: only preliminary encoding types are resolved before overrides are composed, with the
  final full resolution still authoritative: a 10k-row scatter assembles in ~121 ms instead of
  ~152 ms (20.6%); all 705 fixture outputs are identical (#170).
- `npm run benchmark:render` (`scripts/render-baselines.mjs`) records deterministic cold and warm
  compiler and MCP render baselines per backend: timing, memory and artifact checks in bounded
  workers. It is opt-in and sets no CI threshold (#171).

### Fixed

- A compact number that rounds up to the next power of a thousand is written in that power:
  `999,600` prints `1M`, not `1000k` (or `1,000k` where a set shares one unit), and `999,600,000`
  prints `1B`, as d3's `~s` and the KPI tile already do. A stated precision decides where it
  rolls over: at two decimals `999,960` stays `999.96k`.
  ([#172](https://github.com/microsoft/flint-chart/issues/172))
- A note's, a region's or an enclosure's caption no longer stands on the source line, a map's
  credit or a house's header and rules, which are drawn beside the chart rather than in it; and a
  caption round a map's marks no longer treats the land and water as marks it must keep off.
- The canvas fit reserved 8 px of padding round the drawing where Vega-Lite pads by 5, so a chart
  sized to its box ran a few px over it.
- Dates that arrive as ISO timestamps (`"2005-05-01T00:00:00.000"`, `"…Z"`, `"2005-05-01 00:00:00"`,
  as a database `DATE` column serialised to JSON often is) are read as dates under `Year`,
  `YearMonth`, `Date` and the other calendar types: a midnight timestamp becomes its date, so the
  axis shortens its labels (`Jun · Jul · Aug`) as it does for `"2005-05-01"` instead of printing the
  full timestamp. A `Date` object at local midnight reads the same way, so marks sit on their date
  whatever the machine's time zone (before, a Pacific machine drew them 7 h late). A timestamp with
  a time of day and no zone stays a wall-clock time, labelled at the hour it says in every time zone
  (a space before the time is read as `T`); one with a zone offset is kept as written.
- An enclosure round dots at the edge of the plot is drawn whole: where a dot it encloses sits
  within 12 px of a continuous axis's end, that axis is padded by 12 px (`AssembleOptions.enclosures`,
  set from the chart's first updates), instead of the outline being cut at the plot's edge.
- The room kept for value labels past the ends of horizontal bars now runs the axis on rather than
  cutting the axis short. The domain extends by the share of the plot the labels take (Flint's own
  ticks continue at their step), so the axis line, its ticks and the gridlines reach the plot's
  edge; before, they stopped at the last tick and left an empty stretch with no scale. Bars keep
  their lengths. Bars that grow both ways, or run on a reversed scale (a pyramid), keep the inset.
- Four kinds of chart update that `validateChart` reported as applying were dropped when drawn
  (found by the annotation experiment's pilot). A key with a number now matches a field drawn as
  categories, whose values Vega-Lite carries as text (`{ Year: 2016 }` on a banded year). A
  series with a single row on a line chart is drawn as a point, so its value shows and a note
  can point at it. A region caption asked for a placement its region is too small to hold is
  placed where it fits instead of dropped, and `placement: 'above'` or `'below'` stands just past
  a band's own edge, or moves inside a full-height stretch where the header holds the seat over
  the plot. An overlay with `strokeDash: 'dash'` or `'dot'` draws, and an overlay the renderer
  cannot read no longer stops the chart's other updates from drawing.
- An enclosure round a cluster of dots takes the cluster's fill colour, not the outline a house
  draws round every dot (every cluster came out black under `pop`).

- A stepped colour key standing beside the plot (an author's `bins` without a theme) runs no
  longer than the plot. Vega-Lite drops a binned key's own `gradientLength` and drew the ramp at
  its 200 px default, twice the height of a short heatmap; the planned length now goes on the
  legend config, which the ramp reads.
- A size key prints the values it lists. Vega-Lite labelled the round values it sampled with the
  scale's tick format, so a key for 0.5, 1 and 2.5 read "1, 1, 3" (a Map's "0, 1, 1, 3"); each key
  now carries a format precise enough for its values, keeping the field's own (a share, a currency)
  with its precision raised, and the key's width is measured from those labels. Plotly's size key
  no longer rounds values below 0.001 to "0", nor ECharts' size map its ends below 1.
- A tooltip on an interactively filtered stacked chart (a bar coloured by its own category) no
  longer lists Vega-Lite's `_<field>_sort_index`: the colour domain the filter pins made Vega-Lite
  order the stack by that index, which a tooltip on every encoding listed.
- Bars sorted by value (`sortBy: "x"`) stay in value order under every house. A house's value
  labels and row names draw on the bars' band, and Vega-Lite drops a sort the layers cannot share,
  so nyt, economist, powerbi, powerbi-light, pop and de-stijl drew the bars in name order (and
  datawrapper's names above the bars failed to compile in 1.0.1). Every layer on such a band now
  states the same order, computed as Vega-Lite sorts the bars.
- A Vega-Lite chart given a `canvasSize` is drawn within it. The canvas fit left a chart that read
  well drawn larger than its box — keys beside a plot that filled the width, a title over one that
  filled the height — for the host to scale; a host that drew the SVG at its own size cut them off.
  The chart is now laid out again for a smaller room, so the plot gives up the room and the keys,
  labels and title stand inside the canvas (`_canvasFit.treatment.contain`, reported as
  `canvas-contain`). The plot keeps at least half of each side, and no value is cut or label turned
  for the room; what cannot be brought within is left nearer, for the host to scale. Charts without
  a `canvasSize`, composite charts, the other backends and `canvasFit: 'off'` are unchanged. A
  chart that ran past its `canvasSize` now draws a smaller plot; `canvasFit: 'off'` keeps the
  drawing as it was.
- `filterControls` filters a Vega-Lite chart with an `aggregate` encoding (an average, a count, a
  sum) or several y fields. The rows a filter left were swapped in raw, while the chart's data had
  been folded and aggregated when it was built, so the bars found no value and the plot emptied
  (clearing the filter emptied it too). Swapped-in rows (`set-data`) are now shaped as the chart's
  own rows were; rows the host aggregated already pass through as before.
- A note (`set-annotation`) keyed to an interior point of a line drawn with points attaches to that
  point. The key matched both the point and the segment that starts there, so every point but a
  series' last reported `unsupported_update: … matched nothing`.
- A chart with no theme draws on the host's background: `options.background`, and the
  `background` the React view, the interactive renderer and `renderSvg` take, now reach the spec,
  where Vega-Lite's default white outranked them. A theme whose surface defers to the host
  (`ink.surface.source: 'host'`) follows it too; a theme with its own canvas keeps it.
- A `Percentage` stored as fractions prints as percentages (`16.4%`, not `0.164`) with no
  `intrinsicDomain` stated, read from the values as its domain and a KPI already were.
- An app no longer fails to build for want of a backend it does not draw with (#155):
  `flint-chart` now depends on every backend it draws with (`vega`, `vega-lite`, `vega-tooltip`,
  `echarts`, `chart.js`, `plotly.js-dist-min`), so `npm install flint-chart` is the whole install
  and `flint-chart/react` and `flint-chart/interactive` draw on any backend as installed. React
  stays an optional peer; the unused `plotly.js` peer is dropped. Plotly is held to `^2.35.0`, the
  line Flint's Plotly layout is tested against.
  - For an app bundled into one file (no code splitting), new entries `flint-chart/react/<backend>`
    and `flint-chart/interactive/<backend>` (`vegalite`, `echarts`, `chartjs`, `plotly`) export
    the same names but reach only that backend, so the file carries one library. `<FlintChart>`
    and `mountChart` take a `renderers` map of factories from `flint-chart/<backend>/interactive`
    to draw another backend from such an entry. The MCP view imports the Vega-Lite entries in
    place of stubbing the other backends at build time.
- A percentage field's storage is no longer guessed from the values where the annotation states
  it: the new `percentScale` (`"fraction"` | `"percent"`) annotation is used as stated, and an
  `intrinsicDomain` within ±1 (fractions) or reaching 100 (percent points) settles it too. A growth
  rate stored as fractions mostly past 1 (2.4 for 240%) was printed as "2.4%", and the same column
  was formatted two ways depending on which rows a query returned. Axes, tooltips, value domains
  and KPI cards all read the stated scale (#154).
- A map's overlay labels and points are cut at the plot's edge, as its land and lines are: a label
  whose place sits by the edge no longer runs out over the frame.
- A theme that `extends` a house and recolours its text ink or page takes the house's type with it:
  a role the house set in one of its text inks (the NYT's headline, its deck) follows that ink, and
  on a recoloured page a role colour that would no longer read is moved until it does. A dark page
  extending `nyt` no longer sets its title in near-black. A colour the extension states is kept.
- A size key keys the data's least value where that is round and its smallest value lands just
  off it: a crew that dwindles to one man keys 1, not 2.
- A route's line ends at its arrowhead's base (a hair past it, so no seam shows) instead of running
  well into the head: a faded route no longer shows the line's end through its translucent head.
- A one-letter unit keeps its case: `M` is millions, not metres.
- An area's edge takes the area's ink: a single series inked on the mark alone drew Vega-Lite's
  default blue edge.
- In the live view, a line chart's dots are drawn once under a house that sets its own vertex dots
  (`cartoon`, `pop`): moving the dots into their own layer for interactions let the house's
  `config.line.point` draw a second, full-size set beneath them.
- In the live view, an unsorted colour (`sort: null`) keeps its legend in the rows' order instead
  of alphabetical, so each series keeps the colour the static chart gives it; a faint ink's darker
  edge (`ink.series.minContrast`) follows the same order instead of edging each mark in another
  series' colour.

### Deprecated

- The `set-annotation` op. Write `annotate-text`, which it means. It is still read in 1.x, but no
  longer listed in `CHART_UPDATE_OPS` (it is in `DEPRECATED_UPDATE_OPS`); `validateChart` reports
  it as a `deprecated_op` warning, the runtime warns once on the console, and the MCP schema marks
  it deprecated. It will be removed in 2.0.

## [1.0.1] - 2026-10-21

Released together for `flint-chart`, `flint-chart-mcp`, and the Copilot Canvas plugin.

### Changed

- **Breaking (MCP):** the server keeps nothing between calls, so it runs
  stateless. `show` takes the spec itself, as `chart` or `board`, and draws it;
  `validate_chart` and the new `validate_board` check a spec and return the
  same report without drawing. `create_chart`, `create_board`, `add_chart`,
  `update_chart`, `remove_chart`, `update_board` and the card-only
  `restore_board`, `set_board_theme` and `set_board_layout` are removed. To
  change what is on screen, the agent changes the spec and calls `show` again.
  The reader's theme, arrangement and panel edits stay on the card, and its
  context gives the fields (`theme_spec`, `grid`, `chart_spec`) that keep them in
  the next `show`. A card the host draws again without its result calls `show`
  with the spec it was given.

### Fixed

- Plotly: a Line or Area Chart's `chartProperties.interpolate` now outranks the theme's line
  curve, an explicit `linear` included. A theme such as Cartoon (`monotone`) or De Stijl (`step`)
  only supplies a curve when the chart asks for none (#149).
- MCP: a small chart whose rows were passed inline also rides in `show`'s `structuredContent`, so
  a card that VS Code's Agent Host draws again (it drops `_meta`) can still render it. Rows read
  from a local `data.url` file never do (microsoft/vscode#343243).
- The npm publish workflow waits up to 20 minutes for a new version and asks the registry
  directly, instead of a cached answer.

## [1.0.0] - 2026-10-19

Released together for `flint-chart`, `flint-chart-mcp`, and the Copilot Canvas plugin.

### Added

- `validateChart(input, backend, { updates })` checks ChartUpdates against the
  chart in the same pass: `result.updates` gives each op as applied or why not,
  each op that will not apply is an `update_not_applied` warning, and a
  malformed list is an `invalid_updates` error. It replaces the shape-only
  `validateChartUpdates`. The MCP `validate_chart` and `create_chart_view`
  return the same report the chart view later sends as its context: the chart,
  its interactions, and one ✓/✗ line per update op. `create_chart_view` hands
  the view its payload in `_meta.flint` instead of `structuredContent`, so the
  model reads the report rather than the data rows.

- `filter-controls` (`filterControls`), a filter-only interaction preset. It
  draws one row of muted controls per field under the chart (a segmented bar
  to pick one of a few values, pills to pick several, a searchable dropdown for
  many, a slider to pick one year or other ordered value, a range slider, or a
  switch), and filters the rows (or mutes them with
  `mode: "highlight"`); each filter re-lays the chart out for the rows left.
  Values read as the chart writes them, from the field's semantic type
  (`Aug 2015`, `$1.20`, `2007`).
  `placement` is `auto` or `bottom` (under the chart) or `top`; under 280px
  wide each label sits above its control. With `render: false` the host draws its own
  controls and drives the preset through `dispatch`. The active filters appear
  as `ChartState.filters`. Without `fields`, the preset skips fields that
  `legend-toggle`, `navigate`, or `brush-zoom` already filter. A filtered chart
  keeps its colors per category.
- A reproducible Copilot Canvas plugin build (`npm run build:copilot-plugin`)
  bundles the current chart UI and authoring skill, aligns the plugin version
  with the npm packages, and pins the MCP server to that release.
- `flint-interaction-author`, a third agent skill beside the chart and theme
  skills. It maps a named gesture or an intent (explore, compare, analyse) to
  interaction presets and returns one valid `interaction_spec`, at authoring
  time or after the chart exists. The MCP server serves it as
  `flint://interaction-skill` and the prompt `author_flint_interaction`. The
  chart-author skill keeps a short `interaction_spec` section and points to it.
  `npm run sync:skills` copies the three skills into the MCP assets.
- Viewport changes a gesture commits animate by default. A `navigate` or
  `brush-zoom` reset flies home, and a brush zoom tweens into the brushed
  region, over 400 ms on every Vega-Lite chart, not only on projected maps.
  `resetTransition: { duration: 0 }` (and `transition` on `brush-zoom`) jumps
  instead. Panning and wheel zooming still follow the pointer.
- `interaction_spec`, a third document beside `chart_spec` and `theme_spec`: a
  list of interaction presets by `type`, each with its `options`.
  `buildInteractiveChart()`, the MCP chart view, and the site editor mount from
  it. Guide: `docs/interaction-spec.md`.
- Admission per chart type. Each Vega-Lite template declares its capabilities
  in `ChartTemplateDef.interactionSupport`; each preset declares its needs in
  `INTERACTION_PRESET_REQUIREMENTS`. A spec entry the chart cannot honour is
  dropped with an `unsupported_interaction` warning; a code definition throws.
  `validateChart()` and the MCP `validate_chart` report the same warnings;
  `list_chart_types` and the Vega-Lite reference list the supported presets.
  One trigger, one owner: `triggersOf(definition)` lists the triggers a
  definition takes (the navigation, region drag, and element drag slots, the
  plot drag, the double-click, and the legend, axis, and retained-focus mark
  clicks); when two admitted definitions share one, the one that can give it
  up and keep the rest does so with an `info` warning (`click-highlight`
  through `withoutAffordances`), otherwise the later entry drops with a
  `conflicting_interactions` warning, a spec entry always yields to code, and
  two code definitions throw. Before, only three pairs were checked, and two
  code definitions on one slot were kept with the runtime using the first.
- Chart validation is now part of the core package. `validateChart(input,
  backend)` returns `{ valid, warnings, errors, computedSize }` without
  throwing, alongside `validateChartInput`, `validateSemanticTypes`,
  `assembleForBackend`, and `stripPrivateKeys`, from `flint-chart` and the new
  `flint-chart/validate` subpath. Hosts that let an agent author chart inputs
  outside MCP get the same per-problem feedback the `validate_chart` tool
  provides; `flint-chart-mcp` now consumes this implementation. Unregistered
  `semantic_types` labels surface as `unknown_semantic_type` warnings, and
  `isRegistered` / `getRegisteredTypes` are exported from `flint-chart/core`
  ([#104](https://github.com/microsoft/flint-chart/issues/104)).
- `<FlintChart>` from the new `flint-chart/react` subpath (React is an
  optional peer dependency). `spec` takes the `ChartAssemblyInput` with its
  `interaction_spec`; `interactions` takes preset factories, as an array added
  to the spec's interactions or a function `(fromSpec) => definitions` that
  returns the full list. A chart with no interactions renders static and
  mounts no interaction runtime; pass `updates` (even `[]`) to drive it from
  the host. The `updates` prop is diffed by id, and a dropped id is cleared only if the host
  wrote it last. `width`, `height`, and `fit` (`shrink`, `contain`, `none`)
  set the box, which scales the chart; the layout size stays in the spec. A
  ref exposes `applyUpdate`, `clearUpdate`, `dispatch`, `getState`, and
  `refresh`; `fallback` shows until the chart mounts.
- `mountChart()`, the new name of `buildInteractiveChart()`, which remains as
  an alias. Its `semanticUpdates` option (default `true`) keeps host updates
  on a chart without interactions; `false` skips the interaction runtime. `surface.onInteraction()` hears the raw gesture records.
- `renderSvg(input, { backend })` from the new `flint-chart/render` subpath
  returns a static SVG string for Vega-Lite or ECharts without a DOM.
- `selectionUpdate()` and `viewportUpdate()` build the updates a selection or
  navigation preset writes, for hosts that set the same state.
- `ChartState.annotations` lists reader-made annotations, so a host can
  persist them.
- `strokeDash` on the ECharts Line Chart, as on the Vega-Lite, Plotly, and
  Excel line charts. A colour value draws one line per dash value, all in its
  palette colour, and its one legend entry toggles them all; the dash styles
  (solid, dashed, dotted, dash-dot) follow the dash values' first appearance
  in the data, so facet panels agree. The legend lists the colour values, then
  a gray line sample per dash value, and the axis tooltip names each line by
  both (`C1 · Limit: 8`). Without colour the lines share one colour under a
  legend titled by the dash field; with a continuous colour the gray line
  splits by dash value.

### Changed

- **Breaking (MCP):** charts and boards are built off screen and drawn by one
  tool. `create_chart` and `create_board` return a report and an id;
  `update_chart`, `add_chart`, `remove_chart` and `update_board` change it by
  `id` (was `board_id`); `show` opens the one card a turn with the current
  version, and earlier cards keep the version they showed. `create_chart_view`,
  `restore_chart_view`, `show_board` and `read_board` are removed, and the UI
  resource is `ui://flint-chart/view.html`. Charts now live in server memory
  between calls, as boards did, so a scaled HTTP deployment needs one instance
  or sticky sessions.

- `onChange` fires only when the chart's state changes, not after every
  render. A `ChartChange` now carries `source` (`reader` for a gesture, `host`
  for `applyUpdate`, `clearUpdate`, or `setUpdates`), `changed` (the facets
  that moved), and `previous`. A gesture that changes nothing, such as an
  inspected index, reaches the host only through `flint-interaction`.
- Interactive Vega-Lite mounts no longer turn tooltips on. Tooltips follow the
  spec's `options.addTooltips` (default `false`), as in static rendering.
- A code definition with the id of an `interaction_spec` entry now replaces
  that entry with an `interaction_overridden` info warning. Before, the mount
  threw.
- A non-Vega-Lite backend asked for interactions now renders the chart static
  with an `interactions_ignored` warning. Before, the mount threw when code
  passed interactions.
- `CanvasInteractionDef.affordances` is now a required map from the kind of
  hit (`mark`, `legend-item`, `axis-label`, `plot`) to its cursor and hover,
  and it is the only dispatch gate: the runtime sends a hit to an interaction
  only when the interaction affords its kind, on every path including
  keyboard, context, long press, and double-click. The flags
  `claimsLegendActivation` and `claimsAxisActivation` are gone; a key says the
  same thing. `clickHighlight()` gains `withoutAffordances(drop)`, a copy that
  affords fewer targets. A definition built by hand must declare
  `affordances`; `affordsTarget(interaction, target)` reads the gate. A long
  press, a right-click, or a double-click on a legend item no longer reaches a
  preset that affords marks only.

### Fixed

- A legend click with both `click-highlight` and `legend-toggle` mounted hid the
  series and dimmed every other bar, because both presets answered the click.
  `click-highlight` now yields the legend click at admission.
- A click on a discrete axis label through `click-highlight` or
  `axis-highlight` changed nothing on the chart. The renderer routed an axis
  target to the label painter only and skipped the render keys of its marks.
  The category's marks now emphasise and the rest mute, like a mark click.
- Keyboard targeting now navigates and emits `focus-element` through the
  `keyboard-targeting` interaction ID without requiring a click preset. Enter
  and Space still invoke configured click presets when present.
- Independently retained `set-annotation` updates now render together by update
  and semantic target identity; clearing one update leaves the others visible.
- ECharts categorical legends (and their title graphics) are pinned with
  `legend.right` instead of a design-canvas `left` pixel. Hosts that size the
  container independently of `_width` and call `chart.resize()` keep the
  reserved gutter instead of overlapping the plot or clipping the legend
  ([#98](https://github.com/microsoft/flint-chart/issues/98)).
- Visible units now require an explicit `unit` in the field's semantic
  annotation. Conventional compact units may accompany values, while lexical
  units such as `years` are stated once as part of the field title. Bar Tables
  also no longer repeat their value column as annotations on the bars.
- A raw sum-stacked chart whose total lands exactly on a clean axis tick now
  keeps that edge flush instead of adding an empty interval above it, including
  machine-scale residue from calculated shares. Totals meaningfully beyond the
  clean endpoint still advance to the next tick; the rule is derived from the
  plotted stack and does not special-case percentages or 100.
- Series-end labels now use a bounded screen-space packing pass when endpoints
  form one readable column. Small adjustments keep labels attached by proximity;
  crowded or horizontally staggered sets fall back together to the next legend
  placement instead of leaving a partial or overlapping direct-label system.

## [0.5.1] - 2026-08-13

### Added

- Theme support for the Plotly backend. `theme_spec` now realizes onto Plotly
  figures — surface, typography, axes, marks, series ink, legend, facet chrome,
  and data labels — reusing the same neutral grounding stage as Vega-Lite. Where
  Plotly cannot honor a decision it approximates and records what it did in
  `figure._theme.report`. `assemblePlotly` also renders `chart_spec.title` for
  the first time.
- A Vega-Lite **Calendar Heatmap** chart type: daily values on a Monday-first
  week grid, with a `cornerRadius` chart property and a canonical GitHub look
  through a quantile color scale.
- Per-house sparse band fitting through the new `layout.bandStepFit` field, so
  each preset states how far it will grow a bar toward its slot when a chart has
  few categories. All ten presets are calibrated from first-party sources.

### Changed

- An axis title that is still needed now lies flat at the head of its own ruler,
  beside the values it names and on whichever side those values sit, rather than
  being turned on its side. Where two rulers each carry a measure, both are
  named: one name cannot say which quantity is horizontal and which is vertical.
- A measure axis that draws a grid rounds its domain to the tick count the axis
  actually draws, so the plot's edge falls on a grid line instead of stopping
  short of one and leaving the outermost reading with nothing above it. Axes
  that draw no grid, and non-linear rulers whose ticks are decades rather than a
  count, are left alone. On a dot scale the rounding is applied to the data
  rather than to the domain the renderer has already opened by a dot's radius:
  rounding the padded domain turned a few pixels of clearance into a whole extra
  interval, and a score bounded 0 to 100 came out running -10 to 110.
- A measure axis that draws a grid but no ticks carries that grid a few pixels
  past the plot, in grid ink, so each line ends under its own number. Flush with
  the last mark — a histogram's final bar — the line led nowhere.
- A unit is stated once. Where the axis title already carries it, the ruler no
  longer repeats it down every tick.
- Economist axis labels and titles are calibrated against the 300x300 and
  400x300 canvases the library actually draws, and the house now lays its axis
  titles flat rather than turning them on their side.
- McKinsey declares the `deck` and `axisTitle` type roles it had left implicit
  and quiets `axisLabel`. Raising one role while leaving others to the global
  defaults had inverted the ranking: the tick labels were the second-largest
  text on the chart, above the subtitle and the axis title.
- Vega-Lite reserves the margins a chart will actually draw — value labels, tick
  gutters, the title block, and the legend — before fitting bands, so a wide
  house no longer sizes bands against room its own furniture will take.
- Long headlines are fitted rather than left to widen the graphic. A headline
  that only overhangs its block is left alone, one that overhangs further is set
  down a size, and only a headline that still does not fit is broken — over even
  lines, with the height taken out of the plot rather than added to the canvas.
- A long deck is fitted the same way, and was not before: Vega-Lite measures it
  as one unbroken run and grows the canvas to fit, so a deck alone took a 420px
  chart out past 1,200px even where the headline above it had been brought to
  heel. It is only ever broken, never set smaller — the deck is already the
  quietest line in the block.
- Both are measured against the whole graphic rather than the plot rectangle.
  The axis gutter beneath a title is the title's to use, and measuring without
  it broke a headline that had room to spare beside its row labels.
- Both now run when no house is named. Staying inside the size the caller asked
  for is a Flint concern rather than a house preference, and an un-themed chart
  was getting no fitting at all.
- Plotly line, bar, scatter, pie, rose, radar, slope, heatmap, ranged-dot, and
  KPI-card templates were reworked against a paired audit with themed Vega-Lite:
  point density, label wrapping, wedge totals, polar guides, facet chrome, and
  cropping all move toward parity.

### Fixed

- A house that omits its grid, its rule and its ticks does so because the value
  is printed on the mark — a consulting-deck bar. A scatter prints nothing, and
  the same house left its readings floating with no way to judge one against
  another. Where no mark prints its value and the ruler draws nothing, the quiet
  grid returns. A house may choose how a value is read; it may not leave no way
  to read one.
- A measure axis no longer surrenders the right margin to series-end labels that
  are never drawn. The placement was chosen off the house's ranked list whether
  or not there was a key to place, so a single-series line chart evicted its own
  ruler to the left and lost the house's opposite-seated axis on the plainest
  chart it draws.
- Series-end and band-end labels no longer reserve canvas margin the renderer
  has already reserved. They are ordinary text marks, and the default `pad`
  autosize already grows the canvas to the scene's bounds, so the estimate was
  counted twice — around 90px of dead margin per chart.
- A flat axis title no longer lands on the side its values are not. On a
  right-seated ruler it was laid at the plot's left edge, captioning the wrong
  column, and only the first of two rulers was ever laid flat.
- A flat axis title clears the topmost value rather than sitting on it.
- A closing rule drawn under a banded plot now runs the width of the bands
  rather than the width a continuous plot would have taken, so a house that
  draws one no longer stretches the canvas past the chart.
- Waterfall now declares its step axis as the band it is drawn on, so a temporal
  waterfall is sized per category instead of as a continuous run. Fixed in both
  the JavaScript and Python implementations.
- A house no longer prints a value label off a template's internal working
  column, which leaked computed values onto Vega-Lite waterfalls.
- Calendar heatmaps drop the plot frame, which had drawn a box around the days
  a part week does not have.
- Straight axis labels that cannot fit their band are no longer held flat by a
  house that prefers them straight.

## [0.5.0] - 2026-08-05

### Added

- Formal visual themes for Vega-Lite through the new top-level `theme_spec`
  field. Callers can select one of ten built-in presets, provide a custom
  `ThemeSpec`, or inherit a preset with `extends` and override selected fields.
  Nested objects merge while arrays and scalar values replace inherited values.
- The `pop` preset, a high-energy extension of Swiss with process colors,
  strong structure, and chart-aware grid and heatmap treatment.
- A semantic theme-grounding system that applies layout behavior, presentation
  rules, mark geometry, typography, color, labels, legends, axes, annotations,
  and chart furniture as one visual system across chart types and data shapes.
- Public theme APIs: `ThemeSpec`, `ThemePreset`, `THEME_PRESETS`,
  `listThemePresets()`, and `resolveThemeSpec()`.
- Theme discovery in the MCP server through `list_themes`, plus preset selection
  in the interactive MCP App.
- Bundled ThemeSpec authoring guidance through the `flint://theme-skill`
  resource and `author_flint_theme` prompt. Custom ThemeSpecs remain available
  in the MCP App while callers compare presets, without becoming global themes.
- A public visual-theme explorer with regular grid and screenshot-friendly
  scattered-poster layouts, a compact two-row banner composition, large
  chart/spec previews, a complete **Using themes** guide, and
  preset/custom/inherited live examples on the Flint project site.
- Theme Lab, an interactive editor for authoring a ThemeSpec and testing it
  against a diverse wall of charts, with built-in Signal Studio, Microsoft
  Fluent, and People's Daily examples.
- Complete English and Chinese localization for the public theme explorer,
  Theme Lab, navigation, and MCP theme-authoring guidance.

### Changed

- Vega-Lite assembly now grounds the selected theme before layout and realizes
  its decisions throughout compilation instead of applying a post-render style
  layer. Existing inputs without `theme_spec` retain Flint's default behavior.
- Vega-Lite logarithmic axes choose readable powers-of-ten or 1/2/5 tick and
  grid spacing from the transformed scale span and available pixels on either
  axis. Two-position line axes suppress asymmetric endpoint guides, while
  heatmaps use cell boundaries instead of redundant axis grids.

## [0.4.1] - 2026-07-27

### Changed

- Introduced Flint's faceted flint-shard visual identity across the project
  README and website, including a public SVG favicon and a compact hero-title
  lockup.

## [0.4.0] - 2026-07-24

### Added

- Excel backend: 18 chart templates compile the same semantic Flint input into
  native, editable Office.js charts — Bar, Grouped/Stacked Bar, Pyramid, Line,
  Area, Scatter, Connected Scatter, Pie, Donut, Histogram, Boxplot,
  Candlestick, Waterfall, Radar, Funnel, Treemap, and Sunburst. The backend
  emits a rectangular data range plus native chart/axis/legend/series metadata,
  includes Office.js code generation and runtime helpers, and was visually
  audited across 117 cases with `test-harness/excel/`.
- Plotly backend: expanded from the four original acceptance templates (Bar,
  Line, Area, Scatter) to 33 chart types — grouped/stacked bar, pyramid,
  histogram, boxplot, violin, density, ECDF, strip plot, connected scatter,
  range area, streamgraph, slope, bump, waterfall, candlestick, heatmap,
  lollipop, bullet, Gantt, ranged dot plot, regression, pie, donut, radar,
  rose, KPI card, and the Plotly-native opportunity charts Funnel and Gauge —
  leaning on Plotly's own native trace types (`box`, `violin`, `candlestick`,
  `waterfall`, `heatmap`, `scatterpolar`, `barpolar`, `indicator`, `funnel`)
  wherever one exists.
- Plotly backend: closed the four remaining registry gaps and added the
  Plotly-native Density Contour statistical chart, now 38 chart types.
  - Map, Choropleth — native `scattergeo`/`choropleth` traces with Plotly's
    own built-in geo atlas (no TopoJSON fetch/join). Share the Vega-Lite
    Map/Choropleth's region-name/code gazetteer (`chart-types/geo.ts`, moved
    out of `vegalite/templates/` to be backend-shared), extended with USPS/
    ISO-alpha-3 code resolvers for Plotly's native `locations` binding.
  - Sparkline, Bar Table — composite, self-contained Plotly figures (their
    own multi-axis-pair grid + paper-anchored annotations) rather than the
    generic column/row facet combiner, which only supports one cartesian
    axis pair per panel. A new `ChartTemplateDef.selfManagesFacets` flag lets
    a template opt out of the assembler's generic facet-splitting pass even
    though it declares `x`/`y` channels.
- Plotly scatter/strip plots now use a native continuous colorscale +
  colorbar for quantitative/temporal `color` fields instead of grouping them
  like a categorical legend.
- `docs/reference-plotly.md` — generated chart reference for the Plotly
  backend (`npm run gen:reference`).
- `test-harness/plotly/` — a headless-Chromium render/audit harness for the
  Plotly backend (spec → PNG, contact sheets, VLM review script, and a
  per-chart-type inspection list), mirroring the Excel backend's visual audit
  harness.

### Fixed

- Plotly: a shared column/row facet-splitting pass ran for every template,
  including axis-less ones (Pie, Donut, Radar, Rose, Gauge, KPI Card, Funnel)
  that use the `column` channel for their own internal per-item grouping —
  this collapsed multi-item Gauge/KPI grids onto identical, fully-overlapping
  domains. Faceting is now gated on the template declaring `x`/`y` channels,
  mirroring the ECharts backend's own guard.
- Plotly Choropleth: Plotly's own built-in `'Blues'` colorscale runs
  dark→light as the value increases — the opposite of the light→dark
  sequential convention used everywhere else, which made the *highest*-value
  region read as the palest. Replaced with an explicit light→dark stop array.
- Plotly Bar Table (faceted): each facet cell's per-cell `xaxis{n}`/
  `yaxis{n}` pair needs an explicit `anchor` to each other — without it every
  cell's category tick labels rendered at the same horizontal position
  (overlapping across cells). Also fixed: long category names now truncate
  with an ellipsis instead of overflowing past the figure's own edge; a
  column-only facet with more panels than fit is now actually wrapped (using
  this template's own minimum panel-width estimate, not the shared layout
  engine's narrower default); sub-1 magnitude values no longer round away to
  "0"; a single-row table no longer collapses to an unreadably short figure.

## [0.3.0] - 2026-07-19

### Added

- Backend-neutral chart-type recommendations and chart transformations, including
  compatible chart-type transitions and data-preserving arrangement controls.
- Public transform and recommendation APIs for Vega-Lite, ECharts, and Chart.js.
- Dynamic MCP App controls that switch chart types, rearrange encodings, and edit
  chart properties in place without rewriting the authored Flint spec, plus PNG
  copy/download and reset actions.
- Gantt task-height, corner-radius, and interval-label controls.
- A Chinese-language website and translated documentation.

### Changed

- Improved recommendation quality and backend parity for area, bar, boxplot,
  Gantt, scatter, waterfall, and related chart families.
- Sparkline rows now always use independent Y scales, matching the chart's
  per-series comparison semantics. The obsolete `independentYAxis` option is no
  longer exposed for Sparklines.
- Vega-Lite axes and derived text marks now share semantic formatting logic, so
  currency and other formatted aggregate values retain their intended units.
- Sparse stacked areas and streamgraphs now interpolate interior gaps and extend
  the nearest measured edge value instead of dropping abruptly to zero;
  unstacked areas connect measured points without fabricating rows.

### Migration

- Sparkline no longer accepts a shared Y scale. Remove
  `chartProperties.independentYAxis` from Sparkline specs; every row now
  self-scales. Other faceted chart types continue to support the property.
- The grouped-chart `dodge` property no longer accepts `none`. Use `auto` to let
  redundant groups collapse to one glyph per band, or choose `local`/`global`.
- Vega-Lite Rose Chart no longer accepts `innerRadius`; use Pie Chart with an
  inner radius for a donut-style display.

### Fixed

- Corrected Sparkline row alignment and average-value formatting.
- Improved local dodge behavior for sparse grouped bars and boxplots across
  supported backends.

## [0.2.2] - 2026-07-15

### Added

- Grouped violin plots in Vega-Lite: a genuine colour sub-group now renders as a
  split violin for two groups and as a category × sub-group grid of independent
  violins for three or more, instead of an overlapping mirror.
- Local (compact) and global (aligned) dodge modes for grouped bar charts
  (Vega-Lite, ECharts, Chart.js) and boxplots (Vega-Lite, ECharts), selectable
  through the `dodge` chart property so sparse category × group data reads
  cleanly.

### Changed

- The `dodge` chart property now offers `auto`, `local`, and `global` only.
  One-per-band collapsing happens automatically when a colour/group is redundant
  with the axis, so the manual `none` option was removed.
- The Vega-Lite Rose Chart no longer exposes an inner-radius control; a rose has
  no donut hole (Chart.js and ECharts already omitted it).

### Fixed

- Vega-Lite Rose Chart "Sort slices" now reliably reorders the wedges and their
  legend by value.
- Chart.js Rose Chart alignment (Left / Center) now rotates the wedges; the
  rotation was previously set on an option Chart.js ignores for polar charts.

## [0.2.1] - 2026-07-13

### Added

- Exported backend-neutral banded-axis detection from `flint-chart/core`, so
  custom backends and host extensions can reuse Flint's axis semantics without
  depending on Vega-Lite implementation files.

### Changed

- Expanded the standalone and MCP-bundled authoring skill with Waterfall Type
  column and `totals` guidance.
- Updated generated backend references to list the accepted values for discrete
  chart properties.

### Fixed

- Normalized discrete chart property values across all backends: display labels
  are coerced to canonical values, invalid values fall back safely with a
  warning, and nullable option metadata no longer causes failures.
- Made ECharts and Chart.js Rose Chart radii proportional to the square root of
  values, so rendered wedge areas represent the data accurately.
- Treated only lowercase `start` and `end` Waterfall Type values as total
  anchors in Vega-Lite; other values now remain floating deltas colored by sign.

[Unreleased]: https://github.com/microsoft/flint-chart/compare/1.2.1...HEAD
[1.2.1]: https://github.com/microsoft/flint-chart/compare/1.2...1.2.1
[1.2.0]: https://github.com/microsoft/flint-chart/compare/cd3c6fb0...1.2
[1.1.1]: https://github.com/microsoft/flint-chart/compare/1.1...cd3c6fb0
[1.1.0]: https://github.com/microsoft/flint-chart/compare/f098e497...1.1
[1.0.1]: https://github.com/microsoft/flint-chart/compare/1.0...f098e497
[1.0.0]: https://github.com/microsoft/flint-chart/compare/0.5.1...1.0
[0.5.1]: https://github.com/microsoft/flint-chart/compare/0.5...0.5.1
[0.5.0]: https://github.com/microsoft/flint-chart/compare/0.4.0...0.5
[0.4.1]: https://github.com/microsoft/flint-chart/compare/0.4.0...0.4.1
[0.4.0]: https://github.com/microsoft/flint-chart/compare/0.3.0...0.4.0
[0.3.0]: https://github.com/microsoft/flint-chart/compare/88fbeb5ebf07f18a1cf661ebef71cc570b7425d6...0.3.0
[0.2.2]: https://github.com/microsoft/flint-chart/compare/0.2.1...6a9d4e4155e3d9e2bed3fa9adf5316914f791478
[0.2.1]: https://github.com/microsoft/flint-chart/compare/c8e20b052ad9ddad29ba3ecfc825948c424e5ba5...0.2.1