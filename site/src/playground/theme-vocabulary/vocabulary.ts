/**
 * Jonathan's chart-component inventory (chart-components.xlsx, 2026-12), each row answered against
 * Flint's vocabulary: whether Flint names it, and if so which paths set its colour, thickness and
 * size (his three empty columns). Paths are ThemeSpec paths unless they start with `chart_spec.`,
 * `chartProperties.`, an interaction `op:` or an interaction preset.
 */

/**
 * - `house`: the theme spec names it.
 * - `partial`: the theme touches it (a presence, a policy) but not all of it.
 * - `chart`: Flint names it, but per chart (chart spec, annotation or interaction), not in the theme.
 * - `engine`: Flint draws or decides it, with no word for it in any spec.
 * - `missing`: no Flint vocabulary, and Flint does not draw it.
 */
export type Coverage = 'house' | 'partial' | 'chart' | 'engine' | 'missing';
export type Visibility = 'Visible' | 'Invisible';

export interface Component {
  id: number;
  category: string;
  component: string;
  visibility: Visibility;
  coverage: Coverage;
  /** The Flint paths that name it. */
  flint: string[];
  color?: string;
  thickness?: string;
  size?: string;
  note?: string;
  glyph: string;
}

type Knobs = [color: string, thickness: string, size: string];
type Row = [component: string, visible: 0 | 1, coverage: Coverage, flint: string[], knobs: Knobs | null, note: string, glyph: string];

const V = 1;
const I = 0;

const GROUPS: [string, Row[]][] = [
  ['Overall container', [
    ['Chart canvas / figure / SVG root', V, 'house', ['compileDefaults.canvasSize', 'compileDefaults.baseSize'], ['', '', 'compileDefaults.canvasSize'], 'The canvas is the box the chart is fitted into; the base is the size it is designed at.', 'canvas'],
    ['Chart background (fill)', V, 'house', ['ink.surface.canvas', 'ink.surface.source'], ['ink.surface.canvas', '', ''], '`source: host` lets the page’s own background show through.', 'canvasFill'],
    ['Chart border / outline', V, 'missing', [], null, '`structure.frame` rules the plot, not the canvas.', 'canvasBorder'],
    ['Chart margins / padding', I, 'partial', ['layout.density'], ['', '', 'layout.density'], 'Three steps (compact, normal, airy), not px.', 'margins'],
    ['Chart drop shadow', V, 'missing', [], null, '', 'dropShadow'],
    ['Chart-level clip path', I, 'engine', [], null, 'The layout keeps marks inside the viewport; nothing to style.', 'clip'],
  ]],
  ['Titles and text blocks', [
    ['Chart title', V, 'house', ['type.headline', 'layout.titleBlock', 'chart_spec.title'], ['type.headline.color', '', 'type.headline.size'], 'Anchor, position, frame and the gap below are `layout.titleBlock`.', 'title'],
    ['Subtitle', V, 'house', ['type.deck', 'layout.titleBlock.deckGap', 'chart_spec.subtitle'], ['type.deck.color', '', 'type.deck.size'], 'Flint calls it the deck.', 'subtitle'],
    ['Kicker / eyebrow / overline', V, 'house', ['type.kicker', 'chart_spec.label'], ['type.kicker.color', '', 'type.kicker.size'], 'Also a figure label (“FIGURE 2”).', 'kicker'],
    ['Description / lede / summary text', V, 'missing', [], null, 'One deck only; a lede has no slot of its own.', 'lede'],
    ['Takeaway / headline callout', V, 'chart', ['chart_spec.title'], null, 'Flint reads the headline as the takeaway (an action title); there is no separate callout box.', 'takeaway'],
    ['Caption', V, 'partial', ['layout.titleBlock.position: bottom', 'annotation.statistics.placement: caption'], null, 'The title block can move below the chart as a caption.', 'caption'],
    ['Footnote(s)', V, 'partial', ['type.footnote'], ['type.footnote.color', '', 'type.footnote.size'], 'A type role, used by the source line; no footnote text of its own.', 'footnote'],
    ['Note text', V, 'missing', [], null, 'Flint’s notes are annotations on the plot; there is no “Note:” line under the chart.', 'note'],
    ['Source line', V, 'house', ['source.*', 'type.footnote', 'chart_spec.source'], ['type.footnote.color', 'source.rule.width', 'type.footnote.size'], 'Lead-in, alignment, frame, a rule above it, the gap.', 'source'],
    ['Credit / byline', V, 'house', ['source.credit'], null, 'Inline after the source, at the other end, or on the next line; may be a logo.', 'credit'],
    ['Author name', V, 'partial', ['source.credit.text'], null, 'Only as the house’s fixed credit text.', 'author'],
    ['Date / "as of" stamp', V, 'missing', [], null, '', 'date'],
    ['Logo / brand mark', V, 'house', ['furniture[kind: image]', 'source.credit.image'], ['', '', 'furniture.width / height'], 'In the header (above or beside the title) or in the footer.', 'logo'],
    ['Watermark', V, 'missing', [], null, '', 'watermark'],
    ['Alt text', I, 'partial', ['furniture.alt'], null, 'Logos carry alt text; the chart itself has none in the spec.', 'alt'],
  ]],
  ['Plot area', [
    ['Plot area (data region)', V, 'house', ['compileDefaults.plotAspect'], ['', '', 'compileDefaults.plotAspect'], 'Its size is the layout’s; a house (or chart) states only the aspect bounds.', 'plotArea'],
    ['Plot area background (fill)', V, 'house', ['ink.surface.plot'], ['ink.surface.plot', '', ''], '', 'plotFill'],
    ['Plot area border', V, 'house', ['structure.frame', 'ink.structure.frame'], ['ink.structure.frame', 'structure.frame.weight', ''], 'A presence, or with its own weight, dash and ink.', 'plotBorder'],
    ['Plot area clip path', I, 'engine', [], null, '', 'plotClip'],
    ['Inner plot padding', I, 'engine', [], null, 'Scale padding is chosen by the layout.', 'innerPad'],
    ['Bands / alternating-stripe backgrounds', V, 'missing', [], null, '', 'stripes'],
    ['Panel (in small multiples / facets)', V, 'house', ['facets.*'], null, 'Spacing, preferred columns, shared scale, axis repetition.', 'panels'],
    ['Panel background', V, 'house', ['ink.surface.panel'], ['ink.surface.panel', '', ''], '', 'panelFill'],
    ['Panel border', V, 'partial', ['facets.panelFrame'], null, 'A presence only; weight and ink follow the frame.', 'panelBorder'],
    ['Panel title / strip label', V, 'house', ['facets.header'], null, 'Presence, `flushLabel` or `boxedLabel`, and whether the field name is shown.', 'panelTitle'],
    ['Panel strip background', V, 'partial', ['facets.header.style: boxedLabel'], null, 'Boxed or not; no colour of its own.', 'panelStrip'],
    ['Panel spacing (gutter)', I, 'house', ['facets.spacing'], ['', '', 'facets.spacing'], 'Three steps, not px.', 'panelGutter'],
  ]],
  ['X-axis', [
    ['X-axis line (spine / baseline)', V, 'house', ['structure.axis.x.line', 'structure.axis.{categorical|measure}.line'], ['structure.axis.x.color', 'structure.axis.x.lineWeight', ''], 'Flint styles axes by role (categorical, measure) and may override by side (x, y).', 'xLine'],
    ['X-axis major tick marks', V, 'house', ['structure.axis.x.ticks', 'tickLength', 'tickDirection'], ['structure.axis.x.color', '', 'structure.axis.x.tickLength'], 'Tick weight follows the line.', 'xTicks'],
    ['X-axis minor tick marks', V, 'missing', [], null, 'Minor grid exists, minor ticks do not.', 'xMinor'],
    ['X-axis tick labels', V, 'house', ['type.axisLabel', 'structure.axis.x.labelGap', 'tickLabels', 'tickDensity'], ['type.axisLabel.color', '', 'type.axisLabel.size'], '', 'xLabels'],
    ['X-axis secondary / multi-level tick labels (e.g. months nested under years)', V, 'house', ['labels.timeContext: stacked'], null, 'For time axes; nested categories are the engine’s.', 'xNested'],
    ['X-axis group brackets or dividers', V, 'missing', [], null, '', 'xBrackets'],
    ['X-axis title (axis label)', V, 'house', ['type.axisTitle', 'annotation.axisTitles', 'annotation.axisTitlePlacement', 'annotation.axisTitleGap'], ['type.axisTitle.color', '', 'type.axisTitle.size'], '`whenAmbiguous` drops a title the tick labels already explain.', 'xTitle'],
    ['X-axis units label', V, 'house', ['annotation.unit', 'annotation.unitPlacement', 'annotation.unitsInAxisTitle'], null, 'In the title, on the first tick, the last, both, or every tick.', 'xUnits'],
    ['X-axis arrow / terminator cap', V, 'missing', [], null, '', 'xArrow'],
    ['X-axis break marker (broken-axis symbol)', V, 'missing', [], null, '', 'xBreak'],
    ['X-axis zero line', V, 'house', ['structure.grid.zero', 'ink.structure.zero'], ['ink.structure.zero', 'structure.grid.zero.weight', ''], 'Drawn where zero is meaningful and in the domain.', 'zeroV'],
    ['X-axis range (domain)', I, 'house', ['structure.axis.*.ends', 'guides', 'floating'], null, 'End on a guide or on the data; a floating floor omitted, kept or range-framed.', 'xDomain'],
    ['X-axis scale (linear, log, time, categorical)', I, 'chart', ['chartProperties.logScale_x'], null, 'The scale type follows the data’s semantic type; log only when the chart asks.', 'xScale'],
    ['X-axis secondary axis (top)', V, 'partial', ['structure.axis.x.placement: top'], null, 'The axis can move to the top; there is no second x axis.', 'xTop'],
    ['X-axis rotated label (angled text)', V, 'house', ['labels.overflow: rotate45 | rotate90', 'labels.fit.turnedLimit'], null, 'A step on the label fit path, taken only where flat names do not fit.', 'xRotated'],
    ['X-axis label overflow / truncation ellipsis', V, 'house', ['labels.truncation', 'labels.fit.minChars'], null, '', 'xEllipsis'],
  ]],
  ['Y-axis', [
    ['Y-axis line (spine)', V, 'house', ['structure.axis.y.line', 'structure.axis.measure.line'], ['structure.axis.y.color', 'structure.axis.y.lineWeight', ''], '', 'yLine'],
    ['Y-axis major tick marks', V, 'house', ['structure.axis.y.ticks', 'tickLength', 'tickDirection'], ['structure.axis.y.color', '', 'structure.axis.y.tickLength'], '', 'yTicks'],
    ['Y-axis minor tick marks', V, 'missing', [], null, '', 'yMinor'],
    ['Y-axis tick labels', V, 'house', ['type.axisLabel', 'labels.flush', 'structure.axis.y.tickDensity'], ['type.axisLabel.color', '', 'type.axisLabel.size'], '', 'yLabels'],
    ['Y-axis title (axis label)', V, 'house', ['type.axisTitle', 'annotation.axisTitlePlacement'], ['type.axisTitle.color', '', 'type.axisTitle.size'], '', 'yTitle'],
    ['Y-axis units label', V, 'house', ['annotation.unit', 'annotation.unitPlacement'], null, '', 'yUnits'],
    ['Y-axis arrow / terminator cap', V, 'missing', [], null, '', 'yArrow'],
    ['Y-axis break marker', V, 'missing', [], null, '', 'yBreak'],
    ['Y-axis zero line / baseline', V, 'house', ['structure.baseline', 'structure.grid.zero', 'ink.structure.zero'], ['ink.structure.zero', 'structure.baseline.weight', ''], 'The baseline is the rule marks stand on; the zero line is where values cross zero.', 'zeroH'],
    ['Y-axis domain / range', I, 'house', ['structure.axis.measure.ends', 'guides', 'steps', 'restep'], null, '', 'yDomain'],
    ['Y-axis scale', I, 'chart', ['chartProperties.logScale_y'], null, '', 'yScale'],
    ['Y-axis secondary axis (right)', V, 'partial', ['structure.axis.y.placement: right | opposite'], null, 'Moves the one axis; there is no dual axis.', 'yRight'],
    ['Y-axis secondary title', V, 'missing', [], null, 'No dual axis.', 'yRightTitle'],
    ['Y-axis secondary tick marks', V, 'missing', [], null, 'No dual axis.', 'yRightTicks'],
    ['Y-axis secondary tick labels', V, 'missing', [], null, 'No dual axis.', 'yRightLabels'],
    ['Y-axis label placed horizontally at top (modern style)', V, 'house', ['annotation.axisTitlePlacement: flatAboveAxis'], null, '', 'yFlatTitle'],
    ['Y-axis crossing point / origin', V, 'partial', ['structure.axis.floating'], null, 'Whether a non-zero floor is drawn, not where the axes cross.', 'origin'],
  ]],
  ['Other axes', [
    ['Z-axis (3D charts)', V, 'missing', [], null, 'No 3D charts.', 'z3d'],
    ['Radial axis (radar / polar)', V, 'engine', [], null, 'Radar charts draw it in the grid ink.', 'radial'],
    ['Angular axis (polar)', V, 'engine', [], null, '', 'angular'],
    ['Axis spokes (radar)', V, 'engine', ['ink.structure.grid'], null, '', 'spokes'],
    ['Concentric rings (radar / polar)', V, 'engine', ['ink.structure.grid'], null, '', 'rings'],
    ['Theta labels (polar)', V, 'engine', ['type.axisLabel'], null, '', 'theta'],
    ['Color axis (continuous color scale)', V, 'house', ['ink.series.sequential', 'ink.series.diverging', 'legend.gradientLength'], ['ink.series.sequential', '', 'legend.gradientLength'], '', 'colorAxis'],
    ['Size axis (bubble size)', V, 'house', ['marks.sizeRange', 'marks.minSize', 'legend.maxSwatches'], ['', '', 'marks.sizeRange'], '', 'sizeAxis'],
    ['Depth axis (3D)', V, 'missing', [], null, 'No 3D charts.', 'depth3d'],
  ]],
  ['Gridlines', [
    ['Major horizontal gridlines', V, 'house', ['structure.grid.measure'], ['ink.structure.grid', 'structure.grid.weight', ''], 'Flint names grids by role: `measure` is the grid values are read off — horizontal on columns, vertical on horizontal bars.', 'gridH'],
    ['Major vertical gridlines', V, 'house', ['structure.grid.category', 'structure.grid.crossMeasure'], ['ink.structure.grid', 'structure.grid.weight', ''], '', 'gridV'],
    ['Minor horizontal gridlines', V, 'house', ['structure.grid.minor'], ['structure.grid.minor.color', 'structure.grid.minor.weight', ''], 'Divisions and which axes; Vega-Lite only.', 'minorH'],
    ['Minor vertical gridlines', V, 'house', ['structure.grid.minor.on'], null, '', 'minorV'],
    ['Radial gridlines', V, 'engine', [], null, '', 'gridRadial'],
    ['Polygonal gridlines (radar)', V, 'engine', [], null, '', 'gridPoly'],
    ['Zero gridline (emphasized)', V, 'house', ['structure.grid.zero', 'ink.structure.zero'], ['ink.structure.zero', 'structure.grid.zero.weight', ''], '', 'gridZero'],
    ['Gridline labels (labels placed directly on gridlines)', V, 'partial', ['labels.flush'], null, 'Labels set flush into a gutter; not sat on the lines inside the plot.', 'gridLabels'],
    ['Gridline end caps', V, 'missing', [], null, '', 'gridCaps'],
    ['3D wall gridlines', V, 'missing', [], null, 'No 3D charts.', 'wall3d'],
    ['Floor / wall / back panel (3D)', V, 'missing', [], null, 'No 3D charts.', 'floor3d'],
  ]],
  ['Data marks: general', [
    ['Data series (a group of marks)', V, 'house', ['ink.series.categorical', 'ink.series.byMark', 'ink.series.categoricalByCount'], ['ink.series.categorical', '', ''], '', 'series'],
    ['Individual data point / datum', V, 'house', ['geometry.point', 'marks.point'], ['', '', 'geometry.point.size'], 'Size, shape, fill, opacity, halo.', 'datum'],
    ['Data mark fill', V, 'house', ['ink.series.*', 'marks.fillOpacity'], ['ink.series.*', '', ''], '', 'fill'],
    ['Data mark stroke / outline', V, 'house', ['marks.outline', 'marks.strokeWeight'], ['marks.outline.source', 'marks.outline.weight', ''], 'Outline in the ink, the page or the series’ own colour.', 'stroke'],
    ['Data mark opacity', V, 'house', ['marks.fillOpacity', 'marks.barOpacity', 'geometry.point.opacity'], null, '', 'opacity'],
    ['Data mark pattern / hatch', V, 'house', ['marks.texture', 'marks.redundantChannels'], ['marks.texture.ink', '', 'marks.texture.spacing'], '', 'hatch'],
    ['Data mark gradient', V, 'house', ['marks.gradient'], null, 'An area fading to its baseline; a wash under a line.', 'gradient'],
    ['Data mark shadow', V, 'missing', [], null, '', 'markShadow'],
    ['Data mark hover state', V, 'chart', ['interaction preset: inspect, hover-group-highlight'], null, 'An interaction; the theme does not style it.', 'hover'],
    ['Data mark selected / highlighted state', V, 'house', ['interaction.highlight', 'interaction.selectionBoundary'], ['interaction.highlight.color', 'interaction.highlight.width', ''], '', 'selected'],
    ['Data mark muted / de-emphasized state', V, 'chart', ['op: set-style'], null, 'Muting is a chart update; no house context grey.', 'muted'],
    ['Data mark "missing data" placeholder', V, 'partial', ['ink.series.roles.missing'], ['ink.series.roles.missing', '', ''], 'An ink for a “Missing / N/A” category; no gap marker.', 'missing'],
    ['Interpolated / estimated segment (dashed)', V, 'missing', [], null, '', 'interpolated'],
    ['Forecast / projection region', V, 'chart', ['op: annotate-region'], null, 'Any x stretch can be shaded per chart.', 'forecastRegion'],
    ['Forecast line style (dashed)', V, 'missing', [], null, '', 'forecastLine'],
    ['Confidence band shading', V, 'house', ['marks.interval'], ['marks.interval.inkSource', '', ''], 'Fill opacity, edge, ink.', 'ciBand'],
  ]],
  ['Labels and annotations', [
    ['Data labels (value)', V, 'house', ['dataLabels.*', 'type.valueLabel', 'annotation.numberFormat'], ['dataLabels.inkMode', '', 'type.valueLabel.size'], 'Show, placement, anchor, fallback, contrast.', 'valueLabels'],
    ['Data labels (category)', V, 'partial', ['legend.placement: inline'], null, 'Names on the marks only as a key; no category label switch.', 'catLabels'],
    ['Data labels (percentage)', V, 'engine', [], null, 'Part-to-whole charts may print shares; no knob.', 'pctLabels'],
    ['Data label background / halo', V, 'partial', ['dataLabels.inkMode: contrastWithMark', 'dataLabels.minContrast'], null, 'Contrast, not a box. Note captions carry a halo by default.', 'labelHalo'],
    ['Data label connector / leader line', V, 'engine', [], null, 'Leaders are drawn where a label is moved off its mark.', 'leader'],
    ['Total labels', V, 'missing', [], null, '', 'totals'],
    ['Min / max labels', V, 'house', ['annotation.pointEmphasis: extremes'], null, '', 'minmax'],
    ['First / last labels', V, 'house', ['annotation.pointLabels: endpoints', 'annotation.pointEmphasis: endpoints | latest'], null, '', 'firstLast'],
    ['Direct series labels', V, 'house', ['legend.placement: seriesEnd | inline', 'legend.endValue'], null, 'The key moves onto the lines.', 'directLabels'],
    ['Text annotations', V, 'chart', ['op: annotate-text', 'type.annotation'], ['type.annotation.color', '', 'type.annotation.size'], 'The note is per chart; its type is the house’s.', 'textNote'],
    ['Annotation callout box', V, 'missing', [], null, 'Deliberate: a note is words beside the mark, not a card.', 'calloutBox'],
    ['Annotation connector line', V, 'chart', ['op: annotate-text'], null, 'A thin leader, styled by the engine.', 'noteLine'],
    ['Annotation arrow', V, 'missing', [], null, '', 'arrow'],
    ['Annotation arrowhead', V, 'missing', [], null, '', 'arrowhead'],
    ['Annotation circle / highlight ring', V, 'house', ['interaction.highlight', 'op: annotate-enclosure'], ['interaction.highlight.color', 'interaction.highlight.width', ''], 'Ring, hull, rect or ellipse around marks.', 'ring'],
    ['Annotation bracket / brace', V, 'missing', [], null, '', 'bracket'],
    ['Annotation numbered marker', V, 'missing', [], null, '', 'numbered'],
    ['Reference line (horizontal)', V, 'chart', ['op: annotate-reference {y}'], null, 'Dashed or solid, in the muted text ink by default.', 'refH'],
    ['Reference line label', V, 'chart', ['op: annotate-reference.text'], null, '', 'refLabel'],
    ['Reference line (vertical), such as an event marker', V, 'chart', ['op: annotate-reference {x}'], null, '', 'refV'],
    ['Reference line (diagonal), such as 45° or parity', V, 'missing', [], null, '', 'refDiag'],
    ['Target line', V, 'partial', ['marks.reference'], null, 'A target tick or line on bullet-like marks: presence, style, weight, label.', 'target'],
    ['Average / median line', V, 'partial', ['annotation.statistics'], null, 'Which statistics, in the panel or the caption.', 'average'],
    ['Threshold line', V, 'chart', ['op: annotate-reference'], null, '`ink.series.selection.statusUse: thresholdOnly` colours by it.', 'threshold'],
    ['Highlighted region (shaded band)', V, 'chart', ['op: annotate-region'], null, 'A stretch of x, a band of y, or a box.', 'regionBand'],
    ['Highlighted region label', V, 'chart', ['op: annotate-region.text'], null, 'The caption is seated by the engine.', 'regionLabel'],
    ['Recession / event shading', V, 'chart', ['op: annotate-region {x}'], null, '', 'recession'],
    ['Axis-break annotation', V, 'missing', [], null, '', 'axisBreakNote'],
    ['Inline "units" label on first data label', V, 'partial', ['annotation.unit: firstTick'], null, 'On the first tick, not the first value label.', 'inlineUnit'],
    ['Emoji / icon annotation', V, 'missing', [], null, '', 'emoji'],
    ['Image annotation', V, 'missing', [], null, 'Images are header or footer chrome only.', 'image'],
    ['Footnote markers (superscript)', V, 'missing', [], null, '', 'footMarker'],
  ]],
  ['Legend', [
    ['Legend container', V, 'house', ['legend.placement', 'legend.frame', 'legend.align', 'legend.arrangement'], null, '', 'legendBox'],
    ['Legend background', V, 'missing', [], null, '', 'legendFill'],
    ['Legend border', V, 'missing', [], null, '', 'legendBorder'],
    ['Legend title', V, 'house', ['legend.title', 'legend.titlePosition', 'type.keyTitle'], ['type.keyTitle.color', '', 'type.keyTitle.size'], 'Shown when ambiguous, or always; above or inline.', 'legendTitle'],
    ['Legend items', V, 'house', ['legend.direction', 'legend.arrangement', 'legend.maxSwatches'], null, '', 'legendItems'],
    ['Legend swatches (color keys)', V, 'house', ['legend.swatch', 'legend.swatchSize'], ['', '', 'legend.swatchSize'], 'Square, rounded, circle or line, per mark family.', 'swatches'],
    ['Legend marker shapes', V, 'house', ['legend.swatch', 'geometry.point.shape'], null, '', 'legendShapes'],
    ['Legend line samples', V, 'house', ['legend.swatch: line'], null, '', 'legendLines'],
    ['Legend labels', V, 'house', ['type.keyLabel'], ['type.keyLabel.color', '', 'type.keyLabel.size'], '', 'legendLabels'],
    ['Legend item spacing', I, 'house', ['legend.gaps'], ['', '', 'legend.gaps.{title,stack,row,plot}'], 'In em of the labels.', 'legendSpacing'],
    ['Legend item hover / toggle state', V, 'chart', ['interaction preset: legend-toggle, legend-dim'], null, '', 'legendToggle'],
    ['Legend color ramp / gradient bar (continuous)', V, 'house', ['legend.gradientLength', 'ink.series.sequential'], ['ink.series.sequential', '', 'legend.gradientLength'], '', 'ramp'],
    ['Legend color ramp tick marks', V, 'engine', [], null, '', 'rampTicks'],
    ['Legend color ramp labels', V, 'house', ['type.keyLabel', 'annotation.numberFormat.compact'], null, '', 'rampLabels'],
    ['Legend size key (bubbles)', V, 'house', ['legend.maxSwatches', 'marks.sizeRange'], null, 'Round values, as many as the edge has room for.', 'sizeKey'],
    ['Legend shape key', V, 'engine', [], null, 'A shape channel keeps its own symbols.', 'shapeKey'],
    ['Legend pagination controls', V, 'missing', [], null, 'Keys are laid out whole, not paged.', 'legendPages'],
    ['Legend scroll bar', V, 'missing', [], null, '', 'legendScroll'],
    ['Legend position', I, 'house', ['legend.placement'], null, 'A ranked list of allowed edges; the layout picks the first that holds.', 'legendPosition'],
    ['Legend orientation', I, 'house', ['legend.direction'], null, '', 'legendOrient'],
  ]],
  ['Interactivity and UI', [
    ['Tooltip container', V, 'partial', ['interaction.tooltipFormat'], null, 'The format only; the box is the renderer’s.', 'tooltip'],
    ['Tooltip title', V, 'engine', [], null, '', 'tooltipTitle'],
    ['Tooltip body rows', V, 'partial', ['interaction.tooltipFormat'], null, '', 'tooltipRows'],
    ['Tooltip color swatch', V, 'engine', [], null, '', 'tooltipSwatch'],
    ['Tooltip pointer / caret', V, 'missing', [], null, '', 'tooltipCaret'],
    ['Tooltip shadow', V, 'missing', [], null, '', 'tooltipShadow'],
    ['Crosshair (vertical)', V, 'chart', ['interaction preset: inspect-index'], null, 'Styled by the gesture guide, not the theme.', 'crossV'],
    ['Crosshair (horizontal)', V, 'chart', ['interaction preset: inspect'], null, '', 'crossH'],
    ['Crosshair axis value labels', V, 'missing', [], null, '', 'crossLabels'],
    ['Hover highlight ring', V, 'chart', ['interaction preset: inspect'], null, '', 'hoverRing'],
    ['Hover overlay (hit area)', I, 'engine', [], null, '', 'hitArea'],
    ['Click / select outline', V, 'house', ['interaction.selectionBoundary'], ['interaction.selectionBoundary.color', 'interaction.selectionBoundary.width', ''], 'With a contrast halo.', 'clickOutline'],
    ['Brush / selection box', V, 'chart', ['interaction preset: brush, brush-zoom, lasso-select'], null, '', 'brush'],
    ['Brush handles', V, 'engine', [], null, '', 'brushHandles'],
    ['Zoom controls', V, 'missing', [], null, 'Zoom is by brush or wheel; no buttons.', 'zoomButtons'],
    ['Zoom reset button', V, 'engine', [], null, 'A reset gesture, not a button.', 'zoomReset'],
    ['Pan handle', V, 'missing', [], null, '', 'pan'],
    ['Range slider (navigator)', V, 'chart', ['viewport rail'], null, 'A category rail under the chart.', 'rangeSlider'],
    ['Range slider handles', V, 'engine', [], null, '', 'sliderHandles'],
    ['Range slider mini-chart', V, 'missing', [], null, '', 'sliderMini'],
    ['Time-scrubber / play button', V, 'missing', [], null, '', 'play'],
    ['Animation transition', I, 'chart', ['ChartUpdateTransition'], null, '', 'transition'],
    ['Dropdown filter', V, 'chart', ['filter controls'], null, '', 'dropdown'],
    ['Toggle buttons', V, 'chart', ['filter controls'], null, '', 'toggles'],
    ['Tabs', V, 'missing', [], null, '', 'tabs'],
    ['Search box', V, 'missing', [], null, '', 'search'],
    ['Context menu', V, 'chart', ['context menu'], null, '', 'contextMenu'],
    ['Export / download button', V, 'missing', [], null, '', 'download'],
    ['Fullscreen button', V, 'missing', [], null, '', 'fullscreen'],
    ['Info / help icon', V, 'missing', [], null, '', 'info'],
    ['Loading spinner', V, 'missing', [], null, '', 'spinner'],
    ['Empty-state message', V, 'missing', [], null, '', 'empty'],
    ['Error-state message', V, 'missing', [], null, '', 'error'],
    ['Scrollbars', V, 'engine', [], null, 'Only where a viewport scrolls.', 'scrollbars'],
    ['Focus ring (keyboard accessibility)', V, 'chart', ['interaction preset: accessible-navigation'], null, '', 'focusRing'],
    ['ARIA labels / roles', I, 'chart', ['interaction preset: accessible-navigation'], null, '', 'aria'],
    ['Screen-reader data table', I, 'engine', ['chart table'], null, 'The chart’s rows as a table, in the theme’s type and inks.', 'srTable'],
  ]],
  ['Data table companion', [
    ['Data table (under chart)', V, 'engine', ['chart table'], null, 'Built from the drawn rows; not placed by the theme.', 'table'],
    ['Data table header', V, 'engine', ['type.axisTitle'], null, '', 'tableHeader'],
    ['Data table row labels', V, 'engine', ['type.axisLabel'], null, '', 'tableRows'],
    ['Data table cells', V, 'engine', ['annotation.numberFormat'], null, '', 'tableCells'],
    ['Data table borders', V, 'missing', [], null, '', 'tableBorders'],
    ['Data table legend keys', V, 'missing', [], null, '', 'tableKeys'],
  ]],
  ['Structural (under the hood)', [
    ['Data / dataset', I, 'chart', ['data'], null, '', 'data'],
    ['Data schema (field types)', I, 'chart', ['semantic_types'], null, 'Semantic types (Amount, Year, Country…), richer than field types; they drive formats and defaults.', 'schema'],
    ['Scales (x, y, color, size, shape)', I, 'engine', [], null, '', 'scales'],
    ['Scale domain', I, 'chart', ['encoding overrides'], null, '', 'domain'],
    ['Scale range', I, 'house', ['ink.series.*', 'marks.sizeRange'], null, '', 'range'],
    ['Scale padding', I, 'house', ['marks.bandFraction', 'marks.group.gap', 'layout.bandStep'], null, '', 'scalePad'],
    ['Scale nice-rounding', I, 'house', ['structure.axis.*.steps', 'ends', 'restep'], null, '1-2-5 or 1-2-2.5-5; end on a guide or the data.', 'nice'],
    ['Tick generator / tick interval', I, 'house', ['structure.axis.*.tickDensity', 'steps'], null, '', 'tickGen'],
    ['Tick format (number / date formatting)', I, 'house', ['annotation.numberFormat'], null, 'Precision, sign, thousands, compaction (k/M/bn).', 'tickFormat'],
    ['Locale / number format', I, 'chart', ['locale'], null, 'A compile option.', 'locale'],
    ['Layout engine', I, 'engine', [], null, 'Flint’s core: plan, fit, search.', 'layoutEngine'],
    ['Coordinate system (Cartesian / polar)', I, 'engine', [], null, 'Follows the chart type.', 'coords'],
    ['Stacking / grouping transform', I, 'house', ['marks.stackOrder', 'marks.group'], null, '', 'stack'],
    ['Sort order', I, 'chart', ['sortOrder', 'geometry.arc.order'], null, '', 'sort'],
    ['Aggregation / binning transform', I, 'chart', ['chart_spec.encodings'], null, '', 'aggregate'],
    ['Theme / style sheet', I, 'house', ['ThemeSpec', 'extends', 'variants'], null, 'A house extends another and varies by guard.', 'themeSheet'],
    ['Font stack', I, 'house', ['type.*.family'], null, 'Per role.', 'fonts'],
    ['Color palette', I, 'house', ['ink.series'], null, 'Categorical, extended, by count, by mark, ordinal, sequential, diverging, status.', 'palette'],
    ['Z-order / layering', I, 'house', ['marks.zOrder', 'structure.grid.layer', 'RuleSpec.layer'], null, '', 'zorder'],
    ['Responsive breakpoints', I, 'house', ['variants[when.canvasWidth]'], null, 'A variant guarded by canvas width.', 'responsive'],
    ['Aspect ratio', I, 'house', ['compileDefaults.plotAspect'], null, '', 'aspect'],
    ['Resolution / DPI (static exports)', I, 'missing', [], null, '', 'dpi'],
  ]],
  ['Often forgotten', [
    ['Axis bleed lines extending past the last tick', V, 'partial', ['structure.axis.*.ends', 'floating: rangeFrame'], null, 'Whether the axis ends on a guide or the data; no overshoot.', 'bleed'],
    ['Outer ticks vs. inner ticks (tick direction)', V, 'house', ['structure.axis.*.tickDirection'], null, '', 'tickDir'],
    ['Tick label alignment and offset from the axis', V, 'house', ['structure.axis.*.labelGap', 'labels.flush'], null, '', 'tickAlign'],
    ['Tick label wrapping / line breaks', V, 'house', ['labels.overflow: wrap', 'labels.fit.rowLimit'], null, '', 'wrap'],
    ['Thousands separators, currency symbols and percent signs as separate text characters', V, 'house', ['annotation.numberFormat.thousands', 'numberFormat.compact.style'], null, '', 'separators'],
    ['Leading and trailing zeros in labels', V, 'partial', ['annotation.numberFormat.precision'], null, '', 'zeros'],
    ['"Hidden" zero label next to the axis intersection', V, 'missing', [], null, '', 'hiddenZero'],
    ['Axis-crossing point where the x- and y-axes meet', V, 'partial', ['structure.axis.floating'], null, '', 'crossing'],
    ['Plot area vs. chart area distinction', V, 'house', ['ink.surface.canvas', 'ink.surface.plot'], null, '', 'plotVsChart'],
    ['Data-ink vs. non-data-ink (Tufte)', V, 'house', ['Presence: omit · hairline · quiet · full · emphasised', 'ink.structure'], null, 'Every rule is set on one ordinal of presence, scaled against the structure ink.', 'dataInk'],
    ['White outlines / halos around labels and marks to separate them from the background', V, 'house', ['geometry.point.halo', 'marks.separator', 'marks.outline.source: surface'], null, '', 'halo'],
    ['Direct-label collision-avoidance offsets', I, 'engine', [], null, '', 'collision'],
    ['Highlight color vs. context (gray) color roles', V, 'partial', ['ink.accent', 'interaction.highlight', 'ink.text.muted'], null, 'An accent ink, but no house rule for greying the rest.', 'highlightGray'],
  ]],
];

export const COMPONENTS: Component[] = [];
for (const [category, rows] of GROUPS) {
  for (const [component, visible, coverage, flint, knobs, note, glyph] of rows) {
    COMPONENTS.push({
      id: COMPONENTS.length + 1,
      category,
      component,
      visibility: visible ? 'Visible' : 'Invisible',
      coverage,
      flint,
      color: knobs?.[0] || undefined,
      thickness: knobs?.[1] || undefined,
      size: knobs?.[2] || undefined,
      note: note || undefined,
      glyph,
    });
  }
}

export const CATEGORIES = GROUPS.map(([category]) => category);

/** Flint vocabulary Jonathan's list has no row for. */
export interface FlintTerm {
  group: string;
  path: string;
  name: string;
  note: string;
  glyph: string;
}

export const FLINT_ONLY: FlintTerm[] = [
  { group: 'Structure', path: 'Presence', name: 'Presence ordinal', note: 'One scale for every rule — omit, hairline, quiet, full, emphasised — set against the structure ink, so a house says how loud, not which grey.', glyph: 'f-presence' },
  { group: 'Structure', path: 'structure.axis.{categorical, measure}', name: 'Axes by role', note: 'An axis is styled by what it does — the one the chart is indexed by, the one values are read off — not by the side it is on.', glyph: 'f-axisRole' },
  { group: 'Structure', path: 'structure.grid.{measure, category}', name: 'Grids by role', note: '“Rule only the values” holds on columns and horizontal bars alike.', glyph: 'f-gridRole' },
  { group: 'Structure', path: 'structure.axis.floating: rangeFrame', name: 'Range frame', note: 'Where the value scale does not start at zero, the axis spans only the data (Tufte).', glyph: 'f-rangeFrame' },
  { group: 'Structure', path: 'structure.grid.layer: front', name: 'Grid in front', note: 'White rules cut across the bars.', glyph: 'f-gridFront' },
  { group: 'Structure', path: 'axis.suppressWhenValuesPrinted', name: 'Drop the axis when values are printed', note: 'A value axis that only repeats the labels on the bars is removed.', glyph: 'f-suppressAxis' },
  { group: 'Structure', path: 'legend.suppressWhenAxisNames', name: 'Drop the key when the axis names it', note: 'A key restating the category axis is removed.', glyph: 'f-suppressKey' },
  { group: 'Marks', path: 'marks.bandFraction · marks.group', name: 'Band fraction and group gap', note: 'How much of its step a bar fills, and the gaps inside and between groups.', glyph: 'f-band' },
  { group: 'Marks', path: 'marks.cornerRadius', name: 'Rounded value end', note: 'Only the value end rounds; the base stays square so a stack reads as one column.', glyph: 'f-corner' },
  { group: 'Marks', path: 'marks.separator', name: 'Separator', note: 'A cut between adjacent pieces of a stack, in the page or the structure ink.', glyph: 'f-separator' },
  { group: 'Marks', path: 'marks.slice {gap, gapStyle}', name: 'Slice gap: rule or pad', note: '`rule` paints an even gap; `pad` swings wedges apart, open at the rim.', glyph: 'f-slice' },
  { group: 'Marks', path: 'marks.arc {order, startAngle, hole}', name: 'Wedge order, start, hole', note: 'Pie to donut, largest first or data order.', glyph: 'f-arc' },
  { group: 'Marks', path: 'marks.tile {gap, source}', name: 'Tile gap', note: 'Whether heatmap cells read as a field or as separate readings.', glyph: 'f-tile' },
  { group: 'Marks', path: 'marks.connector {weight, spanWeight}', name: 'Stem and bridge', note: 'A lollipop’s stem is structure; a dumbbell’s bridge is the reading, at a mark’s weight.', glyph: 'f-connector' },
  { group: 'Marks', path: 'marks.point {presence, density}', name: 'Vertex dots on lines', note: 'Dots on countable lines (up to 12 readings), or all, or only where sparse.', glyph: 'f-vertex' },
  { group: 'Marks', path: 'geometry.point.fill: hollow | tint', name: 'Hollow and tinted dots', note: 'Solid, a ring, or a ring with a tinted fill.', glyph: 'f-hollow' },
  { group: 'Marks', path: 'marks.interpolation · strokeCap · strokeJoin', name: 'Line interpolation and caps', note: 'Linear, monotone, step; butt, round, square.', glyph: 'f-interp' },
  { group: 'Marks', path: 'marks.areaEdge', name: 'Area edge', note: 'A line along the top of each area, in its own ink.', glyph: 'f-areaEdge' },
  { group: 'Marks', path: 'marks.barMinLength', name: 'Least bar length', note: 'A non-zero bar is never drawn shorter than this.', glyph: 'f-minLength' },
  { group: 'Marks', path: 'marks.stackOrder', name: 'Stack order', note: 'First series at the base, on top, or the largest at the base.', glyph: 'f-stackOrder' },
  { group: 'Marks', path: 'marks.redundantEncoding · redundantChannels', name: 'Redundant encoding', note: 'Series told apart by shape, dash, texture or lightness as well as hue.', glyph: 'f-redundant' },
  { group: 'Marks', path: 'marks.summary · marks.observations', name: 'Summary marks and their observations', note: 'A box’s fill, outline and central rule; the raw dots shown when sparse.', glyph: 'f-summary' },
  { group: 'Ink', path: 'ink.text {primary, secondary, muted, inverse}', name: 'Text ink roles', note: 'Four text inks every text role draws from.', glyph: 'f-textInk' },
  { group: 'Ink', path: 'ink.series.roles {other, total, missing}', name: 'Role inks', note: '“Other”, “Total” and “Missing” take their own ink, whatever their position.', glyph: 'f-roles' },
  { group: 'Ink', path: 'ink.series.overflow · categoricalExtended', name: 'Overflow ink', note: 'Past the palette, the tail folds into one ink (or a larger set is reached for).', glyph: 'f-overflow' },
  { group: 'Ink', path: 'ink.series.categoricalByCount', name: 'Palette by series count', note: 'A set written for two series, another for three.', glyph: 'f-byCount' },
  { group: 'Ink', path: 'ink.series.status', name: 'Status inks', note: 'Positive, negative, neutral — for signed series.', glyph: 'f-status' },
  { group: 'Ink', path: 'ink.series.ordinal · diverging.neutral', name: 'Ordinal and diverging ramps', note: 'Ordered categories sample a ramp; a diverging ramp has a neutral middle.', glyph: 'f-ordinal' },
  { group: 'Ink', path: 'ink.series.categoricalText · minContrast', name: 'Text variant of a series ink', note: 'A light series ink is darkened in its own hue where it is written.', glyph: 'f-textVariant' },
  { group: 'Ink', path: 'ink.surface.source: host', name: 'Host surface', note: 'The chart takes the page’s background instead of painting its own.', glyph: 'f-host' },
  { group: 'Type', path: 'type.minSize', name: 'Least type size', note: 'No text is set smaller, however small the canvas.', glyph: 'f-minSize' },
  { group: 'Type', path: 'TypeRole.case', name: 'Text case', note: 'As written, upper, lower, title or sentence case, per role.', glyph: 'f-case' },
  { group: 'Type', path: 'type.display', name: 'Display (KPI number)', note: 'The big number of a KPI card — data, not chrome.', glyph: 'f-display' },
  { group: 'Labels', path: 'labels.overflow', name: 'Label fit path', note: 'An ordered path for names that do not fit flat: wrap → skip → rotate45 → rotate90.', glyph: 'f-overflowPath' },
  { group: 'Labels', path: 'labels.rowNames: above', name: 'Names above bars', note: 'Each horizontal bar’s name on its own line over it.', glyph: 'f-rowNames' },
  { group: 'Labels', path: 'dataLabels.placement: column · anchor · fallback', name: 'Value-label column', note: 'Values in a column past the bars, or at the base, or all outside when some will not fit.', glyph: 'f-labelColumn' },
  { group: 'Labels', path: 'annotation.numberFormat.compact', name: 'Compaction', note: '1,250,000 → 1.25M; k/M/B, K/M/B, k/m/bn; per scale or per value.', glyph: 'f-compact' },
  { group: 'Labels', path: 'annotation.axisTitles · legend.title: whenAmbiguous', name: 'Title only when ambiguous', note: '“Jan Feb Mar” names its own kind; “26 20 14” needs a title.', glyph: 'f-ambiguous' },
  { group: 'Legend', path: 'legend.endValue', name: 'Value at the line end', note: '“Japan 84.5” — the name and where the line ends.', glyph: 'f-endValue' },
  { group: 'Legend', path: 'legend.titlePosition: inline', name: 'Inline key title', note: 'The key’s title on the line with its entries.', glyph: 'f-inlineKey' },
  { group: 'Chrome', path: 'furniture[kind: tab | band | rule]', name: 'Header furniture', note: 'The Economist’s red tab, a band across the top, a rule under the title.', glyph: 'f-tab' },
  { group: 'Chrome', path: 'source.leadIn · source.rule', name: 'Source lead-in and rule', note: '“Source:” in bold or caps, a rule above the line.', glyph: 'f-sourceRule' },
  { group: 'Chrome', path: 'layout.titleBlock.frame: plot', name: 'Title aligned to the plot', note: 'The headline starts at the plot’s edge, not over the axis labels.', glyph: 'f-titleFrame' },
  { group: 'Facets', path: 'facets.axisRepetition · sharedScale', name: 'Axis repetition and shared scale', note: 'Axes on every panel or only the outer edges; one scale where comparable.', glyph: 'f-facetAxes' },
  { group: 'System', path: 'extends · variants[when → then]', name: 'Inheritance and guarded variants', note: 'A house extends another, and changes itself under guards (series count, signed, faceted, canvas width…).', glyph: 'f-variants' },
];

export const COVERAGE_META: Record<Coverage, { label: string; short: string; color: string; background: string }> = {
  house: { label: 'Named in the theme', short: 'Theme', color: '#0b5d1e', background: '#e3f4e6' },
  partial: { label: 'Partly in the theme', short: 'Partly', color: '#8a5300', background: '#fdf0dc' },
  chart: { label: 'Per chart (chart spec, annotation, interaction)', short: 'Per chart', color: '#1c4f8a', background: '#e2eefb' },
  engine: { label: 'Flint draws it, no word for it', short: 'Engine', color: '#5b4a86', background: '#efeaf8' },
  missing: { label: 'Missing in Flint', short: 'Missing', color: '#a4262c', background: '#fbe5e6' },
};

/** Jonathan's sheet with his empty columns filled, as CSV. */
export function toCsv(): string {
  const head = ['id', 'category', 'component', 'visibility', 'Does it Exist?', 'Color', 'Thickness', 'Size', 'Flint paths', 'Note'];
  const exists: Record<Coverage, string> = { house: 'Yes (theme)', partial: 'Partly (theme)', chart: 'Yes (per chart)', engine: 'Drawn, not named', missing: 'No' };
  const cell = (value: string | number | undefined) => {
    const text = String(value ?? '');
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = COMPONENTS.map((c) => [c.id, c.category, c.component, c.visibility, exists[c.coverage], c.color, c.thickness, c.size, c.flint.join('; '), c.note?.replace(/`/g, '')]);
  return [head, ...rows].map((row) => row.map(cell).join(',')).join('\n');
}
