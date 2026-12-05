import type { Gap, GapArea, GapKind } from './types';

/**
 * The plan to close Flint's gap to hand-made d3 charts, from the gaps the App charts page catalogues
 * (DF's hand-tuned sample apps, each chart drawn in d3 and with Flint). Each item names what d3 does
 * that Flint does not, the charts that show it, what to change, and which catalogued gaps it closes.
 */

export type PlanStatus = 'done' | 'next' | 'planned' | 'later';

export interface PlanExample {
  app: string;
  case: string;
  /** Show Flint's version with every option that helps, too. */
  best?: boolean;
  caption: string;
}

export interface Plan {
  id: string;
  title: string;
  status: PlanStatus;
  /** Rough size of the work: S (days), M (a week or two), L (more). */
  size: 'S' | 'M' | 'L';
  /** What d3 does that Flint does not, in a paragraph. */
  problem: string;
  /** The changes, in order. */
  steps: string[];
  examples: PlanExample[];
  /** The catalogued gaps this plan closes. */
  closes: (gap: Gap) => boolean;
  /** An image of Flint before the change, for a plan that is done. */
  before?: { src: string; caption: string };
}

const about = (areas: GapArea[], kinds: GapKind[] | null, pattern?: RegExp) => (gap: Gap) =>
  areas.includes(gap.area) && (!kinds || kinds.includes(gap.kind)) && (!pattern || pattern.test(gap.text));

export const PLANS: Plan[] = [
  {
    id: 'slope-parallel',
    title: 'Slope charts as parallel axes',
    status: 'done',
    size: 'S',
    problem: 'A slopegraph is two columns of numbers joined by lines. d3 draws an axis at each period and names the lines beside it, in a column; Flint drew a line chart: a 0–100 ruler with gridlines and a "(%)" stub, labels at both ends with no room between them (17 countries printed on top of one another), and a dot on every line.',
    steps: [
      'Each period is an axis of its own: a guide down its column in the house\'s label ink, no floor line, no ticks, no frame round the plot. Where the values are not printed, the value ruler stands on the first period\'s axis and again on the last, with no gridlines across the plot; period names head their axes flat, dates printed as dates. A slope may run over several periods (Vega-Lite slope template, `postProcess`; four multi-period gallery cases).',
      'Where the values are printed (`showText`, on in editorial houses), the value ruler, its grid and its unit stub go: the numbers are read where the lines meet the axes.',
      'End labels are packed in a column beside each axis, read against the scale as drawn, in the order the lines meet the axis, never closer than a line of text. A crowded column names the biggest changes first and leaves the rest as unnamed context; a line is named at both axes or neither.',
      '`showPoints: false` takes the dots off, the house\'s end dots included. The chart guide lists the slope chart\'s properties.',
      'Still open: naming the emphasized lines rather than the biggest changes, and the ECharts, Chart.js and Plotly slope templates.',
    ],
    examples: [
      { app: 'energy', case: 'slope-1', caption: 'The four risers named, the context lines left unnamed; the same props as before.' },
    ],
    before: { src: 'slope-before', caption: 'The same chart before: a line chart with a ruler and labels that collide.' },
    closes: (gap) => /slope/i.test(gap.text) || /period rules/.test(gap.text),
  },
  {
    id: 'type-floors',
    title: 'Stated type sizes hold',
    status: 'next',
    size: 'M',
    problem: 'A theme states a size and Flint draws another. Done (29 Nov): the 8–9 px ticks on wide, short charts are gone (space, stocks): a single view shrinks its ticks only where its area is small, and dates or numbers in bands are sized as the thinned ruler they are drawn as. A themed chart no longer takes a small plot\'s shrunk tick base as crowding: the theme already sizes its type to the canvas, so the netflix names (231 × 160) draw 12 px, not 9; only names shrunk for tight bands take the smaller size. Still open: stated sizes are rescaled by plot width ((width / 300)^0.3, held to 0.85–1.2), so `axisLabel.size: 14` draws 17 px on a slide and 12.5 draws 15 on storms; keys and end labels do not take `type.keyLabel` (its bold is dropped, end names draw 11.5–12 px for 13, slope end labels a fixed 11 px). d3 prints the size it was given.',
    steps: [
      'Done: a single view shrinks its ticks by its area, not its shorter side; a thinned date or number axis in bands is not sized to one band, nor pulls the other axis down with it.',
      'Apply the width-based type scale only to sizes the theme did not state (or behind an explicit `type.scaleWithPlot`).',
      'Keys, series-end names and slope end labels in `type.keyLabel` (size and weight); value labels in `type.valueLabel`.',
      'Treat `type.<role>.size` as a floor wherever labels fit; shrink only where they cannot, and report the rule that did.',
    ],
    examples: [
      { app: 'space', case: 'race', caption: 'Done: the year ticks hold the theme\'s size (17 px, from 14 scaled by width) where they were 8 px.' },
      { app: 'stocks', case: 'indexed', caption: 'Ticks hold 12.5 px; the key drops `keyLabel`\'s bold and its names draw 12 px for 13.' },
      { app: 'energy', case: 'slope-1', caption: 'Slope end labels at a fixed 11 px, whatever the theme states.' },
    ],
    closes: about(['text-size'], null),
  },
  {
    id: 'axis-bugs',
    title: 'Axis bugs: tick density, grids, log scales',
    status: 'next',
    size: 'S',
    problem: 'Axis settings that the theme states but Flint does not honour. Done (29 Nov): `tickDensity` is a count of intervals held in px bounds (sparse ≈3, normal ≈6, dense ≈12) that date axes follow too, so the "every 5" axes are gone (lifeexp reads 40 · 60 · 80); a very short axis ends on the first round step past its data (sakila sparks: 0–20K, not 0–100K); year axes step evenly, without an off-step first year. Still open: `grid.measure: "omit"` still draws a gridline at 0 and the top value in sparks; log axes thin to two labels ($1,000 and $1,000,000,000 on movies) printed in full. Done (30 Nov): a dark baseline no longer runs along a floor that is not zero.',
    steps: [
      'Done: units by kind. $ and % stay on the numbers and out of the title; a scale (`m` on a population) is 500M where the house compacts, else "(millions)" in the title; a measurement (kg, °C) goes in the title, the ticks only where there is none. No lone "($)" stub, and no unit appended to a title that already says it.',
      'Done: the ruler and date axes take their step from `tickDensity` as a count held in px bounds, never a step wider than the data\'s span; year axes drop an off-step first year.',
      'Grid: `structure.grid.measure: "omit"` wins over template defaults.',
      'Log scales: decade ticks on both axes, and number compaction on log axes (it is skipped today); size the tick-label column from the formatted text, not the raw number.',
      'Percent: write the unit on every tick or none, per `annotation.unit`.',
    ],
    examples: [
      { app: 'sakila', case: 'sparks', caption: '`structure.grid: { measure: "omit" }` asked; five gridlines drawn across each spark.' },
      { app: 'lifeexp', case: 'dumbbell', caption: 'Done: `tickDensity: "sparse"` reads 40 · 60 · 80 where it was labelled every 5; "normal" gives d3\'s steps of ten.' },
      { app: 'movies', case: 'scatter', caption: 'Log axes: two labels on y ($1,000 and $1,000,000,000), every other decade on x, all in full.' },
    ],
    closes: about(['axes'], ['bug']),
  },
  {
    id: 'values-and-rulers',
    title: 'Printed values and rulers: one or the other, in one format',
    status: 'next',
    size: 'S',
    problem: 'Where every bar prints its value, d3 draws no ruler; Flint keeps it unless the house drops it (`suppressWhenValuesPrinted`), since without one a reader loses where the bars start. Its ruler printed in full ($400,000,000) beside labels that say $826M, and its compaction took one unit for a whole label set, printing $1.6M as "$0B"; both are fixed. Still open: precision is chosen so every drawn value differs, so end labels print 12,032.8 where 12,033 is meant; `compact.style: "upper"` reaches the ruler only from 10K, so it reads 0 · 5,000 · 10K; and a value axis stays where the values are printed by overlays or some segment labels are withheld (netflix types-march, neurips kinds).',
    steps: [
      'Decided against a default: dropping the value axis stays the house\'s call (`structure.axis.measure.suppressWhenValuesPrinted`), as Datawrapper, McKinsey and NYT state it; without a ruler the reader cannot see where the bars start.',
      'Done: a compacted ruler is planned for the labels it prints. Measured uncompacted ($500,000,000), a narrow ruler kept only its two ends.',
      'Done: one compaction per chart. `thousands: "suffix"` compacts the ticks with the labels; labels compact each value on its own (a set in one unit falls back wherever it would print a non-zero as 0, or two values alike), one decimal below 10 and none above ($826M, $4.2M, 71B).',
      'Judge label precision over the values printed, not every value drawn; add a significant-digits precision (`precision: { significant: 2 }`).',
    ],
    examples: [
      { app: 'storms', case: 'states', best: true, caption: 'Done: $826M … $4.2M, and a ruler compacted alike and planned for the labels it prints (0 · $500M · $1B).' },
      { app: 'energy', case: 'lines-1', caption: 'Still open: the end values print 12,032.8 because 63 drawn values must differ, though three are printed.' },
    ],
    closes: (gap) => (gap.area === 'axes' && /values? (are |is )?printed|prints? (its|their) value|every (bar|column|mark|cell) prints|suppressWhenValuesPrinted|compact/i.test(gap.text))
      || (gap.area === 'direct-labels' && /precision|significant|compact|decimal/i.test(gap.text)),
  },
  {
    id: 'mark-emphasis',
    title: 'Emphasis reaches the labels',
    status: 'planned',
    size: 'M',
    problem: 'Every app singles something out: the picked month, the leader, World among the income groups. d3 sets that mark\'s value and its name in bold, mutes the other labels, thickens the picked bar and greys (not tints) the rest. Flint\'s focus only recolours and fades marks: a value label, a category tick, a stroke width or a receded ink cannot be set per mark, and every value label prints whether its mark is in focus or not.',
    steps: [
      'Extend `set-style` targets with label parts: `valueLabel` and `categoryLabel` (the tick of the targeted category) taking `fontWeight`, `fill`, `show`.',
      'Mark geometry per target: `strokeWidth` on lines, `size`/thickness on bars and points.',
      'A receded ink for emphasis (`emphasis: { rest: "grey" }`), alongside `mutedOpacity`.',
      '`dataLabels.show: "emphasized"`: print values only on the marks in focus.',
    ],
    examples: [
      { app: 'storms', case: 'months', caption: 'The picked month\'s value and name in bold, the rest muted, in d3.' },
      { app: 'neurips', case: 'countries', caption: 'The picked country: a band, a bold name, a thicker bar; Flint prints its value twice.' },
      { app: 'lifeexp', case: 'dumbbell', best: true, caption: 'World singled out: `annotate-region` gives the band, but not the bold name and heavier bar.' },
    ],
    closes: about(['emphasis'], null),
  },
  {
    id: 'rich-labels',
    title: 'Labels that say more: rich text, end-label templates, totals',
    status: 'planned',
    size: 'L',
    problem: 'd3 labels mix weights and colours ("**44%** Germany", a film in black with its profit in red), stack two lines (a name over "$1.17 → $3.59"), write templated end labels ("174 (+74%)", "−1% now"), and label a group\'s total (a week\'s revenue over its run of bars, a stack\'s total). A Flint label is one run of one style, end labels print name and value only, and value labels print each mark\'s own value. A note on a bar that already prints its value prints it a second time.',
    steps: [
      'Rich text runs wherever Flint writes text (notes, overlays, end labels, category names): `[{ text: "44%", fontWeight: "bold" }, { text: " Germany" }]`, with line breaks.',
      'End-label templates: `legend.endValue` takes a template with `{value}`, `{change}`, `{name}`; end labels follow emphasis (`seriesEnd: "emphasized"`).',
      'Group totals: `dataLabels.totals` for stacks and for runs of bars grouped by a field.',
      'A note on a mark that prints its value replaces that value instead of adding a second one.',
    ],
    examples: [
      { app: 'stocks', case: 'indexed', caption: 'd3 names the pair only, with "174 (+74%)" under each name.' },
      { app: 'cpi', case: 'rises', caption: 'Two-line row names; the picked bar prints "208" inside and "208%" outside.' },
      { app: 'sakila', case: 'daily', best: true, caption: 'Each week\'s total over its run of bars: the page has to sum and pin them.' },
    ],
    closes: about(['direct-labels', 'composition'], ['missing', 'workaround', 'bug'], /bold|weight|one (style|run|weight)|two[- ]line|template|total|twice|second number|colou?rs?\b.*label|name and value|"[^"]*\(\+|now"/i),
  },
  {
    id: 'annotation-room',
    title: 'Annotations that claim room and follow the data',
    status: 'planned',
    size: 'L',
    problem: 'd3 writes a reference line\'s label in a gutter past the plot, shades the gap between two series and measures it at both ends, colours the last stretch of a line, runs a caption along a diagonal, and places labels by its own scales. Flint clips text at the plot\'s edge, has no area between series and no per-range line style, no text angle, and does not expose its scales, so authors place overlays in data units at guessed pixel sizes and they drop off the plot.',
    steps: [
      'Done: `annotate-reference { y | x, text, style, color }`, a line at one value whose label stands in a gutter the plot gives up (right of it for y, above it for x).',
      'Bands between two series (`annotate-between { series: [a, b] }`) and `set-style` over a domain range on a line (colour one stretch).',
      'Overlay text `angle` and `along: "line"` for captions on rules and diagonals.',
      'Expose data-to-pixel scales on the mounted chart (`chart.scales.x(value)`), beside `layout.plot`, for hosts that draw their own.',
      'Text past the plot edge is laid out in the margin, not clipped.',
    ],
    examples: [
      { app: 'lifeexp', case: 'income', best: true, caption: 'The gap shaded and measured at both ends; the best version fakes the band with 71 rectangles.' },
      { app: 'movies', case: 'scatter', best: true, caption: 'Labels placed at a guessed plot size; the heading\'s film is dropped; the break-even caption cannot follow its line.' },
      { app: 'space', case: 'slump', caption: 'The 1980s average: a dashed rule and caption hand-placed from two overlays.' },
      { app: 'storms', case: 'months', best: true, caption: 'Done: the average as `annotate-reference`, its label in a gutter past December.' },
    ],
    closes: (gap) => gap.area === 'annotations' || (gap.kind === 'workaround' && /overlay|hand-placed|pixel|clip/i.test(gap.text)),
  },
  {
    id: 'layout-fill',
    title: 'The plot fills its card',
    status: 'planned',
    size: 'M',
    problem: 'd3 fills the card it is given. Flint leaves room it does not use, or returns a drawing a few px larger than its canvas that the host scales down (401 × 410 for 467 × 400): the name gutter is kept when names move above their bars; the tick-label column is sized from the unformatted number; a map draws the world in a fixed box (673 of 930 px); columns stop at a bar-shape height; line plots narrow to about half the card. A size key starts at 0 when the data starts at 4.5, and a key inside the plot cannot pick its corner.',
    steps: [
      'Reclaim gutters a layout no longer uses (names above bars, suppressed axes).',
      'Measure tick labels as they will print (formatted, compacted).',
      'Maps take their height from their width; `legend.placement: "inside"` takes a corner, or the emptiest one.',
      'Size keys start at the data, not zero.',
    ],
    examples: [
      { app: 'quakes', case: 'map', best: true, caption: 'The world in a fixed box; a size key from 0 to 6.' },
      { app: 'netflix', case: 'scatter', best: true, caption: 'A 332 px plot where d3 draws 396: the y label column is sized from full numbers ("1,000,000,000") though it prints "1B".' },
    ],
    closes: about(['layout', 'maps'], null),
  },
  {
    id: 'forms',
    title: 'Chart forms d3 pages use',
    status: 'later',
    size: 'M',
    problem: 'Smaller forms that pages lean on: a bare bar spark (Flint\'s Sparkline draws lines only); a heatmap with marginal totals and a bold row; points with a translucent fill and a ring for crowded maps and scatters; facet headers with a name and a coloured value, panels in a stated order, grey context lines of every other panel behind each one, and a picked panel outlined.',
    steps: [
      'Sparkline: a bar form, and no axes or grid in any spark.',
      'Heatmap: row and column totals (`showTotals`), integer labels for counts.',
      'Point style: `geometry.point.fill: "translucent"` with a ring.',
      'Facets: rich headers, `sortOrder` on the facet channel, `context: "others"` behind each panel, updates that target a panel.',
    ],
    examples: [
      { app: 'sakila', case: 'sparks', caption: 'KPI sparks: Flint keeps axes and grid in 38 px.' },
      { app: 'sakila', case: 'films', best: true, caption: 'A heatmap with an "All" column: Flint has no marginal totals.' },
      { app: 'cpi', case: 'multiples', caption: 'Small multiples with the other items behind each panel.' },
    ],
    closes: (gap) => gap.area === 'marks' || (gap.area === 'composition' && !/two[- ]line/i.test(gap.text)),
  },
  {
    id: 'discoverability',
    title: 'Options that exist but were not found',
    status: 'next',
    size: 'S',
    problem: 'A quarter of the gaps close with an option Flint already has: `suppressWhenValuesPrinted`, `legend.placement: ["seriesEnd"]` with `endValue`, `includeZero_y: false`, `annotate-region`, `annotate-text`, `compileDefaults.baseLabelFontSize`, a map\'s `fit`. The hand-tuned apps were written with care and still missed them: the options are hard to find, and some are not listed by `list_chart_types`.',
    steps: [
      'List every chart property in the chart guide (`list_chart_types` misses `mapStyle`, `fit`, `projectionCenter`, the slope properties until now).',
      'Validator hints that name the option, e.g. for `legend.placement: ["seriesEnd"]`. (The index case needs none now: series that all start at 100 read as an `IndexNumber`, and the axis leaves zero.)',
      'Make the common ones defaults so they need not be found, where a default is safe for every house.',
    ],
    examples: [
      { app: 'stocks', case: 'indexed', best: true, caption: '`includeZero_y: false` and end labels with values, both existing options.' },
    ],
    closes: (gap) => gap.kind === 'knob',
  },
];

/** Changes on Data Formulator's side, where the gap is DF's use of Flint, not Flint. */
export const DF_SIDE: string[] = [
  '`focus` adds a note with the value on a bar that already prints it ("208" beside "208%", "4,175" twice): skip the note when the chart prints values.',
  'Point notes are hand-placed overlays (a black dot and a caption over the axis): use `annotate-text` with `anchor: "point"`, and `annotate-region` for bands, so Flint places them; move off the deprecated `set-annotation`.',
  '`focus` on a facet field is dropped (not a field the marks carry): outline the panel instead.',
  'Pass assembly `options` through (`canvasFit`), which several fixes above need.',
  'A reference line (an annotation with `y` and `text`) is drawn as an overlay rule with its caption inside the plot: send it as `annotate-reference`, so its label gets a gutter past the plot.',
];
