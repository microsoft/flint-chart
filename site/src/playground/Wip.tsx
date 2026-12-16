import { Link } from 'react-router-dom';
import { siteTheme } from '../shared/theme';
import { useScrollToAt } from './useScrollToAt';

// Work in progress, a day at a time: what changed, and the pages that show it. Newest day first.
// A link `to` is a playground route (`?at=` names a section on its page) or a full URL.

type Pointer = { label: string; to: string; note?: string };
type Status = 'open' | 'closed';
type Item = {
  id: string;
  date: string;
  status: Status;
  title: string;
  summary: string[];
  open?: string[];
  see: Pointer[];
  code?: string[];
};

const DF_CPI = 'http://localhost:5173/dev/samples?workspace=sample_cpi_report&file=household_prices.flint.app.jsx&height=2000';

const ITEMS: Item[] = [
  // --- Open / Pending ---
  {
    id: 'release-1.2.2',
    date: '2026-12-16',
    status: 'open',
    title: '1.2.2: Data Formulator layout fixes, regression sweep',
    summary: [
      'Rows never closer than a line of their names; minor overflow kept; small multiples keep every panel (36 / 12 rows) at the least panel size, x labels under each column’s last panel, a second header line where it pays; overflow warnings carry total, shown and needed; a colour key that restates a category axis is left out.',
      'Swept 13,680 gallery cases and 2,736 in Data Formulator’s 400×300 / 600×450 box against origin/dev, jitter seeded and SVG ids normalized: 11.7% and 13.8% change, no new errors. Three regressions found and fixed (BBC names held at the house size, Sparkline strips raised to 80 px, containment squeezing bars before moving keys); a rose keeps its key.',
    ],
    open: [
      'A faceted Bar Table coloured by its facet field now draws its key over the first panel’s header (1.2.1 dropped the colour silently).',
      'Economist grids draw 7–9 px past the canvas estimate (test tolerance 10).',
      'The interaction changes from #197 are marked Breaking: semver says 1.3.0.',
    ],
    see: [
      { label: 'Overflow: before and after', to: 'overflow-demo' },
      { label: 'DF layout gym', to: 'debug-gym' },
    ],
    code: [
      'packages/flint-js/tests/df-layout-cases.test.ts',
      'CHANGELOG.md (1.2.2)',
    ],
  },
  {
    id: 'theme-vocabulary',
    date: '2026-12-11',
    status: 'open',
    title: 'Theme vocabulary: Jonathan’s chart components vs Flint',
    summary: [
      'Jonathan’s inventory (chart-components.xlsx, 232 components in 14 groups) answered against Flint: 87 named in the theme, 23 partly, 33 named only per chart (chart spec, annotations, interactions), 30 drawn with no word for them, 59 missing. Each row gives the paths for his Color / Thickness / Size columns; the page downloads his sheet filled in as CSV.',
      'The other way: 45 Flint theme terms his list has no row for — mostly policy and roles (the presence ordinal, axes and grids by role, drop-when-redundant, role inks, label fit path, variants).',
      'Every term has a small patch drawing, the term itself in orange.',
    ],
    open: [
      'Missing clusters worth a decision: dual axes, minor ticks, axis break and arrow caps, legend background/border, canvas border and drop shadow, callout boxes and arrows (deliberately absent), forecast/estimated dashed segments, a house context grey.',
      'Share the filled sheet back with Jonathan.',
    ],
    see: [
      { label: 'Vocabulary: Jonathan vs Flint', to: 'theme-vocabulary' },
      { label: 'Flint-only terms', to: 'theme-vocabulary?at=flint-only' },
    ],
    code: [
      'site/src/playground/theme-vocabulary/vocabulary.ts (COMPONENTS, FLINT_ONLY, toCsv)',
      'site/src/playground/theme-vocabulary/glyphs.tsx',
    ],
  },
  {
    id: 'first-layout-search',
    date: '2026-12-03',
    status: 'open',
    title: 'First-layout search: measured furniture, the plot’s shape held, overflow in tiers, keys and axis titles',
    summary: [
      'The search measures the first layout’s furniture and lays the chart out again with it (P1), trying the fit, v1.1’s layout (T), a second round, and for small multiples a rewrap (W) and keys above (K); the best as shown is kept. Base 400×300 with five long key names: mean score 0.13 → 0.19, better in 7/15, worse in none; 1.5× canvas 0.32 → 0.34, 4/15 better, none worse.',
      'Plot shape: Flint infers no range. Every layout the search plans is held within 1.15× of the first layout’s, the base’s or the banked shape (`shapeHold`), shrinking only; the room freed is left unused. An author or theme may state `plotAspect: { min, max }`. The class-window model was tried and set aside (it ranked by fill and stretched plots into odd shapes); the figure on the architecture page shows the rule.',
      'Canvas fit: an overflow is priced in tiers — absorbed (within 5% and a tenth of the plot’s side: a little, no blame), held (steep to legibility, parts blamed on the side they overflow), illegible (3×). Backends keep their own judgment. A strip held by its height no longer blames side keys for width.',
      'Search: dropped panels cost (a grid capped at the rows its room holds); a panel under 60 px costs at once; keys re-measured where they end on another edge; room a layout’s own furniture leaves unused is given back once; the search stops early only within 1.2× of the first layout’s shape.',
      'Keys: beside a single plot a deep key rises into the band over the plot before running on below; in a row above or below the plot names flow into rows, one line each, and break only where lines show them whole (no “Manage… / professi…”).',
      'Axis titles a house omits: with a headline only the measure is named in the deck; without one its title lies flat above its ruler (line and bar charts lost it before); a deck never names axes by letter.',
    ],
    open: [
      'Layout cost, researched: on the gallery the search plans fewer layouts than v1.1 (1,978 vs 3,663 at 400 × 320, after the containment stops at a snug round: −30% for no change past 3 px); on the five-long-names page it still plans more (13.2 → 19.9), nearly all v1.1’s own containment on hard charts, where the quality gain is real (0.13 → 0.19). Next lever if needed: the containment’s per-side and keys-above searches (up to 25 layouts).',
      'Closed: Node measured text as Vega’s no-canvas estimate (0.8 em a character), 40% wider than the browser’s width table, so tests passed where the page regressed. `browser-widths.test.ts` lays the page’s charts out with the browser’s widths; it caught a layout keeping long names beside the plot (223 vs 258 px of plot), now weighed against the fit before the search stops.',
      'Stacked bars that lose height to a taller key are not held (bands at their first step); heatmaps have no free side. Accepted for now.',
      'The plot-shape lab still shows the set-aside window model; repurpose it to try `plotAspect` ranges, or retire it.',
      'The estimate of the x axis band under the plot runs ~10 px short (a side key rises a little where it need not); the plan’s side-key height runs 6–24 px over Vega’s.',
      'Re-check the 34 houses whose `axisTitles: omit` printed a rotated title or second deck (style-guide re-review) against today’s rule.',
    ],
    see: [
      { label: 'Layout: v1.1 vs latest', to: 'first-layout-budget', note: 'base and 1.5× canvas, scored as drawn' },
      { label: 'Aspect ratio', to: 'aspect-ratio', note: 'strips and tall cards, equalAxes' },
      { label: 'Diagrams · plot shape', to: 'illustrations/architecture' },
    ],
    code: [
      'packages/flint-js/src/core/plan.ts (searchLayout, settled, shapeHold, searchMultiples)',
      'packages/flint-js/src/core/layout-search.ts (scoreLayout, readsClean)',
      'packages/flint-js/src/core/plot-shape.ts',
      'packages/flint-js/src/core/canvas-fit.ts (overflow tiers)',
      'packages/flint-js/src/core/compute-layout.ts (stated shape and hold)',
      'packages/flint-js/src/core/legend-layout.ts (wrapLines whole, besideAbove)',
      'packages/flint-js/src/vegalite/key-layout.ts (placeBesideFromTop)',
      'packages/flint-js/src/core/title-plan.ts (settleDeckTitles)',
    ],
  },
  {
    id: 'key-placement',
    date: '2026-12-02',
    status: 'open',
    title: 'Key placement: leave a house’s edge when the plot gains, and fit the room it leaves',
    summary: [
      'Datawrapper lists only `top`. Five long names (unemployment by occupation, 600 × 450) wrapped into ~94px above the plot, and the fit took the height from the plot (333 × 228). Where none of the house’s edges holds the key and the box is known, the key now leaves for an edge that keeps the plot a fifth more room within the box (`DEPARTURE_GAIN`), noted `key-placement-departed`; else it keeps the house’s look.',
      'In the browser that departure was undone: the right key ran the drawing 17px past the canvas, and the contain search laid out for smaller rooms that did not shrink a base narrower than the canvas (400 < 579…474), so it fell back to a top key. A room now gives up its shortfall from the base too, and a round within the canvas beats one past it. The key stays right; the plot is 357 × 318.',
      'Key size estimates checked against Vega’s drawn keys: within a few px across, height over-estimated by up to ~24px for 8 entries, never under.',
      'Faceted keys start at the drawing’s edge, above the first panel’s header, as single views do (a few px inside: Vega pushes a facet’s shared y axis past what panels draw left of the plot).',
    ],
    open: [
      'The plan’s key height runs 6–24px over Vega’s for tall side keys: small, but it pushes some drawings a few px past their canvas.',
      'Row facets keep Vega’s key place.',
    ],
    see: [{ label: 'Key placement lab', to: 'key-placement', note: 'drag the canvas; set entries, name length, theme and house edges; planned vs drawn key' }],
    code: ['packages/flint-js/src/core/legend-layout.ts (DEPARTURE_GAIN, plotLeft)', 'packages/flint-js/src/core/plan.ts (withTreatment givenUp, containInCanvas better)', 'packages/flint-js/src/vegalite/key-layout.ts (facetHeaderDepth)', 'site/src/playground/KeyPlacementLab.tsx', 'packages/flint-js/tests/key-preferences.test.ts', 'packages/flint-js/tests/canvas-contain.test.ts'],
  },
  {
    id: 'scatter-crowding-ends',
    date: '2026-12-02',
    status: 'closed',
    title: 'Scatter: a Regression’s dense dots fade; gridded axes end on the data’s gridline',
    summary: [
      'A Regression’s dots never faded: crowding skipped any chart with a line, meant for lines’ own vertex dots. A fitted trend joins no dots, so the cloud is weighed as a scatter’s (0.65 under every house tried).',
      'Datawrapper, Pop and De Stijl ran a scatter’s x axis to 120 for data ending at 100: the ruler cleared a dot’s radius past the data and the open end added another. The open end’s sliver alone clears a dot on the last gridline, so the axis ends on 100.',
      'Landing “Climate phases” had shrunk to a wide, short plot (456 × 223) since canvas contain (11-01): its 640 × 360 canvas is short for a headline, deck and key row. The readout canvas is now 640 × 480 (plot 523 × 341).',
    ],
    open: [
      'A first layout budgets a fixed 50 × 40px (`facetFixedPadding`) for what stands around the plot; all 27 swept themed first layouts run past their canvas. Probing once and re-laying with the measured parts brings 12–24/27 within it in one more layout (parts move 0–4px on average). Left open: the fit’s estimate is off by 2–16px per part in both directions, and a probe that fits no longer explores key arrangements (plot 3–15% smaller with long names; edge picked by area matches the best only 15–74% of the time).',
    ],
    see: [{ label: 'Gridline rounding', to: 'gridline-rounding' }, { label: 'Layout: v1.1 vs latest', to: 'first-layout-budget', note: 'the first-layout search, scored against v1.1 at base and 1.5× canvas' }, { label: 'Debug gym · furniture calibration', to: 'debug-gym?at=furniture-calibration', note: 'estimate vs drawn, per side, 324 charts' }],
    code: ['packages/flint-js/src/core/plan.ts (planCrowding, measureRulers)', 'packages/flint-js/tests/dense-marks.test.ts'],
  },
  {
    id: 'left-edges',
    date: '2026-12-01',
    status: 'open',
    title: 'Left edges above the plot: headline, deck and key row',
    summary: [
      'The title block stands on the drawing’s edge (`titleBlock.frame: content`) or the plot’s; a row of keys always starts at the plot. So they part by the y labels’ gutter: 24–35px under short ticks, 50–87px under long ones.',
      'Under long names down y, a key row wider than the plot slides left to stay within the drawing and rests on neither edge. Under `frame: plot`, a wide row slides back left of the headline.',
      'Decided from practice (~16 houses start keys at the title edge, ~6 at plot-left): the key row starts at the headline’s edge, `legend.frame` defaulting to `titleBlock.frame`. A top row is placed from the drawing edge (`orient: none`) at the depth Vega draws it: swatch stroke, label baseline and wrapped rows as Vega bounds them. It now stands within 0–3px of where Vega stands a top row (it was up to 45px into the plot for outlined or thick swatches).',
    ],
    open: [
      'Fonts outside Flint’s width table (Inter, NZZ Sans, Comic Sans) make the gutter estimate 3–16px short, so the row misses the headline edge by that much.',
      'Keys below the plot still start at the plot: their place depends on a plot height Vega settles at render time.',
    ],
    see: [{ label: 'Titles · left edges', to: 'titles?tab=edges' }, { label: 'Theme improvement · keys', to: 'theme-improvement?topic=keys' }],
    code: ['site/src/playground/TitleEdgesLab.tsx', 'packages/flint-js/src/core/legend-layout.ts (anchorOf)', 'packages/flint-js/src/vegalite/key-layout.ts (placeFromDrawingEdge, drawnKeyDepth)', 'packages/flint-js/tests/key-from-drawing-edge.test.ts', 'packages/flint-js/src/vegalite/theme.ts (title frame)'],
  },
  {
    id: 'style-guide-rereview',
    date: '2026-12-01',
    status: 'open',
    title: 'Style guides re-reviewed: 69 houses against their guides, with today’s Flint',
    summary: [
      'Every house drawn again and set beside its guide and reference charts: 599 earlier gaps re-checked (116 closed, 170 improved, 293 open, 19 regressed), 360 new gaps named, 472 missing ThemeSpec words gathered. Mean likeness 3.1 of 5.',
      'The page now reads the review: a verdict and likeness under each house, small issues under each gallery chart, then new gaps, missing words and the earlier gaps with their status; the index adds regressions, vocabulary, new gaps by issue and small issues by chart across houses.',
      'Fixed on the way: a pie with more slices than the house has inks and `arc.order: largestFirst` drew no slices (its order read the folded key off the raw table).',
      'Theme improvement is rebuilt from these findings: a cover (next up across topics, then ten topics) and one page per topic. Each of 108 improvement candidates sets Flint’s issue chart beside a hand-drawn D3 reference of what the guide asks, then the problem and a proposal; resolved stages sit at the bottom with their before and after.',
    ],
    open: [
      'Values refused where the house keeps its axis (`dataLabels.show: always / whenTheyFit`): most of the 19 regressions (Cato, Gov Canada, Sprout, MetLife, Sonos, Baltimore, Human Managed). By design since 11-30 (a house prints values by habit only where it drops the axis for them); revisit for guides that print values beside a kept axis.',
      '`axisTitles: omit` still prints the measure as a rotated title or a second deck (34 houses); 100%-stacked area keeps "TWh" over a 0–100% ruler (39 houses).',
      'Headlines wrap at the plot width, orphaning words (31 houses).',
    ],
    see: [
      { label: 'Style guides · re-review', to: 'new-theme-test', note: 'overview on the index, per house on each page' },
      { label: 'Theme improvement', to: 'theme-improvement', note: 'cover with next up, then one page per topic: issue chart · D3 reference · text' },
    ],
    code: ['site/src/playground/new-theme-test/review.tsx', 'site/src/playground/new-theme-test/reviews/', 'packages/flint-js/src/vegalite/theme.ts (applyArcRules)'],
  },
  {
    id: 'estimate',
    date: '2026-11-27',
    status: 'open',
    title: 'Layout estimate: the first layout holds (single pass)',
    summary: [
      'The canvas fit estimates the drawing nearer what Vega draws, so its first layout holds without a refit.',
      'It counts the line a house moves an axis title to above the plot (Datawrapper, NYT, Economist, Apple, BBC), pads an unthemed chart as the renderer does, and measures labels of counts, densities, fitted lines and weekdays.',
      'Tight canvas, across the gallery: mean height miss 21 px → 5 px; charts wrongly judged to fit 181 → 109.',
      'The shape check counts only furniture pushing the drawing further from its box’s shape; “shown smaller” alone no longer asks for a rescue.',
    ],
    open: [
      '109 tight-canvas gallery cases still misjudged to fit (down from 181).',
    ],
    see: [
      { label: 'Estimate audit · tight canvas', to: 'estimate-audit?canvas=base', note: '400 × 320 base' },
      { label: 'Estimate audit · default canvas', to: 'estimate-audit' },
      { label: 'Debug gym · shrink trigger', to: 'debug-gym?at=shrink-trigger' },
    ],
    code: ['packages/flint-js/src/core/canvas-fit.ts', 'packages/flint-js/src/core/furniture-reserve.ts', 'packages/flint-js/tests/canvas-fit.test.ts', 'packages/flint-js/tests/radar-keys.test.ts'],
  },

  // --- Closed / Landed ---
  {
    id: 'theme-gap-fixes',
    date: '2026-12-01',
    status: 'closed',
    title: 'Theme gaps: grid ink, time axes, dots, washes, stack order, totals',
    summary: [
      'Grid ink: a declared structure ink already as light as its presence is drawn as declared, not dimmed again (sampled `quiet` grids such as Polaris, HDX and RSS now draw their own grey). A darker ink is pulled back no further than the presence asks.',
      'Header: a flat y title’s line was bought twice (from the plot and as top padding), leaving its height blank over the headline (Economist). Drawn height now matches the plan.',
      'Time axes: days step at the cadence itself where no month start follows (1, 8, 15, 22, 29). Below the hour an axis tells the time one way (9:45, 10:00, 12:00 PM, context “9:30 AM”), never mixing “10 AM” or a 24-hour context. The date is never lost: it comes first, or stacks.',
      'Dots: a hollow ring keeps a line’s contrast floor; `geometry.point.vertexFill` fills line vertices apart from scatter dots (Elastic); `fill: "tint"` with `fillOpacity` draws a pale fill under a series ring (Carbon, Kraft Heinz).',
      'Line wash: drawn under at most two lines; Apple washes only a single series (variant).',
      '`marks.stackOrder` (`firstAtBase` default, `firstOnTop`, `largestAtBase`): one order on bars, value labels and band labels; a key read down beside a vertical stack lists the segments as they stand. Spectrum `firstOnTop`, RADx-UP `largestAtBase`. Chart and theme skills say how to choose the base series.',
      'Totals: a top key clears totals standing past a pinned top (shares held to 100); totals that print the same on every stack are not printed.',
      'Dev nav: a menu split into topics opens as columns.',
    ],
    open: [
      'Material, CMU and Catalyst state `hairline` grids, a level fainter than their sampled grey (~1.10 vs 1.20 contrast).',
      'Stacked areas past the palette share the overflow ink (DHL); left to the author by choice.',
      '`stackOrder`, `vertexFill` and `tint` are Vega-Lite only.',
    ],
    see: [
      { label: 'Theme improvement', to: 'theme-improvement', note: 'colour, marks, rulers, keys and values topics' },
    ],
    code: [
      'packages/flint-js/src/core/theme/presence.ts (resolvePresenceInk)',
      'packages/flint-js/src/core/temporal-ticks.ts',
      'packages/flint-js/src/vegalite/stack-order.ts',
      'packages/flint-js/src/vegalite/theme.ts (applyVisibleInks, applyDotTint, applyGradientFills)',
      'packages/flint-js/src/core/plan.ts (totalsPastTop)',
      'packages/flint-js/src/core/value-label-plan.ts',
    ],
  },
  {
    id: 'key-placement-allowed',
    date: '2026-12-01',
    status: 'closed',
    title: 'Key placement: the edges a house lists are the ones it allows',
    summary: [
      '`legend.placement` was a soft preference: an unlisted edge cost only 0.75, and a key that fit beside the plot also ruled out a taller row at the house’s own edge. So WWF’s bottom key, Urban’s top key and most gapminder size keys went to the right.',
      'Layout: a key stands only at the listed edges (as grounded for the chart, a theme variant included) while one holds it. That means a row, or a second row, above or below; or a column the house asked for, which may turn into a row at its edge. Otherwise it goes elsewhere and the plan notes it on `legend.placement`.',
      'Canvas fit: in-house mends first (keys in a row, a smaller title, a smaller plot, whose result must keep the keys on the house’s edges). Keys go elsewhere only where staying would show the chart below the legibility floor (75%), and it is noted. “Keys in a row” now lays a single key’s own entries in a row.',
      'Sweep, 69 houses × 5 keyed gallery charts: keys off the house’s edges 61 → 8, each noted and each where staying could not be read. The 56 charts that changed are shown at 81% on average (was 90%), none below 75%.',
    ],
    see: [{ label: 'Theme improvement · keys', to: 'theme-improvement?topic=keys' }],
    code: ['packages/flint-js/src/core/legend-layout.ts (allowed edges, column turned to a row)', 'packages/flint-js/src/core/plan.ts (fitToCanvas house edges, houseKeyEdges, moveKeys row)', 'packages/flint-js/tests/key-preferences.test.ts', 'packages/flint-js/tests/canvas-fit.test.ts'],
  },
  {
    id: 'zero-inside',
    date: '2026-12-01',
    status: 'closed',
    title: 'Zero inside the plot: the theme decides how an arbitrary zero is drawn',
    summary: [
      'Two questions kept apart. Domain: must the axis stretch to include zero (`zeroBaseline`)? Display: once zero is on screen, how is it drawn? A zero that matters (bars, areas, a meaningful or contextual measure) stays the base.',
      'Research across guides and tools (study table): a documented zero emphasis is the common written rule (ONS, BBC, OWID, Economist, WHO; Datawrapper’s own °C charts). The L frame comes from theme defaults (Urban, Elastic, Vega-Lite); no highlight comes from Polaris and Chart.js v3.',
      'Flint now reads an arbitrary in-range zero (°C) off the house’s words. A stated `grid.zero` highlights it; otherwise it takes no baseline, and `floating` keeps the house’s axis lines at the floor (an L) or leaves the grid. The theme pass gets each field’s zero class from assemble.',
      'Word fixes: Datawrapper states its dark line as `grid.zero` (it was a zero line stated as `baseline`); Urban states `floating: keep`. A plain scatter’s horizontal measure now takes the house’s zero rule too.',
      'Also fixed: names set above their bars again take away the rule up the zero line where the house runs gridlines into the label gutter (the rule had gained `y` by value).',
    ],
    open: ['Visa: bars rule zero, lines draw an L. No word says a choice that depends on chart type.'],
    see: [{ label: 'Gridline lab · zero inside', to: 'gridline-rounding?at=zero-arbitrary' }],
    code: ['packages/flint-js/src/vegalite/theme.ts (applyBaseline, placeRowNamesAbove)', 'packages/flint-js/src/vegalite/assemble.ts (zeroClasses)', 'packages/flint-js/src/core/theme/ground.ts (zeroRule on a scatter’s x)', 'packages/flint-js/src/core/theme/presets/datawrapper.ts', 'packages/flint-js/tests/theme-baseline.test.ts', 'packages/flint-js/tests/row-names-above.test.ts', 'site/src/playground/ZeroInsideStudy.tsx'],
  },
  {
    id: 'axis-ends',
    date: '2026-12-01',
    status: 'closed',
    title: 'Axis ends: closed ends sit flush, open ends stay a little open, one rule at zero',
    summary: [
      'The plan decides each end of a scatter’s gridded axis once: a closed end (zero, a semantic bound) sits on the plot edge; the open end runs a dot’s radius past its last gridline (`AxisRuler.scale`), as Datawrapper leaves the top and right of a scatter open. Bars and lines end on their gridline.',
      'At zero the rule the marks stand on is one line: a baseline or house zero rule runs on into the label gutter with the gridlines’ stubs, and the gridline and grey stub under it give way (they sat half a pixel off). Where the axis line is the baseline, the stub takes its ink.',
      'A baseline is never fainter than the grid it covers: Power BI’s quiet axis ink on its dark ground read as a gap in the 0 gridline; it now takes a step past the grid.',
      'On a tight canvas, contain tries keys in a row above the plot before conceding to the host’s scaling.',
    ],
    see: [{ label: 'Debug gym · tight canvas', to: 'debug-gym?at=contain-floor' }],
    code: ['packages/flint-js/src/core/ruler.ts (openRulerEnd)', 'packages/flint-js/src/core/plan.ts', 'packages/flint-js/src/vegalite/theme.ts (applyBaseline, closeStubAtZero)', 'packages/flint-js/src/core/theme/ground.ts', 'packages/flint-js/tests/theme-baseline.test.ts'],
  },
  {
    id: 'color-audit',
    date: '2026-11-30',
    status: 'closed',
    title: 'Colour decisions: cyclic scales, perceptual seed dedup, and asymmetric diverging clips',
    summary: [
      'Audited Flint’s colour prompt and compiler against chart-color-audit and added a Layout → Colour audit comparison page (implemented cases on top, reference cases below).',
      'Cyclic scales: discrete cyclic types (Direction, Month, Quarter, Week, Day, Hour) auto-use the editorial horizon loop over a half-open [0, 1) period at canonical wheel phase when the cycle wraps (≥ 4 values, max gap < 50%), falling back to categorical on incomplete arcs (e.g. N & W only, Jan–Mar, W1–W4). Agents can customize continuous/stepped cyclic ramps via scheme (horizon, wheel, twilight, twilightshifted, romao) + domain + bins, preserved under themes and documented in SKILL.md.',
      'Seed-colour deduplication: locking a category ink via colors skips palette entries within OKLab ΔE < 0.12 (both unthemed and themed), preventing near-duplicate collisions like #1f77b4 vs. #4c78a8.',
      'Asymmetric continuous diverging: scales with shorterArm / longerArm < 0.75 clip to nearest outward stops anchored on the pivot via scheme.extent / sliced stops, labelling [lo, mid, hi] (−10 · 0 · 50 on −0.9…49) with authentic symmetric colour strength.',
      'Parked for reference on the page: ordered discrete labels, multi-sequential, light-canvas null cells, grouped qualitative, and context-preserving highlight.',
    ],
    see: [
      { label: 'Colour audit', to: 'color-audit', note: 'implemented cases on top, reference cases below' },
    ],
    code: [
      'packages/flint-js/src/core/cyclic-schemes.ts',
      'packages/flint-js/src/core/value-colors.ts',
      'packages/flint-js/src/vegalite/color-classes.ts',
      'packages/flint-js/tests/cyclic-colors.test.ts',
      'site/src/playground/ColorAuditLab.tsx',
    ],
  },
  {
    id: 'value-stops',
    date: '2026-11-30',
    status: 'closed',
    title: 'Value stops: axes, size keys and colour keys side by side',
    summary: [
      'A size key reads the marks as a ruler over them would, though sizing stays from zero: its ends are the guides at or just past the data (quakes 4.5–7.7 key 4 · 6 · 8, not 1 · 2.5 · 5 or 3 · 5 · 7), each about the size of the mark it stands for; 4.5–4.9 keys its own ends, not Vega’s 0 · 1 · 2 · 3 · 4.',
      'A new lab lists, for ten data ranges, the stops each surface draws (scatter axis, bar value axis, size key, colour key) beside d3’s, and which side picks them.',
      'A colour key now takes the same rules: a ramp labels a ruler’s round values inside its span (one per 40 px, stepping down a 1-2-5 rung on short bars like NYT’s 86 px gradient so 1M–917M compacts to 200M · 400M · 600M · 800M), and a ramp’s and a stepped key’s numbers compact as the axes do with exact decimals (0.2, not 0.20).',
    ],
    see: [{ label: 'Value stops: axes and keys', to: 'value-stops' }],
    code: ['packages/flint-js/src/core/legend-plan.ts', 'packages/flint-js/tests/size-key-samples.test.ts', 'site/src/playground/ValueStopsLab.tsx'],
  },
  {
    id: 'ruler',
    date: '2026-11-27',
    status: 'closed',
    title: 'Measure ruler: ends on a labelled guide; more guides only where few leave the plot empty',
    summary: [
      'The theme’s spacing sets the step (1, 2 or 5). Each free end is the first guide at or past the data: data may reach a guide, never pass it. No peeks, no unlabelled ends.',
      'With ≤ 5 intervals leaving > 1/5 of the plot empty, a finer 1/2/5 step adds guides (least empty, giving back ≥ 1/3 of it, guides ≥ half the spacing apart).',
      'Research: ONS “extend to the next gridline… unless it would significantly reduce the size of the data”; no guide uses half or unlabelled gridlines.',
    ],
    see: [
      { label: 'Gridline rounding lab', to: 'gridline-rounding', note: 'one two-thumb value range, size sliders, each chart’s axis range, step and empty share' },
      { label: 'Layout plan · rounding and gridlines', to: 'layout-plan?at=gridline-rounding' },
      { label: 'Debug gym · CPI-style facet axes', to: 'debug-gym?at=facet-axis-labels' },
      { label: 'Data Formulator · CPI report', to: DF_CPI, note: 'real app, :5173' },
    ],
    code: ['packages/flint-js/src/core/ruler.ts', 'packages/flint-js/tests/measure-ruler.test.ts'],
  },
  {
    id: 'keys',
    date: '2026-11-27',
    status: 'closed',
    title: 'Key placement follows the box',
    summary: [
      'A key that would push a full-width plot past its canvas stands in rows above or below, past two lines if the height allows.',
      'Each key row is as tall as its own longest name; one wrapped name no longer doubles every row.',
    ],
    see: [
      { label: 'Debug gym · stacked key of eleven names', to: 'debug-gym?at=stacked-key' },
      { label: 'Legend lab', to: 'legend' },
    ],
    code: ['packages/flint-js/src/core/legend-layout.ts', 'packages/flint-js/src/vegalite/key-layout.ts', 'packages/flint-js/tests/theme-legend-rows.test.ts'],
  },
  {
    id: 'value-labels',
    date: '2026-11-27',
    status: 'closed',
    title: 'Value labels or value axis, not both',
    summary: [
      'A theme prints values by habit only where it drops its value axis, or where there is none (pie ≤ 5 slices, cells coloured by the measure).',
      'With the axis dropped, a stack labels every segment and prints totals past each end, or keeps the axis when a segment is too thin.',
      'A zero bar prints its label past its end. A chart’s labels share one precision (16.0% beside 18.3%).',
    ],
    see: [
      { label: 'Style guides', to: 'new-theme-test', note: 'compare Datawrapper with Economist / Swiss' },
      { label: 'Theme lab', to: 'theme-labs' },
    ],
    code: ['packages/flint-js/src/core/theme/ground.ts', 'packages/flint-js/src/core/value-label-plan.ts', 'packages/flint-js/src/core/theme/value-label-format.ts', 'packages/flint-js/tests/value-labels.test.ts'],
  },
  {
    id: 'axis-titles',
    date: '2026-11-27',
    status: 'closed',
    title: 'Axis titles into the subtitle (axisTitles: "omit")',
    summary: [
      'An authored subtitle stands as written; a drawn axis keeps its title; an axis replaced by values adds only its unit.',
      'With no subtitle, the measure’s title becomes it; a column-name or overlong title stays on the axis.',
    ],
    see: [{ label: 'Titles', to: 'titles' }],
    code: ['packages/flint-js/src/core/title-plan.ts', 'packages/flint-js/tests/theme-titles.test.ts'],
  },
  {
    id: 'fixes',
    date: '2026-11-27',
    status: 'closed',
    title: 'Smaller fixes',
    summary: [
      'Facet date axes: labels survive dates passed as strings, unused slots get no labels, start and end dates kept.',
      'Names above bars (labels.rowNames) add their line to each band instead of doubling it.',
      'An ordinal-coloured stack stacks in the series’ order, not alphabetically.',
    ],
    see: [
      { label: 'Debug gym · facet axes', to: 'debug-gym?at=facet-axis-labels' },
      { label: 'Names above bars', to: 'row-names' },
    ],
    code: ['packages/flint-js/src/vegalite/templates/utils.ts', 'packages/flint-js/tests/row-names-above.test.ts', 'packages/flint-js/tests/band-order-layers.test.ts'],
  },
  {
    id: 'new-pages',
    date: '2026-11-27',
    status: 'closed',
    title: 'New pages',
    summary: ['A catalogue of gaps between the apps’ d3 charts and Flint, by area.'],
    see: [
      { label: 'App charts: d3 vs Flint', to: 'd3-vs-flint' },
      { label: 'Estimate audit', to: 'estimate-audit' },
      { label: 'Gridline rounding', to: 'gridline-rounding' },
    ],
  },
];

const SECTIONS: { id: Status; heading: string; note: string }[] = [
  { id: 'open', heading: 'Pending / Open', note: 'Items with open follow-ups or failing tests.' },
  { id: 'closed', heading: 'Closed / Landed', note: 'Completed work, newest first.' },
];

const anchor = (date: string, id?: string) => (id ? `${date}-${id}` : date);

function PointerLink({ pointer }: { pointer: Pointer }) {
  const style = { color: siteTheme.accent };
  const link = /^https?:/.test(pointer.to)
    ? <a href={pointer.to} target="_blank" rel="noreferrer" style={style}>{pointer.label} ↗</a>
    : <Link to={`../${pointer.to}`} relative="path" style={style}>{pointer.label}</Link>;
  return (
    <li>
      {link}
      {pointer.note && <span style={{ color: siteTheme.textMuted }}> · {pointer.note}</span>}
    </li>
  );
}

function StatusTag({ status }: { status: Status }) {
  const open = status === 'open';
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 500,
        padding: '1px 6px',
        borderRadius: 4,
        border: `1px solid ${open ? 'rgba(154, 91, 0, 0.3)' : 'rgba(19, 115, 51, 0.25)'}`,
        color: open ? '#9a5b00' : '#137333',
        background: '#fff',
      }}
    >
      {open ? 'pending' : 'closed'}
    </span>
  );
}

export function Wip() {
  useScrollToAt();
  return (
    <div className="dev-page" style={{ gap: 24 }}>
      <header className="dev-page-heading">
        <h1>WIP</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: siteTheme.textMuted }}>
          Work in progress grouped by status (pending first, then closed newest-first), with pointers to the pages that show each piece.
        </p>
      </header>

      <nav aria-label="Index" style={{ width: 'min(100%, 960px)', fontSize: 13, border: `1px solid ${siteTheme.border}`, borderRadius: 6, padding: '10px 14px', background: '#fff' }}>
        <strong>Index</strong>
        {SECTIONS.map((sec) => {
          const items = ITEMS.filter((item) => item.status === sec.id);
          return (
            <div key={sec.id} style={{ marginTop: 8 }}>
              <Link to={`?at=section-${sec.id}`} style={{ color: siteTheme.text, fontWeight: 600 }}>
                {sec.heading} ({items.length})
              </Link>
              <ol style={{ margin: '4px 0 0', paddingLeft: 22 }}>
                {items.map((item) => (
                  <li key={item.id}>
                    <Link to={`?at=${anchor(item.date, item.id)}`} style={{ color: siteTheme.accent }}>{item.title}</Link>
                    <span style={{ color: siteTheme.textMuted }}> · {item.date}</span>
                  </li>
                ))}
              </ol>
            </div>
          );
        })}
      </nav>

      {SECTIONS.map((sec) => {
        const items = ITEMS.filter((item) => item.status === sec.id);
        return (
          <section key={sec.id} id={`section-${sec.id}`} style={{ width: 'min(100%, 960px)', display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ borderBottom: `1px solid ${siteTheme.border}`, paddingBottom: 6 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>
                {sec.heading} <span style={{ fontSize: 13, fontWeight: 400, color: siteTheme.textMuted }}>({items.length})</span>
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: 12.5, color: siteTheme.textMuted }}>{sec.note}</p>
            </div>
            {items.map((item, i) => (
              <article key={item.id} id={anchor(item.date, item.id)} style={{ fontSize: 13, lineHeight: 1.5, paddingBottom: 12, borderBottom: i < items.length - 1 ? '1px solid rgba(0,0,0,0.06)' : undefined }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <h3 style={{ margin: 0, fontSize: 15 }}>{i + 1}. {item.title}</h3>
                  <StatusTag status={item.status} />
                  <span style={{ fontSize: 12, color: siteTheme.textMuted }}>{item.date}</span>
                </div>
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {item.summary.map((line) => <li key={line}>{line}</li>)}
                </ul>
                {item.open && item.open.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <div style={{ fontWeight: 600, color: '#9a5b00' }}>Open</div>
                    <ul style={{ margin: 0, paddingLeft: 20, color: '#5c3b00' }}>
                      {item.open.map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  </div>
                )}
                <div style={{ display: 'grid', gridTemplateColumns: item.code ? '1fr 1fr' : '1fr', gap: 16, marginTop: 6 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>See</div>
                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                      {item.see.map((p) => <PointerLink key={p.to + p.label} pointer={p} />)}
                    </ul>
                  </div>
                  {item.code && (
                    <div>
                      <div style={{ fontWeight: 600 }}>Code</div>
                      <ul style={{ margin: 0, paddingLeft: 20 }}>
                        {item.code.map((path) => <li key={path}><code style={{ fontSize: 12 }}>{path}</code></li>)}
                      </ul>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </section>
        );
      })}
    </div>
  );
}
