import type { ChartAnalysis } from './analyze';
import type { AssembleOptions, CanvasTreatment, ChannelSemantics, ChartEncoding, ChartWarning, LayoutDeclaration, LayoutResult, OverflowResult, PlanStage, PlotPlanContext } from './types';
import type { DesignDecisions, LegendPlacement, ThemeReport, ThemeSpec } from './theme/types';
import { resolveDisplayUnit, titleNamesUnit, unitTitleText } from './field-semantics';
import { computeChannelBudgets, computeLayout, DEFAULT_MAX_STRETCH, deriveStretchCaps, planBandLabels, resolveFacetColumnsOption } from './compute-layout';
import { fontWeightOf, groundTheme, headlineText, resolveBandFraction, resolvedGroupSpacing, resolveThemeFontSize, resolveValueLabelChoice, themeBodyFamily, tickGap } from './theme/ground';
import { mostIntervals } from './tick-spacing';
import { filterOverflow } from './filter-overflow';
import { axisRoles, type AxisFieldFacts } from './axis-roles';
import { applyTextCase } from './text-case';
import { planHeader, type HeaderPlan } from './header-plan';
import { axisTitles, chartDisplayNames, chartStructure, segmentedBands, stackedAxis, type ChartStructure } from './structure';
import { continuousBandSpan, freeHeadroom, measureDomain, measureExtent, type MeasureDomain } from './measure-domain';
import { groupPadding } from './group-gaps';
import { planSource, type SourcePlan } from './source-plan';
import { fitInsideLabels, planValueLabels, someLabelsOverrun, type ValueLabelPlan } from './value-label-plan';
import { fitArcLabels } from './arc-label-fit';
import { niceDomain, openRulerEnd, spacingRuler, type AxisRuler } from './ruler';
import { planFurniture, rulerOverhang, type FurniturePlan } from './furniture-plan';
import { categoryOrder, encodedType, sizeRange, type CategoryOrder } from './channel-decisions';
import { planLegendPlacement, type RunValueScale } from './series-end';
import { canvasSqueeze, keysToLayout, planLegend, type LegendPlan } from './legend-plan';
import { familyMeasure, hostTextMeasurer, measuresDrawnFace, tableTextMeasurer } from './text-width';
import { LABEL_GAP, valueLabelMeasurer } from './value-label-measure';
import { planKeyLayout, type KeyToLayout, type TextMeasurer } from './legend-layout';
import { fitAxisTitle, type AxisTitleFit } from './axis-title-fit';
import { keyGaps, titleGapPx } from './header-gaps';
import { FALLBACK_WIDEN, naturalAspectRange, widenRange } from './natural-shape';
import { encodingTitle } from './structure';
import { format as formatNumber } from 'd3-format';
import { compactPrint, formatCompact, printsScaleAtRealSize } from './number-compact';
import { chartBlock, fittedTitleWidth, heightAfterTitle, keysBesideWidth, nearestCentredShift, planTitle, settleDeckTitles, type TitlePlan } from './title-plan';
import { planRules, withRules, type ClosingRule } from './rule-plan';
import { plotHeightAfter } from './title-fit';
import { planAxisLabels, resolveLabelOverflow, type AxisLabelPlan } from './axis-labels';
import { resolveDateFormat, timeAxisStacks, timeRowRoom } from './temporal-ticks';
import { sequenceKindOf } from './label-sequence';
import { LAYOUT_COSTS } from './layout-costs';
import { askedBounds, shapeHold } from './plot-shape';
import { MOST_LAYOUTS, carriedTreatment, changedOutright, measuredAllowance, readsClean, scoreLayout, type LayoutSearch, type LayoutTry, type LayoutTryName } from './layout-search';
import { CANVAS_FIT_LIMITS, DRAWING_PADDING, LEGIBILITY_MARGIN, describeTreatment, plotFitScale, judgeCanvas, readingCost, treatmentCost, type CanvasFitEstimate, type CanvasFitResult, type CanvasParts } from './canvas-fit';
import { measureReserve, NO_RESERVE, xLabelOverhang, type FurnitureReserve, type FurnitureSpacing } from './furniture-reserve';
import { headerLineCap, planHeaderLines, type HeaderLines } from './header-lines';
import { facetViews, gapOf, shortenViews, viewsExtent, type ViewNode } from './views';
import { denseLineWidth, linesPerPanel, panelCount } from './line-density';

/** The layout options a backend lays out with when neither the caller, the theme, nor the template sets them. */
export interface BackendLayoutProfile {
    /** Under the caller's options and the template's overrides. */
    defaults: AssembleOptions;
    /** Filled in after the theme's band step is settled, wherever the option is still unset. */
    fallbacks: AssembleOptions;
    /** Padding, in steps, of a band axis whose offset channel nests marks within each band. */
    nestedBandPadding: { inner: number; outer: number };
    /** How the backend spells a data field in its spec. */
    spellField: (name: string) => string;
    /** How the backend measures text it sets; unset reads the width table. */
    measureText?: TextMeasurer;
    /** The room the backend sets around text where the theme states none. */
    spacing: FurnitureSpacing;
    /** The sizes the backend draws a headline and deck at where no theme sets them. */
    titleSizes?: { headline: number; deck: number };
    /**
     * Whether the backend labels a wrapped grid's columns under their own last panel where the last
     * row is short ({@link shortRowColumns}); a backend that does not labels them at the grid's foot.
     */
    shortRowLabels?: boolean;
}

/** The size a chart is planned into. */
export interface LayoutSize {
    /** The target size, clamped to `canvasSize`. */
    baseSize: { width: number; height: number };
    /** The hard ceiling, when the spec or the theme sets one. */
    canvasSize?: { width: number; height: number };
    /** The size the spec asks for (its `canvasSize`, else its `baseSize`), before a theme's frame takes its room. */
    requested?: { width: number; height: number };
}

export interface LayoutPlan {
    /** The plot the chart draws: a banded axis spans its step times its count. One panel's, when composite. */
    plot: { width: number; height: number };
    /** Whether the chart draws several views (facets, or a composite template), so it has no single plot. */
    composite: boolean;
    /** The views the chart draws and how they stand; undefined where a template has not stated them. */
    views?: ViewNode;
    /**
     * A wrapped grid whose last row is short, its x axis drawn under each column's own last panel:
     * the facet field and the values whose panels carry it, in the order the grid draws them.
     */
    shortRowAxes?: { field: string; labelled: unknown[]; headerRoom: number };
    /** The panels' names set on more than one line above them (`facets.header.lines`, `chartProperties.facetLabelLines`). */
    headerLines?: HeaderLines;
    /** The views as laid out, before a broken title and a theme's rules take height from the plot; a template draws these. */
    laidOutViews?: ViewNode;
    /** The rules a theme closes the chart's block with, and whether their room came out of the plot. */
    rules?: { rules: ClosingRule[]; room: number; fromPlot: boolean };
    /** What the chart draws on its canvas's top edge, above its headline and beside it. */
    header?: HeaderPlan;
    /** The names down y set each on its own line above its bar, and where in each band they and the bar stand. */
    rowNames?: RowNamesAbove;
    /** The source line at the chart's foot, where the chart gives one. */
    source?: SourcePlan;
    layout: LayoutResult;
    /** The theme's axis label size at this plot size; undefined without a theme. */
    axisLabelFontSize: number | undefined;
    /** The tick labels each axis draws. */
    axisLabels: Record<'x' | 'y', AxisLabelPlan>;
    /** What the chart draws. */
    structure: ChartStructure;
    /** The theme's decisions for this chart. */
    design: DesignDecisions;
    /** The title each axis prints; null leaves it untitled, undefined leaves it to the backend. */
    axisTitles: Record<'x' | 'y', string | null | undefined>;
    /** Axis titles longer than their axes, wrapped onto two lines at the axis's length, a second line past it cut. */
    axisTitleFit?: Partial<Record<'x' | 'y', AxisTitleFit>>;
    /** The extent Flint gives each quantitative axis that shows a field. */
    domains: Partial<Record<'x' | 'y', MeasureDomain>>;
    /** What the chart draws around its plot, as far as it takes room. */
    furniture: FurniturePlan;
    /** The room kept for the furniture where a banded axis fits its steps to the room; undefined where none does. */
    reserve?: FurnitureReserve;
    /** What the canvas-fit pass found and did, where it ran. */
    canvasFit?: CanvasFitResult;
    /** What the first-layout search tried and kept, where it ran (see `planLayout`). */
    layoutSearch?: LayoutSearch;
    /** How many layouts planning it took, the fit's and the containment's rounds included: its cost. */
    layoutsPlanned?: number;
    /** The order each channel's categories stand in, where Flint sets one. */
    orders: Partial<Record<string, CategoryOrder>>;
    /** The areas a size channel spans, in px², and whether it reads a quantity. */
    sizes?: { range: [number, number]; quantitative: boolean };
    /** Where the chart names its series and the keys it draws. */
    legend: LegendPlan;
    /** The area the theme's dots are drawn at, in px²: its size, less where dots would ink more than 12% of a panel. */
    pointSize?: number;
    /** Where many dots touch another at the size drawn: their share, their number, and that size in px². Noted, not acted on. */
    crowding?: { share: number; points: number; size: number };
    /** The width lines are drawn at, in px, where their number thins them below the house's (or Vega-Lite's) weight. */
    lineWidth?: number;
    /** The px each dot scale opens past its ends so the outermost dot shows whole: the dot's radius, on the axes of dots nothing anchors. */
    /** The dots' outer radius, the axes it opens, and each axis's planned length in px. */
    points?: { radius: number; channels: Array<'x' | 'y'>; lengths?: { x: number; y: number } };
    /** The span each banded continuous axis draws, half a band past its data at each end; dates in epoch ms. */
    bandSpans: Partial<Record<'x' | 'y', { span: [number, number]; temporal: boolean }>>;
    /** The ruler each themed measure axis draws, where Flint owns it. */
    rulers: Partial<Record<'x' | 'y', AxisRuler>>;
    /** The value labels the chart prints, or why it prints none; undefined when none are asked for. */
    valueLabels?: ValueLabelPlan | { refused: string };
    /** How a single-view chart's title is fitted; the plot gives up the height its extra lines take. */
    title?: TitlePlan;
    declaration: LayoutDeclaration;
    /** The options the plan was made with. */
    options: AssembleOptions;
    facetGrid: ReturnType<typeof computeChannelBudgets>['facetGrid'];
    /** The rows that fit, after overflow truncation. */
    rows: any[];
    /** The rows the plan was made for, before overflow truncation. */
    rowsInView: any[];
    nominalCounts: OverflowResult['nominalCounts'];
    viewports: OverflowResult['viewports'];
    warnings: ChartWarning[];
    report: ThemeReport[];
    /** Why each part of the plan is as it is: the rules it passed through, in order, and what they read. */
    reasons: PlanReason[];
}

/** Why one part of the plan is as it is. */
export interface PlanReason {
    part: 'canvas' | 'rows' | 'facets' | 'step' | 'plot' | 'labels' | 'title' | 'legend' | 'rules' | 'values' | 'reserve';
    /** The axis or dimension the part belongs to, where it has one. */
    channel?: 'x' | 'y' | 'width' | 'height';
    /** What was decided, with the numbers in. */
    decision: string;
    /** The rules the value passed through, in order. */
    chain: PlanStage[];
}

const LENGTH_MARKS = new Set(['bar', 'area', 'rect']);

/**
 * The extent of each quantitative axis that shows a field, from the field's semantics and how the
 * chart stacks; an axis whose template states its baseline reads zero from it.
 */
function measureDomains(
    structure: ChartStructure, segmented: boolean, channelSemantics: Record<string, ChannelSemantics>, rows: any[],
): Partial<Record<'x' | 'y', MeasureDomain>> {
    const lengthMark = structure.marks.some((mark) => LENGTH_MARKS.has(mark));
    const summed = segmented && structure.stacking !== 'normalized' ? stackedAxis(structure) : undefined;
    const out: Partial<Record<'x' | 'y', MeasureDomain>> = {};
    for (const channel of ['x', 'y'] as const) {
        const axis = structure[channel];
        if (!axis || axis.type !== 'quantitative') continue;
        const field = channelSemantics[channel]?.field;
        const governed = Boolean(field && !axis.derived && !axis.extent && axis.fields.includes(field));
        const measured: MeasureDomain = governed
            ? measureDomain({ channel, field: field!, summed: summed === channel, lengthMark, channelSemantics, rows })
            : { dropZero: false };
        const domain: MeasureDomain = axis.baseline ? { ...measured, zero: axis.baseline === 'zero' } : measured;
        const stacks = stackedAxis(structure) === channel;
        const extent = measureExtent({
            axis,
            other: structure[channel === 'x' ? 'y' : 'x'],
            stack: stacks && structure.stacking === 'normalized' ? 'normalized'
                : stacks && structure.stacking === 'centered' ? 'centered'
                : summed === channel ? 'summed' : 'none',
            facets: [channelSemantics.column?.field, channelSemantics.row?.field].filter((f): f is string => Boolean(f)),
            lengthMark: lengthMark && stacks,
            domain,
            rows,
        });
        if (governed || extent) out[channel] = extent ? { ...domain, extent } : domain;
    }
    return out;
}

/** The drawn length of each axis: the plot, less the lines a fitted title takes and the room value labels keep past bar ends. */
function drawnLengths(
    plot: { width: number; height: number }, title: TitlePlan | undefined, valueLabels: ValueLabelPlan | { refused: string } | undefined,
): Record<'x' | 'y', number> {
    const inset = valueLabels && !('refused' in valueLabels) ? valueLabels.inset ?? 0 : 0;
    const insets = inset && valueLabels && !('refused' in valueLabels) && valueLabels.negative ? 2 : 1;
    return { x: plot.width - inset * insets, y: heightAfterTitle(plot.height, title) };
}

const ANCHORED_MARKS = new Set(['bar', 'area', 'rect', 'rule', 'arc']);
const DOT_MARKS = new Set(['point', 'circle', 'square']);

/** The smallest step a d3 format can tell apart from its neighbour: what its precision prints. */
function formatResolution(pattern: string | undefined): number {
    const match = pattern?.match(/\.(\d+)([f%])/);
    if (!match) return 0;
    return 10 ** -(Number(match[1]) + (match[2] === '%' ? 2 : 0));
}

/**
 * Whether the chart draws dots nothing anchors: no bar, area, rule or arc, and no zero rule the
 * theme draws where the data crosses zero. Realization pads such dots off the plot's edge.
 */
function unanchoredDots(structure: ChartStructure, design: DesignDecisions, rows: any[]): boolean {
    const crossesZero = (field: string | undefined) => Boolean(field)
        && rows.some((row) => Number(row?.[field!]) < 0) && rows.some((row) => Number(row?.[field!]) > 0);
    const zeroRuled = (['x', 'y'] as const).some((channel) => design.axes[channel]?.zeroRule?.show
        && !structure[channel]?.derived && crossesZero(structure[channel]?.fields[0]));
    return structure.marks.some((mark) => DOT_MARKS.has(mark)) && !structure.marks.some((mark) => ANCHORED_MARKS.has(mark)) && !zeroRuled;
}

/** The least a dense chart takes a dot down to, in px²: about 6 px across, still a dot to see and point at. */
const MIN_DENSE_POINT_SIZE = 30;
/** The least share of the house's dot a dense chart keeps, by area, so its dot keeps its character. */
const MIN_DENSE_POINT_SHARE = 0.5;
/** The share of a panel a chart's dots may ink between them. */
const DOT_INK_SHARE = 0.12;
/** The share of dots touching another past which the chart notes the crowding. */
const CROWDED_SHARE = 0.4;
/** The fewest dots worth a note about crowding. */
const CROWDED_MIN_POINTS = 50;
/** The most dots the overlap count reads; past it, an even sample stands for the rest. */
const OVERLAP_SAMPLE = 2000;
/** Vega-Lite's own dot area, which a chart without a house's size draws. */
const VEGA_DOT_SIZE = 30;


/** A field's values as numbers along a continuous axis: dates as epoch ms, a log axis by its logarithm. */
function axisPositions(rows: any[], field: string, temporal: boolean, log: boolean): (number | undefined)[] {
    return rows.map((row) => {
        const raw = row?.[field];
        const value = temporal ? (raw instanceof Date ? raw.getTime() : typeof raw === 'number' ? raw : Date.parse(String(raw))) : Number(raw);
        if (raw == null || raw === '' || !Number.isFinite(value) || (log && value <= 0)) return undefined;
        return log ? Math.log(value) : value;
    });
}

/** A dot as drawn on the plot: its centre in px from the plot's top-left and its radius. */
type PlacedDot = { x: number; y: number; r: number };

/** An even sample of at most {@link OVERLAP_SAMPLE} items, standing for the rest. */
function evenSample<T>(items: readonly T[]): readonly T[] {
    const step = Math.max(1, Math.floor(items.length / OVERLAP_SAMPLE));
    return step > 1 ? items.filter((_, index) => index % step === 0) : items;
}

/** The share of dots that touch another: their circles, each at its own radius, overlap. */
function touchingShare(dots: readonly PlacedDot[]): number {
    const cell = Math.max(1e-9, 2 * Math.max(...dots.map((dot) => dot.r)));
    const grid = new Map<string, number[]>();
    const key = (cx: number, cy: number) => `${cx},${cy}`;
    dots.forEach(({ x, y }, index) => {
        const at = key(Math.floor(x / cell), Math.floor(y / cell));
        const list = grid.get(at);
        if (list) list.push(index); else grid.set(at, [index]);
    });
    let touching = 0;
    dots.forEach(({ x, y, r }, index) => {
        const cx = Math.floor(x / cell);
        const cy = Math.floor(y / cell);
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const hit = grid.get(key(cx + dx, cy + dy))?.some((other) => other !== index
                    && (dots[other].x - x) ** 2 + (dots[other].y - y) ** 2 < (dots[other].r + r) ** 2);
                if (hit) { touching++; return; }
            }
        }
    });
    return touching / dots.length;
}

/**
 * The share of dots that touch another at `size` px², placed by their own extent on the panel. The
 * extent fills the panel, so the count errs low, never high. Undefined where the dots are not placed
 * on two continuous axes.
 */
function dotTouchShare(
    rows: any[], plot: { width: number; height: number }, size: number, channelSemantics: Record<string, ChannelSemantics>,
    typeOf: (channel: 'x' | 'y') => string | undefined,
): { share: number; points: number } | undefined {
    const axes = (['x', 'y'] as const).map((channel) => {
        const field = channelSemantics[channel]?.field;
        const type = typeOf(channel);
        if (!field || (type !== 'quantitative' && type !== 'temporal')) return undefined;
        return axisPositions(rows, field, type === 'temporal', channelSemantics[channel]?.scaleType === 'log');
    });
    const [xs, ys] = axes;
    if (!xs || !ys) return undefined;
    const placed: [number, number][] = [];
    for (let index = 0; index < rows.length; index++) {
        if (xs[index] !== undefined && ys[index] !== undefined) placed.push([xs[index]!, ys[index]!]);
    }
    if (placed.length < 2) return undefined;
    const sample = evenSample(placed);
    const extent = (pick: 0 | 1) => {
        let lo = Infinity;
        let hi = -Infinity;
        for (const point of sample) { lo = Math.min(lo, point[pick]); hi = Math.max(hi, point[pick]); }
        return { lo, span: hi - lo || 1 };
    };
    const ex = extent(0);
    const ey = extent(1);
    const r = Math.sqrt(size / Math.PI);
    const dots = sample.map(([x, y]) => ({ x: ((x - ex.lo) / ex.span) * plot.width, y: ((y - ey.lo) / ey.span) * plot.height, r }));
    return { share: touchingShare(dots), points: placed.length };
}

/**
 * The area a theme's dots are drawn at: its size, shrunk where the chart's dots would ink more than
 * 12% of the panel they are drawn in between them, to no less than 30 px² or half the house's dot.
 * Size answers how full the plot is as a whole. Dots that pile up in one place are not separated by
 * smaller dots (ties never are) and every other dot pays for it, so crowding is noted, not shrunk.
 */
function planPointSize(
    design: DesignDecisions, structure: ChartStructure, rows: any[], plot: { width: number; height: number },
    channelSemantics: Record<string, ChannelSemantics>, report: ThemeReport[],
): number | undefined {
    const house = design.marks.point?.size;
    if (house == null) return undefined;
    const perPanel = rows.length / panelCount(rows, channelSemantics);
    const cloud = rows.length > 0 && structure.marks.some((mark) => DOT_MARKS.has(mark));
    if (!cloud) return house;
    const floor = Math.min(house, Math.max(MIN_DENSE_POINT_SIZE, Math.round(house * MIN_DENSE_POINT_SHARE)));
    const size = Math.min(house, Math.max(floor, Math.floor((plot.width * plot.height * DOT_INK_SHARE) / perPanel)));
    if (size !== house) {
        report.push({
            stage: 'ground',
            path: 'marks.point.size',
            code: 'dots-shrunk',
            message: `${Math.round(perPanel)} points would cover too much of the ${Math.round(plot.width)}×${Math.round(plot.height)}px plot at ${house}px² each, so the dots shrink to ${size}px²`,
        });
    }
    return size;
}

/**
 * How crowded a single panel's dots are at the size they are drawn: noted where more than 40% of 50 or
 * more dots touch another, so an author can choose what shows the pile-up (an opacity, a halo). The
 * dots are those the template placed itself (a map's, projected, each at the size its scale gives),
 * else those on two continuous axes. Undefined where the chart sets its own opacity, a line joins the
 * dots, or neither places them; a fitted trend over the dots joins none and leaves them weighed.
 */
function planCrowding(
    structure: ChartStructure, rows: any[], plot: { width: number; height: number }, size: number,
    channelSemantics: Record<string, ChannelSemantics>, typeOf: (channel: 'x' | 'y') => string | undefined,
    chartProperties: Record<string, any> | undefined, placed?: readonly PlacedDot[],
): LayoutPlan['crowding'] {
    // A line's own dots sit on it and touch by design; a fitted trend laid over a cloud joins none of them.
    const joinsDots = structure.marks.includes('line') && !structure.x?.fitted && !structure.y?.fitted;
    if (!structure.marks.some((mark) => DOT_MARKS.has(mark)) || joinsDots || rows.length < CROWDED_MIN_POINTS) return undefined;
    if (chartProperties?.opacity != null || panelCount(rows, channelSemantics) > 1) return undefined;
    const sample = placed && placed.length >= 2 ? evenSample(placed) : undefined;
    const touch = sample
        ? { share: touchingShare(sample), points: placed!.length }
        : dotTouchShare(rows, plot, size, channelSemantics, typeOf);
    if (!touch || touch.points < CROWDED_MIN_POINTS || touch.share <= CROWDED_SHARE) return undefined;
    // Dots sized by a value are noted at their mean area.
    const area = sample ? Math.round(sample.reduce((sum, dot) => sum + Math.PI * dot.r ** 2, 0) / sample.length) : size;
    return { share: Math.round(touch.share * 100) / 100, points: touch.points, size: area };
}

/** Vega-Lite's own line width, which an unthemed chart draws. */
const DEFAULT_STROKE = 2;

/**
 * The width a chart's lines are drawn at: the house's weight (Vega-Lite's 2 px without one), thinned
 * where the series would ink more than 15% of the panel between them, to no less than 0.75 px. A
 * line runs the panel's width, so its ink is its width against the panel's height; 7 series at 2 px
 * stay as they are, 30 thin to 1.5 px, 160 to the floor. Undefined where nothing changes.
 */
function planLineWidth(
    design: DesignDecisions | undefined, structure: ChartStructure, rows: any[], plot: { width: number; height: number },
    channelSemantics: Record<string, ChannelSemantics>, report: ThemeReport[],
): number | undefined {
    if (!structure.marks.includes('line') || rows.length === 0 || plot.height <= 0) return undefined;
    const base = design?.marks.strokeWidth ?? DEFAULT_STROKE;
    const perPanel = linesPerPanel(rows, channelSemantics);
    const width = denseLineWidth(base, perPanel, plot.height);
    if (width === undefined) return undefined;
    report.push({
        stage: 'ground',
        path: 'marks.strokeWeight',
        code: 'lines-thinned',
        message: `${Math.round(perPanel)} lines share the ${Math.round(plot.height)}px-tall plot: at ${base}px they would ink too much of it, so they thin to ${width}px`,
    });
    return width;
}

/** A halo's share of its dot's radius: enough to cut one dot from the next without eating it. */
export const HALO_RADIUS_SHARE = 0.25;
/** An outline's share of its dot's radius: the house's drawn edge, heavier than a halo. */
export const OUTLINE_RADIUS_SHARE = 0.35;
/** The thinnest outline drawn; below it a ring renders as a blur. */
export const MIN_OUTLINE_WIDTH = 0.6;
/** The smallest scatter dot (px², about 7 px across) that keeps a halo; on less the ring is sub-pixel or eats the dot. */
export const MIN_HALO_DOT = 38;

/** A ring for a dot of `size` px²: `share` of the radius, at least `floor`, never more than the house's width. */

/** One row per bar, its measure summed over the segments a bar split by `detail` draws. */
function barTotals(structure: ChartStructure, channelSemantics: Record<string, ChannelSemantics>, rows: any[]): any[] {
    const axis = stackedAxis(structure);
    const measure = axis ? structure[axis]?.fields[0] : undefined;
    const detail = channelSemantics.detail?.field;
    if (!measure || !detail) return rows;
    const keys = [...new Set(Object.values(channelSemantics).map((c) => c?.field)
        .filter((field): field is string => typeof field === 'string' && field !== measure && field !== detail))];
    const totals = new Map<string, any>();
    for (const row of rows) {
        const key = JSON.stringify(keys.map((k) => row?.[k]));
        const total = totals.get(key) ?? totals.set(key, { ...Object.fromEntries(keys.map((k) => [k, row?.[k]])), [measure]: 0 }).get(key);
        const v = Number(row?.[measure]);
        if (Number.isFinite(v)) total[measure] += v;
    }
    return [...totals.values()];
}

export function ringWidth(size: number, share: number, houseWidth: number, floor = 0): number {
    const radius = Math.sqrt(size / Math.PI);
    return Math.min(houseWidth, Math.max(floor, Number((radius * share).toFixed(2))));
}

/** The halo a theme's dots are drawn with: a quarter of the radius, at most the house's width. */
export function pointHaloWidth(design: DesignDecisions, size: number | undefined): number {
    const house = design.marks.point?.haloWidth ?? 1;
    return size != null ? ringWidth(size, HALO_RADIUS_SHARE, house) : house;
}

/** The outline a theme's dots are drawn with: thinner on small dots, so the ring does not fill them. */
export function pointOutlineWidth(design: DesignDecisions, size: number | undefined): number | undefined {
    const outline = design.marks.outline;
    return outline && size != null ? ringWidth(size, OUTLINE_RADIUS_SHARE, outline.width, MIN_OUTLINE_WIDTH) : outline?.width;
}

/**
 * Density-driven opacity for unhaloed standalone dots when no house opacity is declared:
 * sparse clouds stay solid (1.0), and once more than 40% of dots touch another, opacity eases
 * smoothly from 0.85 down to 0.65 so overlapping piles darken without washing out lone outliers.
 */
export function crowdedPointOpacity(share: number): number {
    if (share <= CROWDED_SHARE) return 1;
    const t = Math.min(1, Math.max(0, (share - CROWDED_SHARE) / (0.9 - CROWDED_SHARE)));
    return Number((0.85 - t * 0.2).toFixed(2));
}

/**
 * The opacity a fading house's dots take once the plan has shrunk them. A smaller dot at the same
 * opacity inks less, and a lone dot fades out; holding diameter × opacity raises the opacity with the
 * lost diameter, so a lone dot stays readable while a pile still darkens. Holding area × opacity
 * would undo the fade outright at half size.
 */
export function coupledPointOpacity(opacity: number, houseSize: number | undefined, size: number | undefined): number {
    if (opacity >= 1 || houseSize == null || size == null || size >= houseSize) return opacity;
    return Math.min(1, Number((opacity * Math.sqrt(houseSize / size)).toFixed(2)));
}

/**
 * How far dots or bubbles near the edges of a continuous plot protrude past the plot box, in px,
 * so legends standing beside or above the plot stay clear of large bubbles.
 */
function dotMarkOverhang(
    structure: ChartStructure,
    domains: LayoutPlan['domains'],
    rulers: LayoutPlan['rulers'],
    channelSemantics: Record<string, ChannelSemantics>,
    sizes: LayoutPlan['sizes'],
    pointSize: number | undefined,
    outlineWidth: number | undefined,
    rows: any[],
    plot: { width: number; height: number },
): Record<'left' | 'right' | 'top' | 'bottom', number> | undefined {
    if (!rows.length || plot.width <= 0 || plot.height <= 0) return undefined;
    if (!structure.marks.some((mark) => DOT_MARKS.has(mark))) return undefined;
    const xField = channelSemantics.x?.field;
    const yField = channelSemantics.y?.field;
    if (!xField || !yField) return undefined;
    const xDom = rulers.x?.domain ?? domains.x?.extent;
    const yDom = rulers.y?.domain ?? domains.y?.extent;
    if (!xDom || !yDom || !(xDom[1] > xDom[0]) || !(yDom[1] > yDom[0])) return undefined;
    const xLog = channelSemantics.x?.scaleType === 'log' && xDom[0] > 0;
    const yLog = channelSemantics.y?.scaleType === 'log' && yDom[0] > 0;
    const sizeField = sizes?.quantitative ? channelSemantics.size?.field : undefined;
    let sMin = Infinity;
    let sMax = -Infinity;
    if (sizeField) {
        for (const row of rows) {
            const v = Number(row?.[sizeField]);
            if (Number.isFinite(v)) { sMin = Math.min(sMin, v); sMax = Math.max(sMax, v); }
        }
    }
    const baseArea = pointSize ?? VEGA_DOT_SIZE;
    const halfStroke = (outlineWidth ?? 0) / 2;
    let left = 0;
    let right = 0;
    let top = 0;
    let bottom = 0;
    const toNum = (value: unknown, temporal: boolean) => {
        if (value == null) return NaN;
        if (temporal) return value instanceof Date ? value.getTime() : Date.parse(String(value));
        return Number(value);
    };
    const xTemp = structure.x?.type === 'temporal';
    const yTemp = structure.y?.type === 'temporal';
    for (const row of rows) {
        const xv = toNum(row?.[xField], xTemp);
        const yv = toNum(row?.[yField], yTemp);
        if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
        if ((xLog && xv <= 0) || (yLog && yv <= 0)) continue;
        const tx = xLog ? Math.log(xv / xDom[0]) / Math.log(xDom[1] / xDom[0]) : (xv - xDom[0]) / (xDom[1] - xDom[0]);
        const ty = yLog ? Math.log(yv / yDom[0]) / Math.log(yDom[1] / yDom[0]) : (yv - yDom[0]) / (yDom[1] - yDom[0]);
        if (tx < -0.05 || tx > 1.05 || ty < -0.05 || ty > 1.05) continue;
        let area = baseArea;
        if (sizeField && sizes?.range && sMax > 0) {
            const sv = Number(row?.[sizeField]);
            if (Number.isFinite(sv)) {
                const sLo = sMin >= 0 ? 0 : sMin;
                const share = sMax > sLo ? Math.max(0, Math.min(1, (sv - sLo) / (sMax - sLo))) : 1;
                area = sizes.range[0] + (sizes.range[1] - sizes.range[0]) * share;
            }
        }
        const r = Math.sqrt(Math.max(1, area) / Math.PI) + halfStroke;
        const cx = tx * plot.width;
        const cy = (1 - ty) * plot.height;
        right = Math.max(right, cx + r - plot.width);
        left = Math.max(left, r - cx);
        top = Math.max(top, r - cy);
        bottom = Math.max(bottom, cy + r - plot.height);
    }
    if (left < 3 && right < 3 && top < 3 && bottom < 3) return undefined;
    return {
        left: left >= 3 ? Math.ceil(left) : 0,
        right: right >= 3 ? Math.ceil(right) : 0,
        top: top >= 3 ? Math.ceil(top) : 0,
        bottom: bottom >= 3 ? Math.ceil(bottom) : 0,
    };
}

/**
 * Where dots open their scales: by the drawn dot's outer radius, on each continuous axis
 * of dots nothing anchors, unless the axis holds zero or a domain set at both ends.
 */
function pointPadding(
    structure: ChartStructure, design: DesignDecisions, rows: any[], size: number | undefined,
    domains: Partial<Record<'x' | 'y', MeasureDomain>>, bandSpans: LayoutPlan['bandSpans'],
    typeOf: (channel: 'x' | 'y') => string | undefined, channelSemantics: Record<string, ChannelSemantics>,
    plot: { width: number; height: number },
): LayoutPlan['points'] {
    if (!unanchoredDots(structure, design, rows)) return undefined;
    const radius = Math.ceil(Math.sqrt((size ?? 30) / Math.PI) + (pointOutlineWidth(design, size) ?? 0) / 2);
    const channels = (['x', 'y'] as const).filter((channel) => {
        const type = typeOf(channel);
        const bounds = domains[channel]?.bounds;
        return Boolean(channelSemantics[channel]?.field) && (type === 'quantitative' || type === 'temporal')
            && domains[channel]?.zero !== true && !bandSpans[channel] && !(bounds?.min !== undefined && bounds.max !== undefined);
    });
    return radius > 0 && channels.length ? { radius, channels, lengths: { x: plot.width, y: plot.height } } : undefined;
}

interface RulerContext {
    structure: ChartStructure;
    design: DesignDecisions;
    domains: Partial<Record<'x' | 'y', MeasureDomain>>;
    channelSemantics: Record<string, ChannelSemantics>;
    encodings: Record<string, any>;
    axisLabels: Record<'x' | 'y', AxisLabelPlan>;
    valueLabels: ValueLabelPlan | { refused: string } | undefined;
    /** The axes' drawn lengths, in px. */
    length: Record<'x' | 'y', number>;
    /** How the backend measures text it sets. */
    measure: TextMeasurer;
    points?: LayoutPlan['points'];
    /** The rows value labels print, by which a label moved past a short bar's end is found. */
    labelRows: any[];
}

/**
 * The ruler of each measure axis Flint can draw, themed or not: one with a planned extent, read on a
 * linear scale from rows as they are, not aggregated, binned, held to set ticks, ticked at
 * observed values, or ruled by the template itself. Free ends round within a headroom the theme's
 * guide spacing sets (see `spacingRuler`), except, on an ungridded axis, at an end value labels
 * extend (unless a single semantic bound asks for rounding) and on dots that nothing anchors (no
 * bar, area, rule or zero rule), which the realization pads instead. An axis the structure keeps
 * unrounded keeps the data's span, as does a field whose semantics turn rounding off; dots tick
 * into the padding that opens round the outermost dot. Labels stand no closer than the widest one
 * plus its separation along x (measured as the backend measures text, the end labels counting whole, as the
 * backend flushes them inside the plot), or a line of text plus that separation along y (a line
 * and a half where the theme flushes the end labels too), and the step is never finer than the
 * axis can name.
 */
function measureRulers(context: RulerContext): Partial<Record<'x' | 'y', AxisRuler>> {
    const { structure, design, domains, channelSemantics, encodings, axisLabels, valueLabels, length, measure, points, labelRows } = context;
    const out: Partial<Record<'x' | 'y', AxisRuler>> = {};
    for (const channel of ['x', 'y'] as const) {
        const axis = structure[channel];
        const decided = design.axes[channel];
        const domain = domains[channel];
        const cs = channelSemantics[channel];
        if (!axis || axis.type !== 'quantitative' || axis.ownScale || !domain?.extent) continue;
        if (decided?.role !== 'measure' || decided.tickSpacing == null) continue;
        // An index ticked at its own observations keeps them, but a scatter's gridded axes are rulers, and so
        // is a scale both of whose ends are set (a 0–20 score): it reads against its own points, ends named.
        // A strip's one measured axis of dots is ruled as a scatter's are.
        const otherAxis = design.axes[channel === 'x' ? 'y' : 'x'];
        const scatterAxis = (!otherAxis || otherAxis.role === 'measure' || !structure[channel === 'x' ? 'y' : 'x'])
            && !!points?.channels.includes(channel) && decided.grid.show;
        const bounded = domain.bounds?.min !== undefined && domain.bounds?.max !== undefined;
        if (decided.indexing && !scatterAxis && !bounded && decided.tickLabels && decided.tickLabels !== 'all') continue;
        if (encodings[channel]?.aggregate || encodings[channel]?.bin) continue;
        if (cs?.scaleType && cs.scaleType !== 'linear') continue;
        const grid = decided.grid.show;
        const headroom = valueLabels && !('refused' in valueLabels) && valueLabels.channel === channel ? valueLabels.headroom : undefined;
        const padded = points?.channels.includes(channel) === true;
        const tight = axis.rounded === false || (axis.rounded === undefined && cs?.nice === false) || (padded && !grid);
        const roundsThrough = grid || (domain.bounds !== undefined && (domain.bounds.min === undefined) !== (domain.bounds.max === undefined));
        const fixed = {
            min: tight || domain.bounds?.min !== undefined || (!roundsThrough && headroom?.min !== undefined),
            max: tight || domain.bounds?.max !== undefined || domain.stackTop !== undefined || (!roundsThrough && headroom?.max !== undefined),
        };
        const labels = axisLabels[channel];
        const pattern = cs?.format?.pattern;
        const print = formatNumber(pattern ?? ',.12~g');
        const separation = labels.separation ?? Math.round(labels.fontSize * 0.6);
        // The ticks as they will print: a ruler the house compacts reads `$500M`, not `$500,000,000`.
        const compact = decided.compact;
        const texts = (values: number[]) => {
            const shrunk = compact ? compactPrint(values, { ...compact, decimals: undefined }, 'exact') : undefined;
            return values.map((value) => `${cs?.format?.prefix ?? ''}${shrunk ? formatCompact(value, shrunk, formatNumber) : print(value)}${cs?.format?.suffix ?? ''}`);
        };
        const minSpacing = channel === 'x'
            ? (values: number[]) => {
                const widths = texts(values).map((label) => measure(labels.fontSize, labels.font ?? 'sans-serif', 'normal', 'normal')(label));
                let need = 0;
                for (let index = 0; index + 1 < widths.length; index += 1) {
                    const first = index === 0;
                    const last = index + 2 === widths.length;
                    const span = (first ? widths[index] : widths[index] / 2) + (last ? widths[index + 1] : widths[index + 1] / 2);
                    need = Math.max(need, span + separation);
                }
                return need;
            }
            : () => Math.ceil(labels.fontSize * 1.2) * (decided.label.flush ? 1.5 : 1) + separation;
        const minStep = Math.max(cs?.tickConstraint?.integersOnly ? cs.tickConstraint.minStep ?? 1 : 0, formatResolution(pattern));
        const [lo, hi] = domain.extent;
        // The gap the house's density asks for on this axis as drawn.
        const spacing = tickGap(decided.tickSpacing, length[channel]);
        const radius = points?.radius ?? 0;
        const overhang = padded && (fixed.min || fixed.max) && length[channel] > 2 * radius
            ? (radius * (hi - lo)) / (length[channel] - 2 * radius) : 0;
        // Inside labels on bars too short to hold them print past the bar's end: the ruler clears them as it
        // clears a dot. Bars are judged as drawn, shortened by the most room the ruler may leave at both ends.
        const moved = valueLabels && !('refused' in valueLabels) && valueLabels.channel === channel && valueLabels.inside
            ? fitInsideLabels(valueLabels, design, labelRows, {
                length: Math.max(length[channel] / 2, length[channel] - spacing / 2), domain: domain.extent,
            }).insideFit?.overflow
            : undefined;
        const dot = padded ? radius : 0;
        // A house's ends by mark: `bars` where a mark stands on a baseline, `lines` for lines and dots.
        const house = decided.ruler;
        const anchored = structure.marks.some((mark) => ANCHORED_MARKS.has(mark));
        const ends = typeof house?.ends === 'object' ? (anchored ? house.ends.bars : house.ends.lines) : house?.ends;
        const extent = domain.extent;
        const tickSpacing = decided.tickSpacing;
        const rule = (clear: { min: number; max: number }) => spacingRuler({
            extent, fixed, grid, length: length[channel], spacing, minSpacing, minStep, overhang,
            ...(bounded && cs?.tickConstraint?.integersOnly ? { points: true, leastSpacing: tickSpacing.min, origin: domain.bounds!.min } : {}),
            clearance: { min: Math.max(clear.min, moved?.start ?? 0), max: Math.max(clear.max, moved?.end ?? 0) },
            guides: house?.guides, steps: house?.steps, ends, restep: house?.restep,
            maxIntervals: mostIntervals(tickSpacing, length[channel]),
        });
        // A scatter's gridded axes stay open at the far end: closed ends (zero, a bound) sit on the
        // plot edge, and the open end runs a dot's radius past its last gridline.
        const closed = (value: number, bound: number | undefined) => value === 0 || bound !== undefined;
        const openEnd = (drawn: AxisRuler): 'min' | 'max' | undefined => {
            const minClosed = closed(drawn.domain[0], domain.bounds?.min);
            const maxClosed = closed(drawn.domain[1], domain.bounds?.max);
            return scatterAxis && !(minClosed && maxClosed) ? (maxClosed ? 'min' : 'max') : undefined;
        };
        let ruler = rule({ min: dot, max: dot });
        if (!ruler) continue;
        let open = openEnd(ruler);
        // That radius already clears a dot on the last gridline, so the open end need not round a step
        // further for it (data at 100 ends on the 100 gridline, not 120), where the sliver is drawn.
        if (open && dot > 0 && length[channel] > radius * 4) {
            const snug = rule(open === 'max' ? { min: dot, max: 0 } : { min: 0, max: dot });
            if (snug && openEnd(snug) === open) ruler = snug;
        }
        open = openEnd(ruler);
        out[channel] = open ? openRulerEnd(ruler, open, radius, length[channel]) : ruler;
    }
    return out;
}

/**
 * The value scale runs are read against, as the plan draws it: the ruler's domain, else the
 * semantic bounds and the stack's clean top, including zero unless the axis or Flint fits it to
 * the data; a template that rules its own axis reads its extent, and themed dots on a gridded axis
 * the plan leaves to the backend read their data rounded to the theme's tick count.
 */
function runValueScale(
    structure: ChartStructure,
    domains: Partial<Record<'x' | 'y', MeasureDomain>>,
    rulers: Partial<Record<'x' | 'y', AxisRuler>>,
    cs: ChannelSemantics | undefined,
    design: DesignDecisions,
    rows: any[],
    themed: boolean,
): RunValueScale {
    const axis = structure.y;
    const domain = domains.y;
    const reverse = axis?.reversed === true || (cs?.reversed === true && axis?.type === 'quantitative');
    const linear = !cs?.scaleType || cs.scaleType === 'linear';
    const ruler = rulers.y;
    const bounds = domain?.bounds;
    const fixed = bounds?.min !== undefined && bounds?.max !== undefined;
    const zero = axis?.baseline === 'zero' ? true : axis?.baseline === 'data' ? false
        : fixed && domain?.dropZero ? true : domain?.zero ?? true;
    if (ruler) return { min: ruler.domain[0], max: ruler.domain[1], zero, reverse, linear };
    if (axis?.ownScale && domain?.extent) return { min: domain.extent[0], max: domain.extent[1], zero, reverse, linear };
    const decided = design.axes.y;
    const field = axis && !axis.derived ? axis.fields[0] : undefined;
    if (themed && field && !bounds && domain?.zero !== true && decided?.grid.show && decided.tickCount != null
        && unanchoredDots(structure, design, rows)) {
        const values = rows.map((row) => row?.[field]).filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
        const lo = Math.min(...values);
        const hi = Math.max(...values);
        if (values.length && hi > lo) {
            const [min, max] = niceDomain(lo, hi, decided.tickCount);
            return { min, max, zero, reverse, linear };
        }
    }
    return { min: bounds?.min, max: bounds?.max ?? domain?.stackTop, zero, reverse, linear };
}

/** The order of each channel's categories the template draws, faceting included. */
function categoryOrders(
    template: { channels?: string[] },
    structure: ChartStructure,
    encodings: Record<string, ChartEncoding>,
    channelSemantics: Record<string, ChannelSemantics>,
    data: any[],
    semanticTypes: PlanContext['semanticTypes'],
): Partial<Record<string, CategoryOrder>> {
    const drawn = new Set([...(template.channels ?? []), 'column', 'row']);
    const out: Partial<Record<string, CategoryOrder>> = {};
    for (const [channel, encoding] of Object.entries(encodings)) {
        if (!drawn.has(channel)) continue;
        const own = categoryOrder({ channel, encoding, encodings, cs: channelSemantics[channel], data, semanticTypes: semanticTypes ?? {} });
        const stated = channel === 'x' || channel === 'y' ? structure[channel]?.order : undefined;
        const order = stated && (stated.fixed || !own || own.by === 'data') ? stated.order : own;
        if (order) out[channel] = order;
    }
    return out;
}

/** The positional channels a template's skeleton draws whatever the data names, such as a histogram's count. */
function skeletonChannels(skeleton: any): Set<string> {
    const channels = new Set<string>();
    const walk = (node: any): void => {
        if (!node || typeof node !== 'object') return;
        for (const channel of ['x', 'y']) if (node.encoding?.[channel]) channels.add(channel);
        for (const child of [...(node.layer ?? []), ...(node.vconcat ?? []), ...(node.hconcat ?? []), ...(node.concat ?? [])]) walk(child);
        if (node.spec) walk(node.spec);
    };
    walk(skeleton);
    return channels;
}

/**
 * Whether value labels may print. A template that presents values in a column of its own takes
 * them off. The label layer prints one value per mark, read from the data, so a measure axis must
 * read a single field (or count rows); a range, or a measure the chart computes, prints only where
 * the template prints its own values and the author asked.
 */
function valueLabelChoice(
    template: { suppressValueLabels?: boolean; ownsValueLabels?: boolean },
    structure: ChartStructure,
    asked: 'on' | 'off' | undefined,
): 'on' | 'off' | undefined {
    if (template.suppressValueLabels) return 'off';
    const printable = (axis: ChartStructure['x']) => !axis || axis.type !== 'quantitative'
        || (axis.derived === undefined && !axis.range && axis.fields.length > 0) || axis.derived === 'count';
    if (printable(structure.x) && printable(structure.y)) return asked;
    return template.ownsValueLabels && asked === 'on' ? 'on' : 'off';
}

/**
 * An axis's tick labels with pinned values in place of the planned ones. A pinned angle brings
 * its own anchoring; the plan's crowding and overflow notes no longer apply to what was pinned.
 */
function pinAxisLabels(planned: AxisLabelPlan, pin: { fontSize?: number; angle?: number }): AxisLabelPlan {
    const { crowdedFrom, overflowFit, ...rest } = planned;
    const next: AxisLabelPlan = { ...rest };
    if (pin.fontSize !== undefined) next.fontSize = pin.fontSize;
    else if (crowdedFrom !== undefined) next.crowdedFrom = crowdedFrom;
    if (pin.angle !== undefined) {
        next.angle = pin.angle;
        next.align = pin.angle === 0 ? 'center' : 'right';
        next.baseline = Math.abs(pin.angle) >= 90 ? 'middle' : 'top';
        // Names cut to their band were cut for standing straight; turned, they keep their length.
        // A flat trim (wrapped or skipped names cut to their band) does not apply once the names turn.
        if (overflowFit?.trimmed && (overflowFit.step === 'wrap' || overflowFit.step === 'skip') && pin.angle !== 0) {
            if (overflowFit.uncutLimit !== undefined) next.limit = overflowFit.uncutLimit;
            else delete next.limit;
            delete next.lineHeight;
        }
    } else if (overflowFit) {
        next.overflowFit = overflowFit;
    }
    return next;
}

/** Semantic types whose values are codes: read whole or not at all. */
const IDENTIFIER_TYPES = new Set(['ID', 'ZipCode']);

/** The ways x names may take, whether they run as a sequence, and the theme's thresholds; every backend's band labels are planned with these. */
export function xLabelOverflow(theme: ThemeSpec | undefined, chartProperties: Record<string, any> | undefined, channelSemantics: Record<string, any>) {
    const semanticType = channelSemantics.x?.semanticAnnotation?.semanticType;
    const sequence = sequenceKindOf(semanticType);
    // An identifier cut short names nothing: codes are never truncated, whatever the theme allows.
    const code = IDENTIFIER_TYPES.has(semanticType);
    // Dates read as snapshots are each a separate observation: every one keeps its name.
    const overflow = resolveLabelOverflow(theme?.labels, chartProperties?.labelOverflow, sequence ? 'sequence' : 'names')
        .filter((step) => !(channelSemantics.x?.snapshots && step === 'skip'));
    return {
        overflow,
        ...(sequence ? { sequence } : {}),
        ...(theme?.labels?.truncation === 'never' || code ? { noLimit: true } : {}),
        ...(code ? { codes: true } : {}),
        ...(IDENTIFIER_TYPES.has(channelSemantics.y?.semanticAnnotation?.semanticType) ? { rowCodes: true } : {}),
        ...(theme?.labels?.fit ? { fit: theme.labels.fit } : {}),
    };
}

/** Everything a plan reads besides the analysis. */
export interface PlanContext {
    /**
     * The layout on screen, which a resize tries first (its allowance and edits): kept where it still
     * reads well, else weighed against the others with a margin, so the keys and wrap do not flip back
     * and forth as a canvas is dragged across a threshold.
     */
    resume?: LayoutSearch['choice'];
    /** Chart properties after the theme's chart defaults. */
    chartProperties: Record<string, any> | undefined;
    /** Chart properties as the spec states them. */
    authoredProperties: Record<string, any> | undefined;
    /** The spec's semantic types, as it states them. */
    semanticTypes: PlotPlanContext['semanticTypes'];
    /** Compile options after the theme's compile defaults. */
    options: AssembleOptions;
    size: LayoutSize;
    /** The headline and deck the author wrote, as a title. */
    title?: { text: string; subtitle?: string[] };
    /** The figure label or kicker the author wrote, above the headline. */
    label?: string;
    /** Where the data comes from, as the author wrote it: the source line. */
    source?: string | { text: string; href?: string };
    /** The names the author gave fields. */
    fieldDisplayNames?: Record<string, string>;
    /** The chart type the spec names. */
    chartType: string;
    /** The rows in view when a window or a filter narrows them: a subset of the analysis rows. */
    rows?: any[];
    /** Decisions held at the values given. */
    pins?: {
        plot?: { width: number; height: number };
        title?: TitlePlan;
        /** Tick label decisions held at the values given, however crowded the axis. */
        axisLabels?: Partial<Record<'x' | 'y', { fontSize?: number; angle?: number }>>;
        /** The room kept for the furniture, so the rows in view do not move the fitted steps through it. */
        reserve?: FurnitureReserve;
        /** The canvas-fit treatment the chart was opened with, held so a change of rows does not undo it. */
        treatment?: CanvasTreatment;
    };
    /** The theme the chart is drawn in. */
    theme: ThemeSpec | undefined;
    profile: BackendLayoutProfile;
    /**
     * Whether names on a banded axis may wrap onto two lines, widening the band to hold them;
     * `skip` leaves an axis whose labels the template states itself.
     */
    bandLabels?: { skip: (channel: 'x' | 'y') => boolean };
}

/** The marks a template draws, as its static spec states them. */
function templateMarks(template: ChartAnalysis['template']): Set<string> {
    const marks = new Set<string>();
    const visit = (node: any): void => {
        if (!node || typeof node !== 'object') return;
        const mark = typeof node.mark === 'string' ? node.mark : node.mark?.type;
        if (mark) marks.add(mark);
        for (const child of [...(node.layer ?? []), node.spec].filter(Boolean)) visit(child);
    };
    visit(template.template);
    return marks;
}

type PlanAnalysis = Pick<ChartAnalysis, 'channelSemantics' | 'data' | 'convertedData' | 'encodings' | 'template' | 'templateMarkType' | 'staticSeries'>;

/** The headline and deck the chart prints: the author's, else the one its structure states. */
function printedTitle(context: PlanContext, structure: ChartStructure): { text: string; subtitle?: string[] } | undefined {
    return context.title ?? (structure.title !== undefined ? { text: structure.title } : undefined);
}

/**
 * The layout plan: planned once, then, where the chart will not read well in its canvas, planned
 * again under the canvas-fit treatments (see {@link fitToCanvas}).
 */
export function planLayout(analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    const start = layoutsPlanned;
    const planned = planLayoutOnceOrSearch(analysis, context);
    return { ...planned, warnings: withOverflowNeeds(planned, analysis, context), layoutsPlanned: layoutsPlanned - start };
}

/**
 * The overflow warnings of the plan kept, each with the extent its drawing would need to show every
 * value at the step it drew: a cut axis is as many bands longer as it cut (less the placeholder band
 * naming them), a grid that dropped panels as many rows (or columns) of panels larger.
 */
function withOverflowNeeds(plan: LayoutPlan, analysis: PlanAnalysis, context: PlanContext): ChartWarning[] {
    const cuts = plan.layout.truncations ?? [];
    if (!plan.warnings.some((warning) => warning.code === 'overflow')) return plan.warnings;
    const parts = canvasParts(plan, analysis.channelSemantics, context, boxOf(context), true);
    const estimate = judgeCanvas(parts);
    const drawing = estimate.drawing;
    const facet = plan.layout.facet;
    return plan.warnings.map((warning) => {
        if (warning.code !== 'overflow' || warning.total === undefined || warning.shown === undefined) return warning;
        const more = warning.total - warning.shown;
        if (more <= 0) return warning;
        const channel = warning.channel;
        if (channel === 'x' || channel === 'y') {
            const step = channel === 'x' ? plan.layout.xStep : plan.layout.yStep;
            const placeholder = cuts.some((cut) => cut.channel === channel) ? 1 : 0;
            if (!(step > 0)) return warning;
            const side = channel === 'x' ? 'width' : 'height';
            return { ...warning, needed: { [side]: Math.ceil(drawing[side] + (more - placeholder) * step) } };
        }
        if ((channel === 'column' || channel === 'row') && facet) {
            const grid = parts.grid;
            const wrapped = channel === 'column' && !analysis.channelSemantics.row?.field;
            const rowsDown = channel === 'row' || wrapped;
            const extra = wrapped
                ? Math.ceil(warning.total / Math.max(1, facet.columns)) - facet.rows
                : more;
            if (extra <= 0) return warning;
            const perRow = estimate.panel.height + grid.gapY + (grid.everyRow ?? 0) + (grid.betweenRows ?? 0);
            const perColumn = estimate.panel.width + grid.gapX + (grid.everyColumn ?? 0);
            return {
                ...warning,
                needed: rowsDown ? { height: Math.ceil(drawing.height + extra * perRow) } : { width: Math.ceil(drawing.width + extra * perColumn) },
            };
        }
        return warning;
    });
}

function planLayoutOnceOrSearch(analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    const held = context.pins?.treatment;
    if (held) return placeTitle(planLayoutOnce(analysis, withTreatment(context, held, boxOf(context))), analysis, context);
    const plan = planLayoutOnce(analysis, context);
    if (searches(plan, analysis, context)) return searchLayout(plan, analysis, context);
    return placeTitle(containInCanvas(fitToCanvas(plan, analysis, context), analysis, context), analysis, context);
}

/**
 * Whether the first-layout search runs: where the host states a canvas and the fit may edit the chart,
 * on a single view or small multiples of one (a facet by row or column field, not a template's own
 * grid) whose allowance the author has not fixed, and which no change of rows holds.
 */
function searches(plan: LayoutPlan, analysis: PlanAnalysis, context: PlanContext): boolean {
    const options = context.options;
    const semantics = analysis.channelSemantics;
    const multiples = Boolean(plan.layout.facet && !analysis.template.composite && (semantics.column?.field || semantics.row?.field));
    return Boolean(context.size.canvasSize) && options?.canvasFit !== 'off' && options?.layoutSearch !== 'off'
        && options?.facetFixedPadding == null && (multiples || (!plan.composite && !plan.layout.facet))
        && !(context.pins?.plot || context.pins?.title || context.pins?.reserve);
}

/** The facet a plan's views repeat, where they repeat one. */
function facetNodeOf(node: ViewNode | undefined): Extract<ViewNode, { kind: 'facet' }> | undefined {
    if (!node || node.kind === 'view') return undefined;
    if (node.kind === 'facet') return node;
    for (const child of node.children) { const found = facetNodeOf(child); if (found) return found; }
    return undefined;
}

/**
 * The first-layout search. The chart was laid out with a fixed allowance for what stands around its
 * plot (`facetFixedPadding`), never measured; that layout's furniture is measured and it is laid out
 * again with that as its allowance (P1). Where P1 reads well — no flag, within its canvas, its plot
 * readable, no name cut — it is kept: two layouts, often fewer than the fit takes. Otherwise the search
 * tries the canvas fit on P1 (F1), today's layout — the fixed allowance and the fit (T), so the chart is
 * never worse than it was — and, where F1 changed the layout outright, a second round following it
 * (P2, F2), at most {@link MOST_LAYOUTS} in all. Each is scored by how well it reads as shown
 * (`scoreLayout`) and the best is kept. A resize first tries the layout on screen (`resume`), and
 * another replaces it only by a margin.
 */
function searchLayout(probe: LayoutPlan, analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    const box = boxOf(context);
    const gap = context.options?.facetGap ?? (context.profile.fallbacks.facetGap as number | undefined) ?? 0;
    // The gaps the layout sets between panels, which it shares out with them.
    const gapX = context.options?.facetGapColumn ?? gap;
    const gapY = context.options?.facetGapRow ?? gap;
    const fixed = (context.profile.fallbacks.facetFixedPadding as Size | undefined) ?? { width: 0, height: 0 };
    const judge = (plan: LayoutPlan, under: PlanContext) => judgeCanvas(canvasParts(plan, analysis.channelSemantics, under, box));
    const keyEdge = (plan: LayoutPlan) => plan.legend.layout?.keys.find(Boolean)?.orient;
    const houseEdge = keyEdge(probe);
    const names = (plan: LayoutPlan) => (plan.legend.keyInputs ?? []).reduce((sum, key) => sum + (key?.labels?.length ?? 0), 0);
    const cut = (plan: LayoutPlan) => (plan.legend.layout?.keys ?? []).reduce((sum, key) => sum + (key?.cut ?? 0), 0);
    // Every layout planned for measured furniture keeps the plot's shape as the aspect guard keeps a
    // refitted one: between its first layout's, its base's and its banked ideal, within the guard's
    // margin, the room it frees left unused. Today's layout (T) holds its own way, by the guard.
    const baseShape = context.size.baseSize.width / Math.max(1, context.size.baseSize.height);
    const hold = {
        ...shapeHold(probe.plot.width / Math.max(1, probe.plot.height), baseShape, probe.layout.idealAspect),
        xStep: probe.layout.xStep, yStep: probe.layout.yStep,
    };
    const under = (budget: Size, treatment?: CanvasTreatment): PlanContext => ({
        ...context, options: { ...context.options, facetFixedPadding: budget, shapeHold: hold, ...(treatment ? { canvasTreatment: treatment } : {}) },
    });
    type Tried = LayoutTry & { plan: LayoutPlan; under: PlanContext; estimate: CanvasFitEstimate };
    const tries: Tried[] = [];
    let layouts = 1;
    const plannedBefore = layoutsPlanned - 1;
    let lastMark = layoutsPlanned;
    // The shape Flint designed the plot at, before what stands around it took its room: a layout that
    // flattens or stretches the plot to fill the canvas reads as another chart.
    // Labels a layout turns that the first layout kept flat: a smaller room never turns names to fit.
    const turned = (plan: LayoutPlan) => (['x', 'y'] as const).filter((channel) => Math.abs(plan.axisLabels[channel]?.angle ?? 0) >= 1).length;
    const flatAtFirst = turned(probe);
    // Small multiples: every panel counts, and the grid's shape; a panel's shape is held near the base's,
    // the shape the chart is designed at, not the first layout's, which its wrap may have squeezed.
    const panels = facetNodeOf(probe.views)?.panels;
    const gridOf = (plan: LayoutPlan) => (plan.layout.facet && panels ? { columns: plan.layout.facet.columns, rows: plan.layout.facet.rows, panels } : undefined);
    const shapeOf = panels ? context.size.baseSize : probe.plot;
    const asked = askedBounds(context.options?.plotAspect);
    const scoreOf = (plan: LayoutPlan, estimate: CanvasFitEstimate, treatment?: CanvasTreatment) => scoreLayout({
        estimate, box, cut: cut(plan), names: names(plan), treatment, shapeOf,
        ...(asked && plan.structure.x && plan.structure.y ? { shape: asked } : {}),
        keyMoved: Boolean(houseEdge && keyEdge(plan) && keyEdge(plan) !== houseEdge),
        turned: Math.max(0, turned(plan) - flatAtFirst),
        ...(gridOf(plan) ? { grid: gridOf(plan)! } : {}),
    });
    // The allowance a layout's furniture asks for, its grid's panels and gaps apart.
    const allowanceOf = (plan: LayoutPlan, estimate: CanvasFitEstimate) => measuredAllowance(estimate, { x: gapX, y: gapY }, CONTAIN_MARGIN,
        { columns: plan.layout.facet?.columns ?? 1, rows: plan.layout.facet?.rows ?? 1 });
    const tried = (name: LayoutTryName, plan: LayoutPlan, at: PlanContext, budget?: Size, stated?: CanvasTreatment): Tried => {
        const estimate = judge(plan, at);
        // What it was laid out with, and what its own fit then added.
        const own = plan.canvasFit?.treatment;
        const treatment = stated && own ? { ...stated, ...own } : stated ?? own;
        const entry: Tried = {
            name, plan, under: at, estimate, planned: layoutsPlanned - lastMark,
            score: scoreOf(plan, estimate, treatment),
            plot: { width: Math.round(plan.plot.width), height: Math.round(plan.plot.height) },
            drawing: { width: Math.round(estimate.drawing.width), height: Math.round(estimate.drawing.height) },
            ...(plan.layout.facet ? { columns: plan.layout.facet.columns } : {}),
            ...(budget ? { budget } : {}), ...(treatment ? { treatment } : {}),
        };
        tries.push(entry);
        lastMark = layoutsPlanned;
        return entry;
    };
    const keep = (best: Tried): LayoutPlan => {
        // A page showing the search's steps asks for one of its tries by name; the best is kept otherwise.
        const asked = context.options.layoutSearchTry;
        const chosen = (asked && tries.find((entry) => entry.name === asked)) || best;
        const placed = placeTitle(chosen.plan, analysis, chosen.under);
        const carried = carriedTreatment(chosen.treatment, false);
        const layoutSearch: LayoutSearch = {
            tries: tries.map(({ plan: _plan, under: _under, estimate: _estimate, ...entry }) => entry),
            first: { width: Math.round(probe.plot.width), height: Math.round(probe.plot.height) },
            chosen: chosen.name, layouts, planned: layoutsPlanned - plannedBefore, warm: Boolean(context.resume?.treatment),
            choice: { budget: chosen.budget ?? fixed, ...(carried ? { treatment: carried } : {}) },
        };
        return { ...placed, layoutSearch };
    };
    const drawable = (entry: Tried) => entry.plot.width >= 1 && entry.plot.height >= 1 && Number.isFinite(entry.score.score);
    // Keys beside the plot past a quarter of the canvas's width: wrapping their names, or setting them above
    // it, may give the plot room, so a layout so keyed is weighed against the fit and today's layout before
    // it is kept; a small multiple tries them above it (K).
    const wideKeys = (estimate: CanvasFitEstimate) => (estimate.parts?.reserve.sideKeys ?? 0) > box.width * SIDE_KEYS_SHARE;
    const clean = (entry: Tried) => drawable(entry) && readsClean(entry.estimate, entry.score, SOFT_FIT_SCALE) && !wideKeys(entry.estimate);
    // A layout as the canvas holds it. Its furniture, measured on another layout, may change with the
    // plot (labels a narrower plot wraps or turns, keys that flow anew): where it runs past its canvas
    // it is measured once more and laid out again, and what still runs past is laid out within the
    // canvas as the fit's are.
    const settled = (measuredFirst: Size, from: LayoutPlan, treatment?: CanvasTreatment, rekeyed = false): { plan: LayoutPlan; at: PlanContext; budget: Size } => {
        let budget = measuredFirst;
        let at = under(budget, treatment);
        let plan = planLayoutOnce(analysis, at);
        const measure = () => {
            const drawn = drawnEstimate(plan, analysis, at, box);
            return { own: allowanceOf(plan, drawn), over: SIDES.some((side) => drawn.drawing[side] > box[side] + CONTAIN_TOLERANCE) };
        };
        const first = measure();
        if (first.own && first.over && SIDES.some((side) => first.own![side] > budget[side])) {
            budget = { width: Math.max(budget.width, first.own.width), height: Math.max(budget.height, first.own.height) };
            at = under(budget, treatment);
            plan = planLayoutOnce(analysis, at);
        }
        // Its furniture smaller than the allowance it was laid out with — a headline a wider drawing
        // breaks onto fewer lines, or the larger of two allowances, keys above the plot in one and beside
        // it in the other — the plot leaves room unused: given back, once.
        const settledOwn = measure();
        if (settledOwn.own && !settledOwn.over && SIDES.some((side) => settledOwn.own![side] < budget[side] - UNDERFILL)) {
            budget = { width: Math.min(budget.width, settledOwn.own.width), height: Math.min(budget.height, settledOwn.own.height) };
            at = under(budget, treatment);
            plan = planLayoutOnce(analysis, at);
        }
        // Its keys standing on another edge than in the layout its furniture was measured on (a narrower
        // plot lets them rise above it; the containment moves them), the plot still leaves room for them
        // where they stood: measured with the keys where they now stand, it is laid out once more — before
        // the containment where the keys moved already, so it is not run twice.
        const sideOf = (edge: string | undefined) => (edge === 'top' || edge === 'bottom' ? edge : edge ? 'side' : undefined);
        const was = sideOf(keyEdge(from));
        const rekey = (edge: string | undefined) => {
            if (rekeyed || !edge || edge === was) return undefined;
            const keys: CanvasTreatment = { ...treatment, keys: edge as 'side' | 'top' | 'bottom' };
            const first = planLayoutOnce(analysis, under(budget, keys));
            const allowance = allowanceOf(first, drawnEstimate(first, analysis, under(budget, keys), box));
            return allowance ? settled(allowance, first, keys, true) : undefined;
        };
        const early = rekey(sideOf(keyEdge(plan)));
        if (early) return early;
        const contained = containInCanvas(plan, analysis, at);
        return rekey(sideOf(keyEdge(contained))) ?? { plan: contained, at, budget };
    };

    // The allowance keeps the margin a contained drawing keeps from its canvas's edge, for what the estimate misses.
    const drawnFirst = drawnEstimate(probe, analysis, context, box);
    const measured = allowanceOf(probe, drawnFirst);
    if (!measured) return placeTitle(containInCanvas(fitToCanvas(probe, analysis, context), analysis, context), analysis, context);
    // A resize: the arrangement on screen first — the edits it was drawn with, its furniture measured anew
    // at this size — kept where it still reads well. Without edits it is the first layout below.
    let warm: Tried | undefined;
    const resumed = context.resume?.treatment;
    if (resumed) {
        const round = settled(measured, probe, resumed);
        warm = tried('warm', round.plan, round.at, round.budget, resumed);
        layouts++;
        if (clean(warm)) return keep(warm);
    }
    if (panels) return searchMultiples();
    // Where the first layout stands within its canvas and the measured allowance would give no side
    // the plot fills more room, P1 would only draw it again: the first layout is reused, and today's
    // layout is then the fit on it.
    const roomOf = (allowance: Size) => ({ width: box.width - allowance.width - gap, height: box.height - allowance.height - gap });
    const was = roomOf(fixed);
    const now = roomOf(measured);
    // A plot larger than the room the allowance left it sizes itself its own way (a pie, a calendar's
    // cells, bands at their least step): no allowance governs it — except an axis already cut, whose
    // count the room sets. And furniture that leaves the plot less than half its floor is for the fit's
    // edits to lighten, not to measure. Either is laid out as today.
    const cutAlong = (side: 'width' | 'height') => (probe.layout.truncations ?? []).some((cut) => cut.channel === (side === 'width' ? 'x' : 'y'));
    if (SIDES.some((side) => (probe.plot[side] > was[side] + 1 && !cutAlong(side)) || now[side] < LAYOUT_COSTS.search.plotFloor / 2)) {
        return placeTitle(containInCanvas(fitToCanvas(probe, analysis, context), analysis, context), analysis, context);
    }
    const reused = SIDES.every((side) => drawnFirst.drawing[side] <= box[side] + CONTAIN_TOLERANCE
        && !(now[side] > was[side] + 1 && probe.plot[side] >= was[side] - 1));
    const laid = reused ? undefined : settled(measured, probe);
    const first = laid?.at ?? context;
    const p1 = laid ? tried('P1', laid.plan, first, laid.budget) : tried('P1', containInCanvas(probe, analysis, context), context);
    // A room the planner could not lay a plot in (names that stand beside the bars where the room widened) is no layout.
    if (!drawable(p1)) return placeTitle(containInCanvas(fitToCanvas(probe, analysis, context), analysis, context), analysis, context);
    if (!reused) layouts++;
    if (clean(p1)) return keep(p1);

    const f1 = tried('F1', containInCanvas(fitToCanvas(p1.plan, analysis, first), analysis, first), first, laid?.budget);
    layouts++;
    const today = reused ? undefined : tried('T', containInCanvas(fitToCanvas(probe, analysis, context), analysis, context), context);
    if (today) layouts++;
    // A second round follows the fit on P1; where today's layout already reads clearly better than both
    // of the first, following it further rarely overtakes it.
    const todayLeads = Boolean(today && drawable(today) && today.score.score > Math.max(p1.score.score, f1.score.score) + SECOND_ROUND_GAP);
    if (!todayLeads && layouts + 2 <= MOST_LAYOUTS && changedOutright({ plot: p1.plot, keyEdge: keyEdge(p1.plan) }, { plot: f1.plot, keyEdge: keyEdge(f1.plan), treatment: f1.treatment })) {
        const carried = carriedTreatment(f1.treatment);
        const budget = allowanceOf(f1.plan, drawnEstimate(f1.plan, analysis, first, box));
        if (budget) {
            const round = settled(budget, f1.plan, carried);
            const p2 = tried('P2', round.plan, round.at, round.budget, carried);
            if (drawable(p2)) tried('F2', containInCanvas(fitToCanvas(p2.plan, analysis, round.at), analysis, round.at), round.at, round.budget, carried);
            layouts += 2;
        }
    }
    return keep(best());

    /** A layout with its keys moved above the panels (K), measured from its own first layout. */
    function treatedTry(name: 'K', treatment: CanvasTreatment): Tried | undefined {
        const first = planLayoutOnce(analysis, withTreatment(context, treatment, box));
        const allowance = allowanceOf(first, drawnEstimate(first, analysis, withTreatment(context, treatment, box), box));
        if (!allowance) return undefined;
        const round = settled(allowance, first, treatment);
        layouts += 2;
        return tried(name, round.plan, round.at, round.budget, treatment);
    }

    function best(): Tried {
        const margin = (entry: Tried) => (drawable(entry) ? entry.score.score + (entry === warm ? LAYOUT_COSTS.search.hysteresis : 0) : -Infinity);
        return tries.reduce((kept, entry) => (margin(entry) > margin(kept) ? entry : kept));
    }

    /**
     * Small multiples: laid out with their furniture measured (P1), the panels wrapping as the room
     * leaves them; for a wrapped facet whose columns the author left open, at the wrap whose grid best
     * fills the room the furniture leaves (W) — panels keep near their base's shape, so the grid's shape
     * follows its columns and rows; and, where keys beside the panels take a quarter of the canvas's
     * width, with the keys above them (K), measured from their own first layout. Where none reads well,
     * the fit on the best, and today's layout (T). The best is kept.
     */
    function searchMultiples(): LayoutPlan {
        const semantics = analysis.channelSemantics;
        const wrapped = Boolean(semantics.column?.field && !semantics.row?.field);
        const authored = resolveFacetColumnsOption(context.authoredProperties);
        const S = LAYOUT_COSTS.search;
        // Wrapped as the room leaves the panels, never into more rows than a grid reads in. Where the
        // first layout stands within its canvas and its furniture asks nearly as much as the fixed
        // allowance, the panels would gain too little room to lay them out again: the first layout is P1.
        const free = wrapped && authored == null;
        const reused = SIDES.every((side) => drawnFirst.drawing[side] <= box[side] + CONTAIN_TOLERANCE && measured![side] >= fixed[side] - FACET_GAIN)
            && (!free || probe.layout.facet!.rows <= S.mostRows);
        let laid = reused ? { plan: probe, at: context, budget: undefined } : settled(measured!, probe);
        let asked: CanvasTreatment | undefined;
        if (free && (laid.plan.layout.facet?.rows ?? 1) > S.mostRows) {
            asked = { columns: Math.ceil(panels! / S.mostRows) };
            laid = settled(measured!, probe, asked);
        }
        const p1 = tried('P1', laid.plan, laid.at, laid.budget, asked);
        if (!reused) layouts++;
        if (clean(p1)) return keep(p1);
        const p1Columns = p1.plan.layout.facet?.columns ?? 1;
        if (free && panels! > 1) {
            // The room the furniture leaves the grid, and the shape panels at the base's shape give each wrap.
            const room = { width: Math.max(1, box.width - measured!.width), height: Math.max(1, box.height - measured!.height) };
            const panelShape = context.size.baseSize.width / Math.max(1, context.size.baseSize.height);
            const fits = (columns: number) => {
                const rows = Math.ceil(panels! / columns);
                return Math.abs(Math.log((columns * panelShape) / rows / (room.width / room.height))) + S.empty * (columns * rows - panels!) / panels!;
            };
            const other = Array.from({ length: Math.min(panels!, S.mostColumns) }, (_, index) => index + 1)
                .filter((columns) => columns !== p1Columns && Math.ceil(panels! / columns) <= S.mostRows)
                .sort((a, b) => fits(a) - fits(b))[0];
            if (other !== undefined && fits(other) < fits(p1Columns)) {
                // Held as asked: laid out for less room, the panels would otherwise wrap anew.
                const round = settled(measured!, probe, { columns: other });
                tried('W', round.plan, round.at, round.budget, { columns: other });
                layouts++;
            }
        }
        if (wideKeys(drawnFirst)) treatedTry('K', { keys: 'top' });
        const leading = best();
        if (clean(leading)) return keep(leading);
        tried('F1', fitToCanvas(leading.plan, analysis, leading.under), leading.under, leading.budget, carriedTreatment(leading.treatment));
        tried('T', fitToCanvas(probe, analysis, context), context);
        layouts += 2;
        return keep(best());
    }
}

/** How far past its canvas, in px, a drawing may run and still count as within it. */
const CONTAIN_TOLERANCE = 0.5;
/** The px a layout's own furniture may fall short of the allowance it was laid out with before the room is given back. */
const UNDERFILL = 8;
/** Under `titleWrap`, the least share of the canvas a title spans, however narrow the drawing. */
const TITLE_WRAP_FLOOR = 0.6;
/** Under `titleWrap`, the least width in px a title spans, however narrow the drawing. */
const TITLE_WRAP_MIN_WIDTH = 320;
/** Under `titleWrap`, how far a title may run past the drawing before it wraps, as a ratio of the drawing. */
const TITLE_WRAP_OVERHANG = 1.15;
/** The px a contained drawing keeps clear of its canvas's edge, for what the estimate misses and the renderer's rounding. */
const CONTAIN_MARGIN = 4;
/** How many times, at most, a chart is laid out again to bring its drawing within the canvas. */
const CONTAIN_ROUNDS = 6;
/** How far today's layout must read better than the first round's for the search to skip a second round. */
const SECOND_ROUND_GAP = 0.05;
/** The px short of its canvas, less the margin, a contained drawing may stand for the search to stop at it. */
const CONTAIN_SNUG = 6;
/** The least room a chart is laid out for, each way, as a share of its canvas. */
const CONTAIN_FLOOR = 0.5;
/** How much less a round must have its drawing shrunk than the best before it, to replace it. */
const CONTAIN_GAIN = 0.01;
/** The least share of each side of its plot a chart gives up to stay within its canvas. */
const CONTAIN_PLOT_FLOOR = 0.5;

/**
 * The edge the keys are held at, where they all stand at one and setting them there again changes
 * nothing: a smaller plot would otherwise move a row of keys too wide for it beside the plot, and a
 * drawing laid out smaller to fit its canvas would come out wider.
 */
function keysHeld(plan: LayoutPlan): CanvasTreatment['keys'] {
    const layout = plan.legend.layout;
    const inputs = plan.legend.keyInputs ?? [];
    const laid = (layout?.keys ?? []).map((key, index) => (key && inputs[index] && !inputs[index]!.fixed ? key.orient : undefined)).filter(Boolean);
    const edges = new Set(laid);
    if (!layout || edges.size !== 1) return undefined;
    const edge = [...edges][0];
    if (edge === 'right') return 'side';
    // Keys held above or below stand in a row there: only where they already do.
    const row = laid.length === 1 || layout.edges.some((at) => at.orient === edge && at.direction === 'horizontal');
    return (edge === 'top' || edge === 'bottom') && row ? edge : undefined;
}

type Size = { width: number; height: number };
const SIDES = ['width', 'height'] as const;

/**
 * Holds the drawing within the canvas the host states. A canvas-fit pass rebalances what stands
 * around the plot, but leaves a chart that still reads well drawn somewhat larger than its box, for
 * the host to scale the whole drawing down. Where the host states a canvas, the chart is laid out
 * again for a smaller room — the edits the pass chose kept, its keys at the edge they stood at — so
 * the plot gives up the room and the keys, labels and title stand inside the canvas. The room is
 * searched for each way the drawing ran past: smaller by what it ran past, then halfway between the
 * largest that fitted and the smallest that did not, a few rounds. The plot never gives up more than
 * {@link CONTAIN_PLOT_FLOOR} of a side, no value is cut and no label turned for the room: a chart
 * whose keys or labels take nearly all its canvas is brought nearer, not within, and the host scales
 * what is left.
 */
/**
 * The drawing as the renderer sets it, for the containment and the search's allowance: the padding the
 * backend draws (a house's own, else the renderer's default), and a y label on the plot's top edge half
 * above it (the reserve's `rulerTop`). Series-end names stand past the plot only at the ends of lines
 * run across it: down the page they head the runs, and on areas they stand inside the bands.
 */
function drawnEstimate(planned: LayoutPlan, analysis: PlanAnalysis, context: PlanContext, box: Size): CanvasFitEstimate {
    const parts = canvasParts(planned, analysis.channelSemantics, context, box, true);
    const across = !planned.design.bound.measureChannels.includes('x') || planned.design.bound.measureChannels.includes('y');
    const namesPast = across && planned.structure.marks.some((mark) => mark === 'line' || mark === 'trail');
    const { seriesEnd, ...rest } = parts.reserve.parts;
    return judgeCanvas({
        ...parts,
        ...(seriesEnd && !namesPast ? { reserve: { ...parts.reserve, width: parts.reserve.width - seriesEnd, parts: rest } } : {}),
        padding: context.theme ? planned.design.layout?.padding : undefined,
    });
}

function containInCanvas(plan: LayoutPlan, analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    const box = context.size.canvasSize;
    const holding = Boolean(context.pins?.plot || context.pins?.title || context.pins?.reserve);
    if (!box || context.options?.canvasFit === 'off' || holding || plan.composite) return plan;
    // A drawing whose furniture the plan cannot measure is left as the host scales it.
    if (canvasParts(plan, analysis.channelSemantics, context, box, true).reserve.unmeasured?.length) return plan;
    const drawn = (planned: LayoutPlan) => drawnEstimate(planned, analysis, context, box).drawing;
    const before = drawn(plan);
    const runsPast = (drawing: Size, side: 'width' | 'height', within: number) => drawing[side] - box[side] > within + CONTAIN_TOLERANCE;
    if (!SIDES.some((side) => runsPast(before, side, 0))) return plan;
    // What the host shrinks a drawing by to show it within the canvas — less a margin, for what the
    // estimate misses and the renderer's rounding.
    const shrink = (drawing: Size) => Math.min(1, ...SIDES.map((side) => (box[side] - CONTAIN_MARGIN) / (drawing[side] || 1)));
    const within = (drawing: Size) => shrink(drawing) >= 1;
    let fitted: CanvasTreatment = { ...plan.canvasFit?.treatment };
    let held = fitted.keys ? undefined : keysHeld(plan);
    // A round keeps the plot past its floor, every value the chart showed, and its labels as they
    // stood: a smaller room must not cut more values from a banded axis or the keys, nor turn labels
    // the chart kept flat — the host scaling the drawing reads better than names set on end.
    const omitted = (planned: LayoutPlan) => (planned.layout.truncations ?? []).reduce((sum, cut) => sum + cut.omittedCount, 0);
    const turned = (planned: LayoutPlan) => (['x', 'y'] as const).map((channel) => Math.abs(planned.axisLabels[channel]?.angle ?? 0));
    const keeps = (planned: LayoutPlan) => SIDES.every((side) => planned.plot[side] >= plan.plot[side] * CONTAIN_PLOT_FLOOR - 0.5)
        && omitted(planned) <= omitted(plan)
        && turned(planned).every((angle, index) => angle <= turned(plan)[index]!);
    type Round = { plan: LayoutPlan; drawing: Size; treatment: CanvasTreatment };
    // A drawing the host shrinks less is better; as little, the larger — more of the canvas used.
    // An estimate a few px either way is no gain: a round must be shrunk a hundredth less to count,
    // unless it stands within the canvas where the other does not.
    const better = (a: Round, b: Round) => (within(a.drawing) && !within(b.drawing))
        || shrink(a.drawing) > shrink(b.drawing) + CONTAIN_GAIN
        || (within(a.drawing) && within(b.drawing) && a.drawing.width * a.drawing.height > b.drawing.width * b.drawing.height);
    const layOut = (room: Size): Round => {
        // A plot the pass laid out in the room the box left gives up as much.
        const space = fitted.plotSpace;
        const plotSpace = space && {
            ...(space.width !== undefined ? { width: Math.max(1, Math.floor(space.width - (box.width - room.width))) } : {}),
            ...(space.height !== undefined ? { height: Math.max(1, Math.floor(space.height - (box.height - room.height))) } : {}),
        };
        const treatment: CanvasTreatment = { ...fitted, ...(plotSpace ? { plotSpace } : {}), contain: { ...room, ...(held ? { keys: held } : {}) } };
        const planned = planLayoutOnce(analysis, withTreatment(context, treatment, box));
        return { plan: planned, drawing: drawn(planned), treatment };
    };
    const original: Round = { plan, drawing: before, treatment: fitted };
    // The best round a search of the room, the sides given, finds.
    const search = (sides: readonly ('width' | 'height')[]): Round => {
        let best = original;
        // The room searched each way: the largest known to fit, the smallest known not to.
        const fits: Size = { width: box.width * CONTAIN_FLOOR, height: box.height * CONTAIN_FLOOR };
        const fails: Size = { ...box };
        const fitOnce = { width: false, height: false };
        const searched = { width: false, height: false };
        for (const side of sides) searched[side] = runsPast(before, side, -CONTAIN_MARGIN);
        let room: Size = { ...box };
        let last = best;
        for (let round = 0; round < CONTAIN_ROUNDS; round++) {
            const next: Size = { ...room };
            for (const side of SIDES) {
                if (!searched[side]) continue;
                const over = last.drawing[side] - (box[side] - CONTAIN_MARGIN);
                // Smaller by what it ran past, not past the smallest known to fit; larger, halfway back.
                next[side] = Math.floor(over > CONTAIN_TOLERANCE ? Math.max(fits[side], room[side] - over) : (fits[side] + fails[side]) / 2);
            }
            if (SIDES.every((side) => Math.abs(next[side] - room[side]) < 1) && round) break;
            room = next;
            last = layOut(room);
            // A room that costs what the chart keeps is too small: the search goes back up.
            const kept = keeps(last.plan);
            for (const side of SIDES) {
                // A side that ran within its canvas may run past it laid out for less room the other way.
                if (!searched[side] && sides.includes(side) && runsPast(last.drawing, side, -CONTAIN_MARGIN)) searched[side] = true;
                if (!searched[side]) continue;
                if (runsPast(last.drawing, side, -CONTAIN_MARGIN)) fails[side] = Math.min(fails[side], room[side]);
                else {
                    fits[side] = Math.max(fits[side], room[side]);
                    if (kept) fitOnce[side] = true;
                }
            }
            if (kept && better(last, best)) best = last;
            // Bounds that meet leave nothing more to search; nor does a round that stands within the
            // canvas and fills it to within a few px on every side searched: a closer room gains less.
            if (SIDES.every((side) => !searched[side] || fails[side] - fits[side] < 2)) break;
            if (kept && best === last && within(last.drawing)
                && SIDES.every((side) => !searched[side] || box[side] - CONTAIN_MARGIN - last.drawing[side] <= CONTAIN_SNUG)) break;
        }
        // Each side fitted in some round, but not both in one: the room each fitted in, together.
        const closing = { width: searched.width ? fits.width : room.width, height: searched.height ? fits.height : room.height };
        if (!within(best.drawing) && SIDES.every((side) => !searched[side] || fitOnce[side]) && SIDES.some((side) => closing[side] !== room[side])) {
            const round = layOut(closing);
            if (keeps(round.plan) && better(round, best)) best = round;
        }
        return best;
    };
    let best = search(SIDES);
    // Room given up one way may cost what the chart keeps where the other way it would not: a
    // drawing that ran past both ways, and that the search left past, is searched for each way alone.
    if (!within(best.drawing) && SIDES.every((side) => runsPast(before, side, -CONTAIN_MARGIN))) {
        for (const side of SIDES) {
            const alone = search([side]);
            if (better(alone, best)) best = alone;
        }
    }
    // Keys beside a plot that has given up all it may still stand past the canvas: in a row above
    // the plot they take height the room can spare instead of width it cannot.
    if (!within(best.drawing) && (fitted.keys === 'side' || held === 'side')) {
        const beside = { fitted, held };
        fitted = { ...fitted, keys: 'top' };
        held = undefined;
        const above = search(SIDES);
        if (better(above, best)) best = above;
        else ({ fitted, held } = beside);
    }
    // A drawing brought nearer its canvas, not within, is kept only as much nearer as a gentle edit
    // must bring it, or half the way, where it ran past by less.
    const nearer = shrink(best.drawing) - shrink(before);
    if (best.plan === plan || (!within(best.drawing) && nearer < Math.min(SOFT_FIT_GAIN, (1 - shrink(before)) / 2))) return plan;
    const judged = judgeCanvas(canvasParts(best.plan, analysis.channelSemantics, context, box));
    const result: CanvasFitResult = {
        ...(plan.canvasFit ?? { strategy: context.options?.canvasFit ?? 'auto', before: judgeCanvas(canvasParts(plan, analysis.channelSemantics, context, box)), tried: [] }),
        treatment: best.treatment,
        after: judged,
    };
    const still = SIDES.some((side) => runsPast(best.drawing, side, 0));
    const report: ThemeReport = {
        stage: 'realize', path: 'layout.canvasFit', code: 'canvas-contain',
        message: `the drawing ran past its ${Math.round(box.width)} × ${Math.round(box.height)} canvas (${Math.round(before.width)} × ${Math.round(before.height)}) — laid out for ${Math.round(best.treatment.contain!.width)} × ${Math.round(best.treatment.contain!.height)}, so the plot gives up the room${still ? `; that brings it nearer, not within (${Math.round(best.drawing.width)} × ${Math.round(best.drawing.height)}), for the host to scale` : ''}`,
    };
    // What the fit said carries over: its edit, and a key it set off the house's edges.
    const said = new Set(best.plan.report.map((entry) => `${entry.code}|${entry.message}`));
    const fitReport = plan.report.filter((entry) => (entry.code === 'canvas-fit' || entry.code === 'key-placement-departed')
        && !said.has(`${entry.code}|${entry.message}`));
    return { ...best.plan, canvasFit: result, report: [...best.plan.report, ...fitReport, report] };
}

/**
 * Where a title centred over the plot sits: centred, or, where centred it would run past the
 * drawing's edge — over y labels on one side, keys on the other — the nearest place to centred that
 * keeps it within the drawing, so it adds no width the chart does not have. A title anchored to the
 * start or end, or over several views, is placed by its anchor.
 */
function placeTitle(plan: LayoutPlan, analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    const title = plan.title;
    const anchor = context.theme ? plan.design.title.anchor : 'middle';
    if (!title || anchor !== 'middle' || plan.composite || plan.layout.facet) return plan;
    const headline = printedTitle(context, plan.structure)?.text;
    const width = fittedTitleWidth(title, headline, plan.design, context.theme ? undefined : context.profile.titleSizes);
    if (!width) return plan;
    const { parts } = measureReserve({
        along: { width: true, height: false },
        structure: plan.structure, design: plan.design, themed: Boolean(context.theme), layout: plan.layout,
        channelSemantics: analysis.channelSemantics, axisLabels: plan.axisLabels, axisTitles: plan.axisTitles, axisTitleFit: plan.axisTitleFit,
        domains: plan.domains, rulers: plan.rulers, furniture: plan.furniture, legend: plan.legend,
        title: printedTitle(context, plan.structure), titlePlan: title, rows: plan.rows,
        spacing: context.profile.spacing, measure: context.profile.measureText ?? tableTextMeasurer,
    });
    const footprint = plan.legend.layout?.footprint ?? [];
    const keysAt = (orient: string) => keysBesideWidth(footprint.filter((edge) => edge.orient === orient), plan.legend.layout?.offsets?.right ?? context.profile.spacing.keyOffset);
    const shift = nearestCentredShift(width, {
        left: (parts.yLabels ?? 0) + (parts.yTitle ?? 0) + keysAt('left'),
        plot: plan.plot.width,
        right: keysAt('right') + (parts.seriesEnd ?? 0),
    });
    return shift ? { ...plan, title: { ...title, shift } } : plan;
}

/**
 * The edges a house allows its keys, best first, as grounded for this chart (a variant the theme sets for
 * a kind of chart included): the placement it took and the fallbacks it can draw, the sides of the plot
 * among them. Unset where the theme ranks no placement, which leaves every edge open.
 */
function houseKeyEdges(theme: ThemeSpec | undefined, design: DesignDecisions): LegendPlacement[] | undefined {
    if (!theme?.legend?.placement?.length) return undefined;
    return [design.legend.placement, ...(design.legend.fallbacks ?? [])].filter((p) => p === 'top' || p === 'bottom' || p === 'left' || p === 'right');
}

/** The box a chart is fitted to: the canvas the host states, else the ceiling the base may stretch to. */
function boxOf(context: PlanContext): { width: number; height: number } {
    const stretch = context.options?.maxStretch ?? DEFAULT_MAX_STRETCH;
    return context.size.canvasSize ?? { width: context.size.baseSize.width * stretch, height: context.size.baseSize.height * stretch };
}

/** The context a treatment lays the chart out under; a smaller plot keeps the box it is fitted to. */
function withTreatment(context: PlanContext, treatment: CanvasTreatment, box: { width: number; height: number }): PlanContext {
    const room = treatment.contain;
    // Keys a contained layout holds at their edge are laid out as a fit that sets them there; and the
    // wrap small multiples were laid out at holds under the fit's edits.
    const wrap = context.options?.canvasTreatment?.columns;
    const held = wrap !== undefined && treatment.columns === undefined ? { ...treatment, columns: wrap } : treatment;
    const laid = room?.keys && !held.keys ? { ...held, keys: room.keys } : held;
    const boxAspect = context.options?.boxAspect ?? (box.height > 0 ? box.width / box.height : undefined);
    const options = { ...context.options, ...(boxAspect ? { boxAspect } : {}), canvasTreatment: laid };
    const scale = treatment.plotScale ?? 1;
    if (scale === 1 && !room) return { ...context, options };
    const base = context.size.baseSize;
    const canvas = room ? { width: room.width, height: room.height } : box;
    // A room smaller than the box gives up that much of the base too: a base narrower than its canvas
    // whose keys or labels run the drawing past it would otherwise not shrink until the room passed it.
    const givenUp = (side: 'width' | 'height') => (room ? Math.max(0, box[side] - room[side]) : 0);
    return { ...context, options, size: {
        baseSize: {
            width: Math.max(1, Math.min(canvas.width, Math.round(base.width * scale) - givenUp('width'))),
            height: Math.max(1, Math.min(canvas.height, Math.round(base.height * scale) - givenUp('height'))),
        },
        canvasSize: canvas,
        ...(context.size.requested ? { requested: context.size.requested } : {}),
    } };
}

/** Whether a row of keys above or below the plot runs wider than the chart it spans. */
function rowOverruns(plan: LayoutPlan): boolean {
    return (plan.legend.layout?.overflow ?? []).some((edge) => (edge.orient === 'top' || edge.orient === 'bottom') && edge.width > edge.widthBudget + 1);
}

/** How far a treatment may change the chart area's own shape, as a ratio of aspects. */
const CHART_SHAPE_TOLERANCE = 1.15;

/** The headline and deck shares a canvas-fit pass sets them at: one size down, then a second where one is not enough. */
const TITLE_SCALE = 0.85;
const TITLE_SCALE_DEEP = 0.72;

/** The smallest the axis labels are set: the house's least size, and never under three-quarters of its own. */
function axisLabelFloor(size: number, minSize: number | undefined): number {
    return Math.max(minSize ?? 8, size * 0.75);
}

/** The axis labels at a share of the house's size, to the half px, never past the floor. */
function scaledAxisLabelSize(size: number, scale: number, floor: number): number {
    return Math.max(floor, Math.round(size * scale * 2) / 2);
}

/** The most sizes down a canvas fit tries for axis labels, one px each. */
const LABEL_STEPS = 3;
/**
 * How short a canvas-fit pass keeps long key names: 120 px a column, wrapped onto lines before they
 * are cut. Names down a y axis keep their readable gutter: a cut row name names nothing.
 */
const SHORT_NAMES = { keyWidth: 120 };
/** Keys beside the plot past this share of the canvas's width: the search does not stop at the layout, and tries them above a small multiple's panels (K). */
const SIDE_KEYS_SHARE = 0.25;

/** How much larger a map must be shown for its keys to move to the side it leaves empty: with no theme, and where a theme set their edge. */
const MAP_KEYS_GAIN = 1.1;
const MAP_KEYS_THEMED_GAIN = 1.2;

/**
 * The canvas-fit pass, for charts that will not read well in their box. Three goals, judged on the
 * plan before anything is drawn ({@link judgeCanvas}): the drawing fits its box, legibly; the parts
 * are in balance — the title, keys and chrome do not take the chart area's room, nor labels a
 * panel's; and nothing around the chart bends the drawing badly out of its box's shape (a title and
 * a row of keys above a plot are the theme's design, and are allowed for).
 *
 * A chart that meets them as planned is returned as it is. One that does not is mended with the
 * least edit to it a reader would notice ({@link culpritEdits}): each problem is put down to the
 * parts that cause it, and only their edits are tried — keys in a row on their edge, names wrapped,
 * the title a size down, keys to another edge, the title two sizes down, names wrapped down the y
 * axis set a size or two smaller — one at a time before any
 * two together. Of those that clear, the one that costs least wins: its edit, priced on the
 * planner's one scale ({@link LAYOUT_COSTS}), and what its result still costs in reading, which
 * tells edits alike apart. Where the box cannot hold the chart legibly, the plot comes down,
 * keeping its shape. Where nothing clears it, the edit that helps most, if it reads better for it
 * than it costs. The edges a theme lists for its keys hold here too: of the edits that clear, one that
 * leaves the keys on them wins over one that does not, and a key leaves them only for an edit that
 * clears — said on `legend.placement`. Nothing is cut, no edit shrinks text past legibility, and the chart's own shape is
 * never changed. The pass never lays a chart out larger for the host to shrink: a chart that still
 * overflows its box is drawn at its size, for the reader to scroll or the host to scale.
 */
function fitToCanvas(plan: LayoutPlan, analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    const strategy = context.options?.canvasFit ?? 'auto';
    const box = boxOf(context);
    // A change of rows holds the frame it was opened with; the fit was weighed for the frame.
    const holding = Boolean(context.pins?.plot || context.pins?.title || context.pins?.reserve);
    if (strategy === 'off' || holding || (plan.composite && !plan.layout.facet)) return plan;
    const judge = (planned: LayoutPlan) => judgeCanvas(canvasParts(planned, analysis.channelSemantics, context, box));
    const before = judge(plan);
    const result: CanvasFitResult = { strategy, before, tried: [] };
    // A chart that reads well but is drawn a little larger than its box — the host shrinks it, not
    // past legibility — is mended only by the gentlest edits, and only where they bring it inside.
    const overflowing = !before.flags.length && before.scale < SOFT_FIT_SCALE;
    // A map keeps its shape and grows until one side meets the room: its keys may stand on the side it leaves empty.
    const mapKeys = analysis.template.fillsCanvas === true && !plan.layout.facet && Boolean(plan.legend.layout?.keys.some(Boolean));
    if (!before.flags.length && !overflowing && !mapKeys) return { ...plan, canvasFit: result };

    const keyed = Boolean(plan.legend.layout?.keys.some(Boolean));
    const named = keyed;
    const titled = Boolean(plan.title?.headline || plan.title?.deck);
    const edge = plan.legend.layout?.keys.find(Boolean)?.orient;
    type Tried = { treatment: CanvasTreatment; plan: LayoutPlan; estimate: CanvasFitEstimate; cost: number };
    const tries: Tried[] = [];
    // A treatment may not trade a squeeze for text too small to read.
    const legible = before.scale >= CANVAS_FIT_LIMITS.scale;
    const attempted = new Map<string, Tried>();
    const attempt = (treatment: CanvasTreatment): Tried => {
        const memo = attempted.get(JSON.stringify(treatment));
        if (memo) return memo;
        const planned = planLayoutOnce(analysis, withTreatment(context, treatment, box));
        const estimate = judge(planned);
        const tried = { treatment, plan: planned, estimate, cost: treatmentCost(treatment, edge) };
        // A smaller plot is worth it only where it leaves the text legible; and no treatment may cut a
        // key name the chart as planned kept whole, nor set a row of keys wider than the chart.
        const readable = estimate.scale >= CANVAS_FIT_LIMITS.scale + LEGIBILITY_MARGIN;
        // Names wrapped leave every key where it stood: one moved to another edge is a larger edit.
        const edgeOf = (p: LayoutPlan) => (p.legend.layout?.keys ?? []).map((key) => key?.orient).join('|');
        const moved = Boolean((treatment.names || treatment.rowNames) && !treatment.keys && !treatment.oneKey) && edgeOf(planned) !== edgeOf(plan);
        // One key moved leaves the others where they stood.
        const others = (p: LayoutPlan) => (p.legend.layout?.keys ?? []).map((key, i) => (i === treatment.oneKey?.index ? '' : key?.orient)).join('|');
        const strayed = Boolean(treatment.oneKey) && others(planned) !== others(plan);
        const cuts = (cutsKeyNames(planned) && !cutsKeyNames(plan)) || (rowOverruns(planned) && !rowOverruns(plan)) || moved || strayed;
        // Nor change the chart's own shape: the fit rebalances what is around the chart, not the chart.
        // Labels set smaller shorten the rows they wrapped in, and that is the edit's whole point.
        const shapeOf = (e: CanvasFitEstimate) => e.designed.width / (e.designed.height || 1);
        const reshaped = !treatment.labelScale && Math.abs(Math.log(shapeOf(estimate) / shapeOf(before))) > Math.log(CHART_SHAPE_TOLERANCE);
        // Nor, where the text is already too small, make it smaller still: a flag cleared for smaller text is no mend.
        const smaller = !legible && estimate.scale < before.scale - 0.005;
        if (!cuts && !reshaped && !smaller && ((!legible && !treatment.plotScale) || readable)) tries.push(tried);
        result.tried.push({ treatment, label: describeTreatment(treatment), excess: estimate.excess, cost: tried.cost, flags: estimate.flags });
        attempted.set(JSON.stringify(treatment), tried);
        return tried;
    };
    const score = (tried: { estimate: CanvasFitEstimate; cost: number }) => tried.estimate.excess * 10 + tried.cost;
    // Clear: nothing around the chart squeezes it, and the plot's own shape is no worse for it.
    const clears = (tried: Tried) => !tried.estimate.flags.length && tried.estimate.plotExcess <= before.plotExcess + 0.01 && tries.includes(tried);

    /**
     * A map's keys on the side its shape leaves empty: a map grows until one side meets the room, so
     * keys beside a wide map take width it needs while height goes spare, and keys above a tall one
     * the reverse. Each other edge is tried, and the one that shows the map largest — its plot at the
     * scale the drawing is shown — kept where that is clearly larger: a tenth, or a fifth where a
     * theme set the keys' edge as its house style. Keys the author placed stay.
     */
    function roomierMapKeys(): Tried | undefined {
        const shown = (planned: LayoutPlan, estimate: CanvasFitEstimate) => planned.plot.width * planned.plot.height * Math.min(1, estimate.scale) ** 2;
        const now = shown(plan, before);
        const at = edge === 'left' || edge === 'right' ? 'side' : edge;
        let pick: Tried | undefined;
        let largest = now * (context.theme ? MAP_KEYS_THEMED_GAIN : MAP_KEYS_GAIN);
        for (const to of ['top', 'bottom', 'side'] as const) {
            if (to === at) continue;
            const tried = attempt({ keys: to });
            if (!tries.includes(tried) || tried.estimate.flags.length || cutsKeyNames(tried.plan)) continue;
            const size = shown(tried.plan, tried.estimate);
            if (size > largest) { largest = size; pick = tried; }
        }
        return pick;
    }

    /**
     * The plot laid out again in the room the box leaves it, at the scale the drawing is shown at,
     * once what is around the chart is settled: a continuous side grows into that room (never
     * shrinks — a smaller plot is the fit's own edit), never past its stretch cap (the box's side),
     * and so long as the chart area stays within the looser range of the shapes its base takes on
     * its own. Kept where the text is no smaller, no new
     * kind of problem comes, and the chart reads better: less past its limits, or nearer its box's
     * shape and balance.
     */
    const refitPlot = (from: Tried | undefined): Tried | undefined => {
        const settled = from?.plan ?? plan;
        const estimate = from?.estimate ?? before;
        if (settled.layout.facet || settled.composite || !estimate.flags.length && !(from && estimate.scale < 1)) return undefined;
        const s = Math.min(1, estimate.scale || 1);
        const around = { width: estimate.drawing.width - estimate.area.width, height: estimate.drawing.height - estimate.area.height };
        const labels = { width: estimate.area.width - estimate.panel.width, height: estimate.area.height - estimate.panel.height };
        const base = context.size.baseSize;
        const looser = widenRange(naturalAspectRange(base, { x: box.width / base.width, y: box.height / base.height }), FALLBACK_WIDEN);
        const layout = settled.layout;
        const free = {
            width: layout.xNominalCount === 0 && !layout.xContinuousAsDiscrete,
            height: layout.yNominalCount === 0 && !layout.yContinuousAsDiscrete,
        };
        // The room, in the drawing's own px, the box leaves the plot.
        let width = free.width ? box.width / s - around.width - labels.width : estimate.panel.width;
        let height = free.height ? box.height / s - around.height - labels.height : estimate.panel.height;
        // Never past what the side may stretch to on its own: its base times the box's allowance.
        width = Math.min(width, box.width);
        height = Math.min(height, box.height);
        width = Math.min(Math.max(width, estimate.panel.width), looser.hi * (labels.height + height) - labels.width);
        height = Math.min(Math.max(height, estimate.panel.height), (labels.width + width) / looser.lo - labels.height);
        const grows = (to: number, from: number) => to - from >= Math.max(REFIT_MIN_GROWTH, from * REFIT_MIN_SHARE);
        const plotSpace = {
            ...(free.width && grows(width, estimate.panel.width) ? { width: Math.floor(width) } : {}),
            // A title that breaks takes its lines out of the plot again: the room is the plot's before it does.
            ...(free.height && grows(height, estimate.panel.height) ? { height: Math.floor(height + estimate.designed.height - estimate.panel.height) } : {}),
        };
        if (!plotSpace.width && !plotSpace.height) return undefined;
        const lay = (space: { width?: number; height?: number }) => {
            const treatment: CanvasTreatment = { ...(from?.treatment ?? {}), plotSpace: space };
            const planned = planLayoutOnce(analysis, withTreatment(context, treatment, box));
            const after = judgeCanvas(canvasParts(planned, analysis.channelSemantics, context, box));
            return { treatment, planned, after };
        };
        let laid = lay(plotSpace);
        // Labels set at a size the plot's own size decides may grow with it and overrun the room:
        // the side gives back what they took, once.
        const over = { width: laid.after.drawing.width - box.width / s, height: laid.after.drawing.height - box.height / s };
        if ((plotSpace.width && over.width > 2) || (plotSpace.height && over.height > 2)) {
            laid = lay({
                ...(plotSpace.width ? { width: Math.max(estimate.panel.width, plotSpace.width - Math.max(0, Math.ceil(over.width))) } : {}),
                ...(plotSpace.height ? { height: Math.max(estimate.designed.height, plotSpace.height - Math.max(0, Math.ceil(over.height))) } : {}),
            });
        }
        const { treatment, planned, after } = laid;
        const tried: Tried = { treatment, plan: planned, estimate: after, cost: treatmentCost(treatment, edge) };
        result.tried.push({ treatment, label: describeTreatment(treatment), excess: after.excess, cost: tried.cost, flags: after.flags });
        const noSmaller = after.scale >= estimate.scale - 0.005;
        const nothingNew = after.kinds.every((kind) => estimate.kinds.includes(kind)) && after.plotExcess <= estimate.plotExcess + 0.01;
        const better = after.excess < estimate.excess - 1e-3 || (after.excess <= estimate.excess + 1e-9 && readingCost(after) < readingCost(estimate) - 0.01);
        return noSmaller && nothingNew && better ? tried : undefined;
    };

    if (!before.flags.length) {
        const roomier = mapKeys ? roomierMapKeys() : undefined;
        if (roomier) {
            result.treatment = roomier.treatment;
            result.after = roomier.estimate;
            const report: ThemeReport = {
                stage: 'realize', path: 'layout.canvasFit', code: 'canvas-fit',
                message: `the map is drawn larger with its keys on the side it leaves empty in its ${Math.round(box.width)} × ${Math.round(box.height)} canvas — laid out with ${describeTreatment(roomier.treatment)}`,
            };
            return { ...roomier.plan, canvasFit: result, report: [...roomier.plan.report, report] };
        }
        if (!overflowing) return { ...plan, canvasFit: result };
    }

    let chosen: Tried | undefined;
    // The edits that answer what is wrong, nearest to the chart as planned first: each problem is
    // put down to the parts that cause it, and only their edits are tried — one at a time before any
    // two together. A title is not set smaller for keys that take the width.
    const laid = plan.legend.layout?.keys ?? [];
    const keyList = (plan.legend.keyInputs ?? []).map((key, index) => (key && laid[index] && !key.fixed
        ? { index, orient: laid[index]!.orient, width: laid[index]!.width, height: laid[index]!.height, ...(key.title ? { title: key.title } : {}) }
        : undefined)).filter((key): key is NonNullable<typeof key> => Boolean(key));
    const yType = analysis.channelSemantics.y?.type;
    // Names above their bars have the chart's width: there is no gutter to give them.
    const rowNamed = plan.layout.yNominalCount > 0 && (yType === 'nominal' || yType === 'ordinal') && !plan.rowNames;
    // The air in the header is no part's: blame is weighed on the title's and the keys' own height.
    const layout = plan.legend.layout;
    const headerAir = {
        title: layout?.headerGap ?? 0,
        keys: (layout?.footprint ?? []).filter((edge) => edge.orient === 'top' || edge.orient === 'bottom')
            .reduce((sum, edge) => sum + (layout?.offsets?.[edge.orient as 'top' | 'bottom'] ?? 0), 0),
    };
    // Names down y wrapped onto two lines take rows tall enough for both: smaller, the rows come down with them.
    const houseLabels = plan.axisLabelFontSize;
    const rowsWrapped = rowNamed && houseLabels !== undefined
        && Boolean(plan.layout.yLabel.labelLines?.some((lines) => lines.length > 1));
    const labelSizes = rowsWrapped
        ? { size: houseLabels!, floor: axisLabelFloor(houseLabels!, (context.theme as ThemeSpec | undefined)?.type?.minSize) }
        : undefined;
    const edits = culpritEdits(before, canvasParts(plan, analysis.channelSemantics, context, box), box, {
        keyed, titled, named, edge, keys: keyList, rowNamed, headerAir, labelSizes,
    });
    // The edges a house lists for its keys are the ones it allows: a fit moves keys to another only
    // where nothing within them mends the chart, and says so.
    const listed = houseKeyEdges(context.theme as ThemeSpec | undefined, plan.design) ?? [];
    // Judged by where the keys end up, not what an edit asks: a smaller plot may leave a key no room on its edge.
    const stays = (planned: LayoutPlan) => (planned.legend.layout?.keys ?? [])
        .every((key) => !key || !['top', 'bottom', 'left', 'right'].includes(key.orient) || (listed as string[]).includes(key.orient));
    // A chart already off the house's edges as planned is not held to them.
    const inHouse = (tried: Tried) => !listed.length || !stays(plan) || stays(tried.plan);
    // Nor does the fit ask for keys elsewhere: a key leaves the house's edges only where none holds it.
    const asksAway = (treatment: CanvasTreatment) => {
        const to = treatment.keys ?? treatment.oneKey?.to;
        if (!listed.length || !stays(plan) || !to) return false;
        return to === 'side' ? !listed.includes('right') && !listed.includes('left') : !(listed as string[]).includes(to);
    };
    // …unless, kept on them, the chart could not be shown legibly.
    const elsewhere = { single: edits.single.filter(asksAway), paired: edits.paired.filter(asksAway) };
    edits.single = edits.single.filter((treatment) => !asksAway(treatment));
    edits.paired = edits.paired.filter((treatment) => !asksAway(treatment));
    // Of the edits that clear, the one that costs least: its edit, and what its result still costs
    // in reading — weighed so the result tells apart edits alike, and never makes a larger edit win
    // over a gentler one. Every single edit is weighed; two together only where none clears alone.
    // One that keeps the keys on the house's edges first; another only where none of those clears.
    const settle = (treatments: CanvasTreatment[]): Tried | undefined => {
        const rank = (tried: Tried) => tried.cost + LAYOUT_COSTS.reading * readingCost(tried.estimate);
        let pick: Tried | undefined;
        let away: Tried | undefined;
        for (const treatment of treatments) {
            const tried = attempt(treatment);
            if (!clears(tried)) continue;
            if (inHouse(tried)) { if (!pick || rank(tried) < rank(pick)) pick = tried; }
            else if (!away || rank(tried) < rank(away)) away = tried;
        }
        return pick ?? away;
    };
    if (overflowing) {
        // Keys in a row on their edge, or names wrapped: of those that take the drawing nearer its box
        // with nothing going wrong, one that brings it inside first, then the cheapest. Anything larger
        // is not worth a chart that reads.
        const rank = (tried: Tried) => tried.cost + LAYOUT_COSTS.reading * readingCost(tried.estimate);
        const inside = (tried: Tried) => tried.estimate.scale >= SOFT_FIT_SCALE;
        const better = (tried: Tried, than: Tried) => inside(tried) !== inside(than) ? inside(tried) : rank(tried) < rank(than);
        for (const treatment of edits.single.filter((edit) => treatmentCost(edit, edge) <= GENTLE_EDIT_COST)) {
            const tried = attempt(treatment);
            if (clears(tried) && inHouse(tried) && tried.estimate.scale >= before.scale + SOFT_FIT_GAIN && (!chosen || better(tried, chosen))) chosen = tried;
        }
        if (!chosen) return { ...plan, canvasFit: result };
    } else chosen = settle(edits.single) ?? settle(edits.paired);
    // Where the box cannot hold the chart legibly as it is, the plot comes down, keeping its shape.
    // Keys moved to another edge leave the plot more of the box too: with them there, it comes down less.
    const keysWithPlotAway = (keyEdits: CanvasTreatment[]): Tried | undefined => {
        for (const keyEdit of keyEdits.filter((treatment) => treatment.keys && !treatment.plotScale)) {
            const less = plotFitScale(attempt(keyEdit).estimate, box);
            const tried = less ? attempt({ keys: keyEdit.keys, plotScale: less }) : undefined;
            if (tried && clears(tried)) return tried;
        }
        return undefined;
    };
    const keysWithPlot = (keyEdits: CanvasTreatment[]): Tried | undefined => {
        for (const keyEdit of keyEdits.filter((treatment) => treatment.keys && !treatment.plotScale)) {
            const less = plotFitScale(attempt(keyEdit).estimate, box);
            const tried = less ? attempt({ keys: keyEdit.keys, plotScale: less }) : undefined;
            if (tried && clears(tried) && inHouse(tried)) return tried;
        }
        return undefined;
    };
    if (!chosen) {
        // (A smaller plot that leaves a key no room on the house's edges is no mend here.)
        const plotScale = plotFitScale(before, box);
        if (plotScale) {
            const tried = attempt({ plotScale });
            if (clears(tried) && inHouse(tried)) chosen = tried;
        }
        // Names that wrap leave the plot more of the box: it comes down less.
        const rowEdit = edits.single.find((treatment) => treatment.rowNames);
        const wrapped = !chosen && rowEdit ? attempt(rowEdit) : undefined;
        const lesser = wrapped ? plotFitScale(wrapped.estimate, box) : undefined;
        if (!chosen && rowEdit && lesser) {
            const tried = attempt({ rowNames: rowEdit.rowNames, plotScale: lesser });
            if (clears(tried) && inHouse(tried)) chosen = tried;
        }
        chosen ??= keysWithPlot(edits.single);
    }
    // Nothing reads well even so: the one that helps most for its cost, if any helps enough — within the
    // house's edges; keys leave them only for an edit that clears.
    chosen ??= [...tries].filter(inHouse).sort((a, b) => score(a) - score(b))[0];
    // A treatment that clears every flag is kept; one that only helps, where the chart reads better
    // for it than it costs, and brings no new kind of problem — a drawing too wide made too tall is a
    // trade, not a mend. What is around the chart then settled, the plot is laid out once more in the
    // room the box leaves it — once, never again — and kept only where the chart reads better for it.
    const settled = (pick: Tried | undefined): Tried | undefined => {
        const partial = pick && (pick.estimate.flags.length || pick.estimate.plotExcess > before.plotExcess + 0.01);
        const trades = Boolean(pick?.estimate.kinds.some((kind) => !before.kinds.includes(kind)));
        const kept = !pick || (partial && (trades || score(pick) >= before.excess * 10)) ? undefined : pick;
        return (context.options?.canvasRefit === false ? undefined : refitPlot(kept)) ?? kept;
    };
    chosen = settled(chosen);
    // Kept on the house's edges the chart is shown too small to read: keys elsewhere, where that shows it legibly.
    const legibleAt = CANVAS_FIT_LIMITS.scale + LEGIBILITY_MARGIN;
    const shownAt = (chosen ?? { estimate: before }).estimate.scale;
    if (shownAt < legibleAt && (elsewhere.single.length || elsewhere.paired.length)) {
        const plotScale = plotFitScale(before, box);
        const smaller = plotScale ? attempt({ plotScale }) : undefined;
        const away = settle(elsewhere.single) ?? settle(elsewhere.paired)
            ?? (smaller && clears(smaller) ? smaller : undefined)
            ?? keysWithPlotAway(elsewhere.single)
            ?? elsewhere.single.map(attempt).filter((tried) => tries.includes(tried) && tried.estimate.scale >= legibleAt).sort((a, b) => score(a) - score(b))[0];
        const shown = settled(away);
        if (shown && shown.estimate.scale > shownAt + SOFT_FIT_GAIN) chosen = shown;
    }
    if (!chosen) return { ...plan, canvasFit: result };
    result.treatment = chosen.treatment;
    result.after = chosen.estimate;
    const report: ThemeReport = {
        stage: 'realize', path: 'layout.canvasFit', code: 'canvas-fit',
        message: `the chart did not read well in its ${Math.round(box.width)} × ${Math.round(box.height)} canvas (${before.flags.length ? before.flags.join('; ') : `drawn larger than it, to be shown at ${Math.round(before.scale * 100)}%`}) — laid out with ${describeTreatment(chosen.treatment)}${chosen.estimate.flags.length ? `, which helps but does not clear it (${chosen.estimate.flags.join('; ')})` : ''}`,
    };
    const departure: ThemeReport[] = listed.length && stays(plan) && !stays(chosen.plan) ? [{
        stage: 'realize', path: 'legend.placement', code: 'key-placement-departed',
        message: `a key stands off the house's edges (${listed.join(', ')}): kept on them, the chart would be shown at ${Math.round(shownAt * 100)}%, too small to read`,
    }] : [];
    return { ...chosen.plan, canvasFit: result, report: [...chosen.plan.report, report, ...departure] };
}

/**
 * How wide the drawing runs with its rows of keys above or below the plot, from its left edge past
 * the y labels: a row stands at its anchor along the plot, so one wider than the plot at its start
 * runs past the plot's right edge rather than back over the labels.
 */
function keyRowSpan(plan: LayoutPlan, reserve: FurnitureReserve): number {
    const layout = plan.legend.layout;
    const rows = (layout?.footprint ?? []).filter((edge) => edge.orient === 'top' || edge.orient === 'bottom');
    if (!rows.length) return 0;
    const before = (reserve.parts.yLabels ?? 0) + (reserve.parts.yTitle ?? 0);
    const columns = plan.layout.facet?.columns ?? 1;
    const plot = plan.plot.width * columns + (plan.layout.effectiveFacetGap ?? 10) * Math.max(0, columns - 1);
    return Math.max(...rows.map((row) => {
        const anchor = layout?.edges.find((edge) => edge.orient === row.orient)?.anchor ?? 'start';
        const start = anchor === 'start' ? 0 : anchor === 'end' ? plot - row.width : (plot - row.width) / 2;
        return Math.max(plot, start + row.width) - Math.min(-before, start);
    }));
}

/**
 * What a plan draws, for the canvas-fit judge: its panels, the furniture measured both ways, its
 * chrome. Measured `whole` — to hold the drawing within a stated canvas — it counts a deck printed
 * without a headline, and a row of keys from where it stands along the plot.
 */
function canvasParts(plan: LayoutPlan, channelSemantics: Record<string, ChannelSemantics>, context: PlanContext, box: { width: number; height: number }, whole = false): CanvasParts {
    const reserveInputs = {
        along: { width: true, height: true },
        structure: plan.structure,
        design: plan.design,
        themed: Boolean(context.theme),
        layout: plan.layout,
        channelSemantics,
        axisLabels: plan.axisLabels,
        axisTitles: plan.axisTitles, axisTitleFit: plan.axisTitleFit,
        domains: plan.domains,
        rulers: plan.rulers,
        furniture: plan.furniture,
        legend: plan.legend,
        title: printedTitle(context, plan.structure),
        titlePlan: plan.title,
        // A deck printed with no headline (an axis title the house moves above the plot) is drawn either way.
        deckAlone: true,
        rows: plan.rows,
        spacing: context.profile.spacing,
        measure: context.profile.measureText ?? tableTextMeasurer,
    };
    const measured = measureReserve(reserveInputs);
    const facet = plan.layout.facet;
    const facetGrid = facet ? facetGeometry(plan, channelSemantics, context, measured, (width) => xLabelOverhang(reserveInputs, width)) : undefined;
    const reserve = facetGrid?.reserve ?? measured;
    // The lines a broken title takes, and the chrome, are the drawing's whether or not the plot gives them.
    const brokenTitle = (plan.title?.headline?.lines ? plan.title.headline.taken : 0) + (plan.title?.deckFit?.taken ?? 0);
    const headerRoom = plan.header ? plan.header.edge + plan.header.line : 0;
    const rulesRoom = plan.rules?.room ?? 0;
    const sourceRoom = plan.source?.room ?? 0;
    // A plot sized round its source line gives it nothing.
    const sourceTaken = plan.source?.reserved ? 0 : sourceRoom;
    // Where the plot gives its height to them, the plot drawn is shorter by it.
    const gives = plan.rules?.fromPlot ?? !(plan.layout.yNominalCount > 0);
    const gap = plan.layout.effectiveFacetGap ?? 10;
    // A headline wider than the chart widens the drawing; under `frame: plot` it starts past the y labels.
    const headline = printedTitle(context, plan.structure)?.text;
    const fittedTitle = plan.title && !plan.composite
        ? fittedTitleWidth(plan.title, headline, plan.design, context.theme ? undefined : context.profile.titleSizes) : 0;
    const titleStart = context.theme && plan.design.title.frame === 'plot' && plan.design.title.anchor !== 'middle'
        ? (reserve.parts.yLabels ?? 0) + (reserve.parts.yTitle ?? 0) : 0;
    // A panel of small multiples gives its height as the house realizes it: each piece out of every
    // panel's stated height, never below the least plot height.
    const realized = (height: number) => [plan.title?.headline?.lines ? plan.title.headline.taken : 0, plan.title?.deckFit?.taken ?? 0,
        rulesRoom, headerRoom + sourceTaken, plan.axisLabels.x.timeRowRoom ?? 0].reduce((out, px) => (px ? plotHeightAfter(out, px) : out), height);
    return {
        panel: {
            width: plan.plot.width,
            height: !gives ? plan.plot.height
                : facetGrid ? realized(plan.plot.height)
                    : facet ? plan.plot.height : Math.max(1, plan.plot.height - brokenTitle - rulesRoom - headerRoom - sourceTaken),
        },
        designed: { width: plan.plot.width, height: plan.plot.height },
        grid: facetGrid?.grid ?? { columns: facet?.columns ?? 1, rows: facet?.rows ?? 1, gapX: gap, gapY: gap },
        reserve,
        chrome: { top: brokenTitle + headerRoom + rulesRoom, bottom: sourceRoom },
        keyRowWidth: whole ? keyRowSpan(plan, reserve) : Math.max(0, ...(plan.legend.layout?.footprint ?? []).filter((edge) => edge.orient === 'top' || edge.orient === 'bottom').map((edge) => edge.width)),
        ...(fittedTitle ? { titleWidth: Math.ceil(titleStart + fittedTitle) } : {}),
        // A house pads the drawing its own way; without one, the renderer's default stands.
        padding: context.theme ? plan.design.layout?.padding : undefined,
        box,
        base: context.size.baseSize,
    };
}

/** Vega-Lite's header padding, between a header's labels and the panels, and between its title and its labels. */
const HEADER_LABEL_PADDING = 10;
const HEADER_TITLE_PADDING = 10;
/** Vega-Lite's header sizes where no house sets them. */
const HEADER_LABEL_SIZE = 10;
const HEADER_TITLE_SIZE = 11;
/** The px of room the panels of small multiples must gain, all told, to be laid out again for it. */
const FACET_GAIN = 10;
/** How far a line's stroke stands past a panel's sides, where it runs to the domain's ends; and the marks that do. */
const LINE_FACET_BOUND = 3;
const LINE_MARKS = new Set(['line', 'trail', 'area']);
/** What each row of a row facet takes past its panel and gap: the end of its y ruler, below the panel. */
const ROW_FACET_BOUND = 5;

/** The height a wrapped facet's header takes over each row of panels. */
function facetLabelHeight(design: DesignDecisions, themed: boolean, lines?: HeaderLines): number {
    const header = design.facets.header;
    const labelSize = themed ? header.fontSize ?? HEADER_LABEL_SIZE : HEADER_LABEL_SIZE;
    const labels = !themed || header.show !== false;
    const more = lines ? (lines.count - 1) * lines.lineHeight : 0;
    return labels ? Math.round(labelSize * 1.1 + HEADER_LABEL_PADDING) + more : 0;
}

/** The size a column or wrapped facet's names are drawn at: the house's, or 9px in a grid of more than six. */
function drawnHeaderSize(design: DesignDecisions, themed: boolean, panels: number): number {
    return panels > 6 ? 9 : themed ? design.facets.header.fontSize ?? HEADER_LABEL_SIZE : HEADER_LABEL_SIZE;
}

/**
 * A wrapped grid of one plot's panels whose last row is short: the panels last in their column (the
 * short row, and the row above it past it), which carry the x axis, so no column's ticks stand under
 * an empty slot. Undefined where the last row is full, x axes are the author's own, or none is drawn.
 */
function shortRowColumns(inputs: { columns: number; column?: string; row?: string; rows: readonly any[]; design: DesignDecisions; themed: boolean; independentX: boolean; headerLines?: HeaderLines }): LayoutPlan['shortRowAxes'] {
    const { columns, column, row, rows, design } = inputs;
    if (!column || row || inputs.independentX || !design.axes.x || design.axes.x.label.show === false) return undefined;
    const seen = new Map<string, unknown>();
    for (const value of rows) { const raw = value?.[column]; const key = String(raw); if (!seen.has(key)) seen.set(key, raw); }
    const values = [...seen.values()];
    if (columns < 2 || values.length <= columns || values.length % columns === 0) return undefined;
    return { field: column, labelled: values.slice(values.length - columns), headerRoom: facetLabelHeight(design, inputs.themed, inputs.headerLines) };
}
/** How far a row facet's header stands from its y axis, and its title from its labels, past the paddings. */
const ROW_HEADER_OFFSET = 4;
const ROW_TITLE_GAP = 10;

/**
 * Small multiples as Vega-Lite lays them out, for the estimate: the gaps the plan tells it, row and
 * column; a wrapped facet's header over every row of panels, its field title once above them where
 * shown; a column field's header once above a grid of rows, and a row field's labels and title,
 * turned, beside it, the title holding the y axis's (Flint prints them as one); each column as wide as
 * its panel and its last x label's overhang, as a facet's end labels are not set flush; and each row
 * of a row facet as tall as its panel and its y ruler's end below it.
 */
function facetGeometry(
    plan: LayoutPlan,
    channelSemantics: Record<string, ChannelSemantics>,
    context: PlanContext,
    measured: FurnitureReserve,
    xOverhang: (panelWidth: number) => number,
): { grid: CanvasParts['grid']; reserve: FurnitureReserve } | undefined {
    const facet = plan.layout.facet!;
    const columnField = Boolean(channelSemantics.column?.field);
    const rowField = Boolean(channelSemantics.row?.field);
    if (!columnField && !rowField) return undefined;
    const findGap = (node: ViewNode | undefined): { row: number; column: number } | undefined => {
        if (!node || node.kind === 'view') return undefined;
        if (node.kind === 'facet') return node.gap;
        for (const child of node.children) { const found = findGap(child); if (found) return found; }
        return undefined;
    };
    const gap = findGap(plan.views) ?? gapOf(plan.furniture.facets.spacing, plan.layout.effectiveFacetGap ?? 10);
    const themed = Boolean(context.theme);
    const header = plan.design.facets.header;
    const labelSize = themed ? header.fontSize ?? HEADER_LABEL_SIZE : HEADER_LABEL_SIZE;
    const labelHeight = facetLabelHeight(plan.design, themed, plan.headerLines);
    const titleHeight = !themed || header.fieldTitle ? HEADER_TITLE_SIZE + HEADER_TITLE_PADDING : 0;
    const wrapped = columnField && !rowField;
    const parts: FurnitureReserve['parts'] = { ...measured.parts };
    // Above the panels, once: a wrapped facet's field title; a column field's labels, and its title past them.
    const above = wrapped ? titleHeight : columnField ? labelHeight + (titleHeight ? titleHeight + HEADER_TITLE_PADDING : 0) : 0;
    if (above) parts.facetHeaders = above; else delete parts.facetHeaders;
    // A column field's labels head the grid: the top y label's half past the plot's top stands
    // beside them, not over them, and adds height only where it reaches past them.
    if (above && columnField && !wrapped && parts.rulerTop !== undefined) {
        const past = Math.max(0, parts.rulerTop - above);
        if (past) parts.rulerTop = past; else delete parts.rulerTop;
    }
    let rowHeaders = 0;
    if (rowField) {
        rowHeaders = ROW_HEADER_OFFSET + HEADER_LABEL_PADDING + Math.round(labelSize * 1.05) + ROW_TITLE_GAP + HEADER_TITLE_PADDING + HEADER_TITLE_SIZE;
        delete parts.yTitle;
    }
    // Each column is as wide as what its panels and its x labels draw past the panel's sides: the
    // labels' end, and dots at the domain's ends — on the right, and on the left past the gap before it
    // (the first column's left stands under the y labels).
    const labelPast = xOverhang(plan.plot.width);
    // Where Flint does not rule an axis, Vega rounds its domain out to its ticks, and dots stand within that.
    const niced = (channel: 'x' | 'y') => {
        const domain = plan.domains[channel];
        const extent = domain?.extent;
        if (plan.rulers[channel]?.domain || !extent || plan.structure[channel]?.type !== 'quantitative' || channelSemantics[channel]?.scaleType === 'log') return domain;
        return { ...domain!, extent: niceDomain(extent[0], extent[1], 10) };
    };
    const dots = dotMarkOverhang(plan.structure, { ...plan.domains, x: niced('x'), y: niced('y') }, plan.rulers, channelSemantics, plan.sizes,
        plan.pointSize, pointOutlineWidth(plan.design, plan.pointSize), plan.rows ?? [], plan.plot);
    // A line runs from the domain's first end to its last: its stroke stands past both sides.
    const continuousX = plan.structure.x?.type === 'quantitative' || plan.structure.x?.type === 'temporal';
    const stroke = continuousX && plan.structure.marks.some((mark) => LINE_MARKS.has(mark)) ? LINE_FACET_BOUND : 0;
    const right = Math.max(labelPast, Math.ceil(dots?.right ?? 0), stroke);
    const left = Math.max(Math.ceil(dots?.left ?? 0), stroke);
    return {
        grid: {
            columns: facet.columns, rows: facet.rows, gapX: gap.column + left, gapY: gap.row,
            everyRow: wrapped ? labelHeight : 0,
            everyColumn: right,
            betweenRows: rowField ? ROW_FACET_BOUND : 0,
            rowHeaders,
        },
        reserve: { ...measured, parts },
    };
}

/**
 * The layout plan, as planned once, before the canvas-fit pass. Where a banded axis fits its steps to the room the canvas leaves, the room is
 * the canvas less what the chart draws around its plot: the plan is laid out with none kept, the
 * furniture it decides is measured, and the plot is laid out again with that room kept. One pass
 * of it: steps the kept room narrows may turn their labels, and the turn is not measured again.
 */
/** Layouts planned so far: what the first-layout search reads to report its cost. */
let layoutsPlanned = 0;

function planLayoutOnce(analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    const plan = planLayoutPass(analysis, context);
    // The names' floor was read from the house's type at the base width; they are drawn at the
    // plot's. Where that gives another line, the chart is planned once more on the drawn one.
    const asked = plan.options.nameStep?.y;
    const drawn = plan.design.axes.y?.label.fontSize;
    // Names that may shrink are fitted to the band they get; only names held at their size re-plan.
    if (asked === undefined || drawn === undefined || context.options.nameStep?.y != null || drawn > leastNameSize(context)
        || nameLineStep(drawn) === asked) return plan;
    return planLayoutPass(analysis, { ...context, options: { ...context.options, nameStep: { ...context.options.nameStep, y: nameLineStep(drawn) } } });
}

function planLayoutPass(analysis: PlanAnalysis, context: PlanContext): LayoutPlan {
    layoutsPlanned++;
    const { channelSemantics, data, convertedData, encodings, template, templateMarkType } = analysis;
    const { chartProperties, authoredProperties, options, size, theme, profile } = context;
    const report: ThemeReport[] = [];
    const rowsInView = context.rows ?? convertedData;

    // ═══════════════════════════════════════════════════════════════════════
    // STEP 0a: declareLayoutMode (VL-free template hook)
    // ═══════════════════════════════════════════════════════════════════════

    const declaration: LayoutDeclaration = template.declareLayoutMode
        ? template.declareLayoutMode(channelSemantics, data, chartProperties)
        : {};

    // Auto-detect binnedAxes from template encoding if not declared
    if (!declaration.binnedAxes) {
        const templateEnc = template.template?.encoding;
        if (templateEnc) {
            const binnedAxes: Record<string, boolean | { maxbins?: number }> = {};
            for (const axis of ['x', 'y']) {
                if (templateEnc[axis]?.bin) {
                    // Use chartProperties.binCount (the maxbins cap) when the user
                    // has set one so layout sizing matches the rendered bins; a
                    // value of 0/undefined means "auto" (Vega's default ~10 cap).
                    const propBins = chartProperties?.binCount;
                    if (propBins) {
                        binnedAxes[axis] = { maxbins: propBins };
                    } else if (typeof templateEnc[axis].bin === 'object' && templateEnc[axis].bin.maxbins) {
                        binnedAxes[axis] = templateEnc[axis].bin;
                    } else {
                        binnedAxes[axis] = { maxbins: 10 };
                    }
                }
            }
            if (Object.keys(binnedAxes).length > 0) {
                declaration.binnedAxes = binnedAxes;
            }
        }
    }

    // Merge paramOverrides into effective options
    const effectiveOptions: AssembleOptions = {
        ...profile.defaults,
        ...options,
        ...(declaration.paramOverrides || {}),
    };

    // How much room one category gets is a house decision — a journal that
    // prints three wide boxes and a dashboard that prints thirty thin bars are
    // both right about their own page. A template's band size is a guess made
    // without knowing the house, so the house's number replaces it; a caller
    // who states one outranks both.
    //
    // But a band step is a statement about bar thickness, and where *both* axes
    // are banded there are no bars: the marks are cells, and a cell's size is
    // fixed by the two counts and the room they share. A house that asks for
    // A bar-sized category step would print a grid of stripes. That one the
    // layout keeps.
    const houseBandStep = theme?.layout?.bandStep;
    const houseBandStepFit = theme?.layout?.bandStepFit;
    const cellGrid = declaration.axisFlags?.x?.banded === true
        && declaration.axisFlags?.y?.banded === true;
    // A template may state a floor its read cannot go below (a slopegraph needs
    // its two columns spread wide however compact the house). The house sets
    // the band step, but not below that floor.
    const minBandStep = (declaration.paramOverrides as AssembleOptions | undefined)?.minBandStep;
    if (houseBandStepFit != null && options.bandStepFit == null && !cellGrid) {
        effectiveOptions.bandStepFit = Math.max(0, Math.min(1, houseBandStepFit));
    }
    // A grid's cells are not bars, but a house that lets bands grow into spare room lets them grow a little too.
    if (houseBandStepFit != null && options.cellGrowth == null && cellGrid) {
        effectiveOptions.cellGrowth = Math.max(0, Math.min(1, houseBandStepFit));
    }
    const fitsToRoom = (effectiveOptions.bandStepFit ?? 0) > 0;
    if (houseBandStep && options.defaultBandSize == null && !cellGrid) {
        const step = minBandStep ? Math.max(houseBandStep, minBandStep) : houseBandStep;
        effectiveOptions.defaultBandSize = step;
        // A house that also fits its sparse bands to the room has to be able to
        // pass its own base pitch; the layout's sparse ceiling holds it in.
        if (!fitsToRoom) {
            effectiveOptions.maxBandSize = Math.max(step, effectiveOptions.maxBandSize ?? 0);
        }
        if (minBandStep && step > houseBandStep) {
            report.push({
                stage: 'ground',
                path: 'layout.bandStep',
                code: 'band-step-raised',
                message: `the house gives each category ${houseBandStep}px, but this chart reads only above ${minBandStep}px — held to ${step}px`,
            });
        }
    } else if (houseBandStep && cellGrid) {
        report.push({
            stage: 'ground',
            path: 'layout.bandStep',
            code: 'band-step-not-applied',
            message: `the house asks for ${houseBandStep}px categories, but both axes are banded — the marks are cells, whose size the grid settles, not the house`,
        });
    }

    for (const [key, value] of Object.entries(profile.fallbacks)) {
        const options = effectiveOptions as Record<string, unknown>;
        if (options[key] == null) options[key] = structuredClone(value);
    }

    // Names down a discrete y axis (including point scales without a banded template flag)
    // are each a line of the least type they may be set in: no band is
    // thinner, so neighbouring names never overlap, and the overflow keeps only as many as get that
    // much. Names the house lets shrink (to `type.minSize`) shrink with their band, as they did;
    // names it holds at their size hold the band at their line. Without a theme, names are Vega's
    // 10 px and may shrink to the default least size (8 px): a band is never under 10 px.
    const yResolved = declaration.resolvedTypes?.y ?? channelSemantics.y?.type;
    // A template that lays out its own rows (a Bar Table, a Sparkline) sets their height itself.
    const namesDownY = !cellGrid && !template.planViews && Boolean(channelSemantics.y?.field)
        && (yResolved === 'nominal' || yResolved === 'ordinal')
        && !hiddenAxes(encodings).y && options.nameStep?.y == null;
    if (namesDownY) {
        const fontSize = theme ? resolveThemeFontSize(theme as ThemeSpec, theme.type?.axisLabel?.size, 10, size.baseSize.width) : UNTHEMED_NAME_SIZE;
        effectiveOptions.nameStep = { ...effectiveOptions.nameStep, y: nameLineStep(Math.min(fontSize, leastNameSize(context))) };
    }

    // Resolve the optional canvasSize ceiling into per-dimension stretch caps
    // (βx, βy) so single plots AND facet grids honor the same budget. Falls
    // back to maxStretch when no ceiling is set.
    const caps = deriveStretchCaps(size.baseSize, size.canvasSize, effectiveOptions);
    effectiveOptions.maxStretchX = caps.maxStretchX;
    effectiveOptions.maxStretchY = caps.maxStretchY;
    effectiveOptions.facetColumns = resolveFacetColumnsOption(authoredProperties) ?? effectiveOptions.canvasTreatment?.columns;

    const reasons: PlanReason[] = [];
    const ceiling = size.canvasSize;
    const r1 = (value: number) => Math.round(value * 10) / 10;
    reasons.push({
        part: 'canvas',
        decision: `${size.baseSize.width} × ${size.baseSize.height} base${ceiling ? `, ${ceiling.width} × ${ceiling.height} ceiling` : ''}`,
        chain: [
            { rule: 'base size', value: `${size.baseSize.width} × ${size.baseSize.height}`, note: 'the size the chart is planned toward: the spec\'s, else the theme\'s, clamped to the ceiling' },
            ceiling
                ? { rule: 'canvas ceiling', value: `${ceiling.width} × ${ceiling.height}`, read: { stretchCapX: r1(caps.maxStretchX), stretchCapY: r1(caps.maxStretchY) }, note: 'the plot may stretch past the base only up to the ceiling: the caps are ceiling over base' }
                : { rule: 'no ceiling', value: `stretch cap ${r1(caps.maxStretchX)}`, note: 'the plot may stretch past the base up to the default cap' },
            { rule: 'fixed allowance', value: `${effectiveOptions.facetFixedPadding?.width ?? 0} + ${effectiveOptions.facetGap ?? 0} wide, ${effectiveOptions.facetFixedPadding?.height ?? 0} + ${effectiveOptions.facetGap ?? 0} tall`, read: { ...(effectiveOptions.facetFixedPadding ?? {}), gap: effectiveOptions.facetGap }, note: 'a constant kept out of the stretch budget for labels and titles; never measured' },
            ...(houseBandStep && !cellGrid ? [{ rule: 'house band', value: effectiveOptions.defaultBandSize ?? houseBandStep, read: { bandStepFit: effectiveOptions.bandStepFit ?? 0 }, note: 'the theme says how much room one category gets' } satisfies PlanStage] : []),
        ],
    });

    // ═══════════════════════════════════════════════════════════════════════
    // STEP 0b: filterOverflow (VL-free)
    // ═══════════════════════════════════════════════════════════════════════

    // Collect mark types for sort strategy
    const allMarkTypes = new Set<string>();
    if (templateMarkType) allMarkTypes.add(templateMarkType);
    if (Array.isArray(template.template?.layer)) {
        for (const layer of template.template.layer) {
            const lm = typeof layer.mark === 'string' ? layer.mark : layer.mark?.type;
            if (lm) allMarkTypes.add(lm);
        }
    }

    // ── Channel budgets (shared, in layout module) ─────────────────────
    // Computes per-channel max-to-keep using the most conservative
    // assumptions (minStep, maxStretch).  Also decides facet grid.
    const budgets = computeChannelBudgets(
        channelSemantics, declaration, rowsInView, size.baseSize, effectiveOptions,
    );

    const overflowResult = filterOverflow(
        channelSemantics, declaration, encodings, rowsInView,
        budgets, allMarkTypes,
    );

    for (const truncation of overflowResult.truncations) {
        reasons.push({
            part: 'rows',
            decision: `${truncation.keptValues.length} of ${truncation.keptValues.length + truncation.omittedCount} ${truncation.field} values kept`,
            chain: [{ rule: 'overflow', value: `${truncation.keptValues.length} kept, ${truncation.omittedCount} cut`, read: { channel: truncation.channel, minStep: (truncation.channel === 'y' ? effectiveOptions.nameStep?.y : undefined) ?? effectiveOptions.minStep ?? 8 }, note: 'more values than the stretched span can give a readable step each: the rest are cut, and a banded axis adds a placeholder band that names them' }],
        });
    }
    if (budgets.facetGrid) {
        reasons.push({
            part: 'facets',
            decision: `${budgets.facetGrid.columns} × ${budgets.facetGrid.rows} panels`,
            chain: [{ rule: 'facet grid', value: `${budgets.facetGrid.columns} × ${budgets.facetGrid.rows}`, read: { columns: budgets.facetGrid.columns, rows: budgets.facetGrid.rows, asked: effectiveOptions.facetColumns }, note: 'wrapped so each panel keeps a readable width within the stretch budget' }],
        });
    }
    let prepared: PreparedPlan = { analysis, context, declaration, options: effectiveOptions, facetGrid: budgets.facetGrid, overflow: overflowResult, report, reasons };
    const pinned = context.pins?.reserve;
    let first = planAroundPlot(prepared, pinned ?? NO_RESERVE);
    // Panels are laid out once more for the gap the plan draws between them, which it then keeps.
    if (first.layout.facet) {
        const drawn = gapOf(first.furniture.facets.spacing, 0);
        const sized = prepared.options.facetGap ?? 0;
        if (drawn.column !== sized || drawn.row !== sized) {
            prepared = {
                ...prepared,
                facetSpacing: first.furniture.facets.spacing,
                options: { ...prepared.options, facetGapColumn: drawn.column, facetGapRow: drawn.row },
            };
            first = planAroundPlot(prepared, pinned ?? NO_RESERVE);
        }
    }
    // A house that sets the names of horizontal bars above them tries it once the names beside are
    // known: where the bands can take a name's line more within the stretch, the names stand above.
    const above = rowNamesAboveTrial(first, prepared, pinned);
    if (above) ({ prepared, first } = above);
    // Labels too wide for their band widen the bands, into the room the canvas has (L3). A label
    // whose type grows with the plot can need a little more once the plot is wider; a few passes settle it.
    const unwidened = { prepared, first };
    const widen = (from: { prepared: PreparedPlan; first: LayoutPlan }) => {
        let out = from;
        for (let pass = 0; pass < 3; pass++) {
            const labelBands = widenBandsForLabels(out.first, out.prepared, context);
            if (!labelBands) break;
            out = { prepared: labelBands, first: planAroundPlot(labelBands, pinned ?? NO_RESERVE) };
        }
        return out;
    };
    ({ prepared, first } = widen(unwidened));
    // A house that compacts sparingly shortens the labels only now, wider bands having failed them:
    // from the bands as they were, widened again if the shorter labels still need it.
    if (!first.design.dataLabels.show && unwidened.first.design.dataLabels.bandNeed && !unwidened.prepared.options.shortenValueLabels) {
        const shortened = { ...unwidened.prepared, options: { ...unwidened.prepared.options, shortenValueLabels: true } };
        const retried = widen({ prepared: shortened, first: planAroundPlot(shortened, pinned ?? NO_RESERVE) });
        if (retried.first.design.dataLabels.show) ({ prepared, first } = retried);
    }
    // Wider bands that still do not print their labels buy nothing: the chart keeps its bands.
    if (prepared !== unwidened.prepared && !first.design.dataLabels.show) {
        ({ prepared, first } = unwidened);
        first.report.push({ stage: 'realize', path: 'dataLabels', code: 'value-labels-band-full',
            message: 'widening the bands into the canvas\'s spare room was not enough for the labels — the bands are kept, and the labels withheld' });
    }
    const reserveReason = (chain: PlanStage[], decision: string): PlanReason => ({ part: 'reserve', decision, chain });
    // A plot that fills the canvas (a map) has the room round it measured on both sides, as a fitted step does.
    const fills = prepared.analysis.template.fillsCanvas === true && !first.layout.facet && !first.composite;
    const along = fills
        ? { width: true, height: true }
        : { width: first.layout.xStepFitted === true, height: first.layout.yStepFitted === true };
    if (pinned) {
        return { ...first, reserve: pinned, reasons: [...first.reasons, reserveReason([{ rule: 'pinned', value: `${Math.round(pinned.width)} × ${Math.round(pinned.height)}`, note: 'the room kept for the furniture is held from the plan the chart was opened with' }], 'held')] };
    }
    if (!along.width && !along.height) {
        return { ...first, reasons: [...first.reasons, reserveReason([{ rule: 'no fitted step', value: 'skipped', read: { bandStepFit: first.options.bandStepFit ?? 0 }, note: 'the furniture is measured only where a banded axis fitted its step to the room: a sparse axis, whose span per band exceeds the house band, under a theme that fits bands; no axis did' }], 'skipped')] };
    }
    const reserve = measureReserve({
        along,
        // A plot that fills the canvas holds its shape: the foot's room is kept before it is sized, not taken from it after.
        ...(fills && first.source ? { footer: first.source.room } : {}),
        structure: first.structure,
        design: first.design,
        themed: Boolean(theme),
        layout: first.layout,
        channelSemantics,
        axisLabels: first.axisLabels,
        axisTitles: first.axisTitles, axisTitleFit: first.axisTitleFit,
        domains: first.domains,
        rulers: first.rulers,
        furniture: first.furniture,
        legend: first.legend,
        title: printedTitle(context, first.structure),
        titlePlan: first.title,
        rows: first.rows,
        spacing: profile.spacing,
        measure: profile.measureText ?? tableTextMeasurer,
    });
    // A plot that fills the canvas also leaves the drawing its padding on every side, as the drawing is padded.
    const pad = fills ? (theme ? first.design.layout?.padding ?? 0 : DRAWING_PADDING) : 0;
    const second = planAroundPlot(prepared, pad ? { ...reserve, width: reserve.width + 2 * pad, height: reserve.height + 2 * pad } : reserve);
    return {
        ...second,
        reserve,
        reasons: [...second.reasons, reserveReason([
            fills
                ? { rule: 'fills the canvas', value: 'both sides', note: 'the plot grows to the canvas less its furniture, so the furniture is measured' }
                : { rule: 'fitted step', value: along.width && along.height ? 'both axes' : along.width ? 'x' : 'y', note: 'a banded axis fitted its step to the room, so the room is measured' },
            { rule: 'measured', value: `${Math.round(reserve.width)} wide, ${Math.round(reserve.height)} tall`, read: Object.fromEntries(Object.entries(reserve.parts).map(([part, px]) => [part, Math.round(px)])), note: `the furniture beside and above or below the plot, as the text measures${reserve.unmeasured?.length ? `; not measured: ${reserve.unmeasured.join(', ')}` : ''}` },
            { rule: 'laid out again', value: `${Math.round(second.plot.width)} × ${Math.round(second.plot.height)}`, note: 'the plot is planned once more into the canvas less that room, capped at 40% of it; one pass' },
        ], `${Math.round(reserve.width)} × ${Math.round(reserve.height)} kept`)],
    };
}

/** The names down y on their own line above each bar, and where in each band they and the bar stand, in px from the band's top. */
export interface RowNamesAbove {
    /** The band each name and its bar share. */
    step: number;
    fontSize: number;
    /** The name's height, under `top`. */
    line: number;
    /** Between the name and its bar. */
    gap: number;
    /** The bar's thickness. */
    bar: number;
    /** The air above the name: all the band has to spare, after the bar and a gap under it. */
    top: number;
    /** The width a name may run: the plot's. */
    width: number;
}

/**
 * What a grid of panels leaves out, said on the chart: a cut axis names its omissions in a band of
 * its own, but dropped panels have no band to stand in, so the foot says how many are not shown.
 */
function droppedPanelNotes(layout: LayoutResult, channelSemantics: Record<string, ChannelSemantics>): string[] {
    const wrapped = Boolean(channelSemantics.column?.field) && !channelSemantics.row?.field;
    return (layout.truncations ?? [])
        .filter((cut) => (cut.channel === 'column' || cut.channel === 'row') && cut.omittedCount > 0)
        .map((cut) => {
            const n = cut.omittedCount;
            const what = wrapped ? (n === 1 ? 'panel' : 'panels') : `${cut.channel === 'column' ? 'column' : 'row'}${n === 1 ? '' : 's'} of panels`;
            return `${n} more ${what} not shown`;
        });
}

/**
 * A colour key that folds its tail into one "Others (N)" entry says so on the chart; the host is told
 * which values it folded, to show them its own way (a longer key, a tooltip, a table).
 */
function foldWarnings(keys: readonly { channel: string; field?: string; fold?: { kept: unknown[]; others: string; folded: unknown[] } }[]): ChartWarning[] {
    return keys.flatMap((key) => {
        const fold = key.fold;
        if (!fold || fold.folded.length < 2) return [];
        const total = fold.kept.length + fold.folded.length;
        return [{
            severity: 'info' as const,
            code: 'color-folded',
            message: `${fold.folded.length} of ${total} values in '${key.field}' share the key's “${fold.others}” entry and its colour.`,
            channel: key.channel,
            ...(key.field ? { field: key.field } : {}),
            total,
            shown: fold.kept.length,
            omitted: fold.folded,
        }];
    });
}

/** The least band a name beside it takes: its line, and a little air to the next name. */
/** The size an unthemed chart draws its axis names at: Vega's. */
const UNTHEMED_NAME_SIZE = 10;
/** The least size axis names may shrink to where nothing states one. */
export const DEFAULT_LEAST_NAME_SIZE = 8;
/** The least size a chart's axis names may shrink to: the chart's `minLabelFontSize`, else the house's `type.minSize`, else 8. */
function leastNameSize(context: PlanContext): number {
    return context.options.minLabelFontSize ?? (context.theme as ThemeSpec | undefined)?.type?.minSize ?? DEFAULT_LEAST_NAME_SIZE;
}

export function nameLineStep(fontSize: number): number {
    return Math.ceil(fontSize * 1.25);
}

/** The least a bar under its name is thick, in px. */
const ROW_NAME_MIN_BAR = 6;

/** A name's height, its gap to its bar, and the least air between a bar and the next name. */
function rowNameRoom(fontSize: number): { line: number; gap: number; air: number } {
    const gap = Math.max(2, Math.round(fontSize * 0.2));
    // The air between one bar and the next name is at least twice a name's gap to its own bar
    // (with the gap under the bar, three), so each name reads with the bar under it.
    return { line: Math.ceil(fontSize), gap, air: 3 * gap };
}

/** The least band a name above its bar takes: the name, its gap, a readable bar and the air before the next. */
export function rowNamesLeastStep(fontSize: number): number {
    const { line, gap, air } = rowNameRoom(fontSize);
    return line + gap + ROW_NAME_MIN_BAR + air;
}

/**
 * A band holding a name over its bar, from its top: air, the name, a small gap, the bar, and a gap.
 * The name takes its line and gap off the band; the bar is as thick as the house makes a bar in the
 * rest, so it matches the bar it would be with the name beside, and what is left is air over the
 * name, so each name stands nearer its own bar than the one before. Undefined where the band cannot
 * hold a name and a readable bar.
 */
export function rowNamesGeometry(step: number, fontSize: number, fraction: number, width: number): RowNamesAbove | undefined {
    if (step < rowNamesLeastStep(fontSize)) return undefined;
    const { line, gap, air } = rowNameRoom(fontSize);
    const bar = Math.max(ROW_NAME_MIN_BAR, Math.min(step - line - gap - air, Math.round((step - line - gap) * fraction)));
    const top = step - line - gap - bar - gap;
    return { step, fontSize, line, gap, bar, top, width: Math.round(width) };
}

/**
 * Names above their bars, where the house sets them there and the chart is one bar to a band down
 * y: the plan laid out again with each band a name's line more, kept where the bands hold it within
 * the stretch and each band a line and a readable bar. `auto` asks only where the names beside were cut
 * or wrapped. Otherwise the plan with the names beside stands.
 */
function rowNamesAboveTrial(first: LayoutPlan, prepared: PreparedPlan, pinned: FurnitureReserve | undefined): { prepared: PreparedPlan; first: LayoutPlan } | undefined {
    const theme = prepared.context.theme as ThemeSpec | undefined;
    const ask = theme?.labels?.rowNames;
    if (!ask || ask === 'beside' || prepared.options.rowNamesAbove) return undefined;
    const { layout, structure } = first;
    const yType = prepared.analysis.channelSemantics.y?.type;
    const oneBarToABand = !first.composite && !layout.facet && layout.yNominalCount > 0 && layout.xNominalCount === 0
        && layout.yStepUnit !== 'group' && (yType === 'nominal' || yType === 'ordinal')
        && structure.marks.length > 0 && structure.marks.every((mark) => mark === 'bar')
        && prepared.declaration.axisFlags?.y?.banded === true && prepared.declaration.axisFlags?.x?.banded !== true;
    if (!oneBarToABand) return undefined;
    const sizing = layout.yLabel;
    const long = Boolean(sizing.labelCut) || (sizing.labelLines ?? []).some((lines) => lines.length > 1);
    if (ask === 'auto' && !long) return undefined;
    const fontSize = first.design.axes.y?.label.fontSize ?? first.axisLabelFontSize ?? 11;
    const say = (code: string, message: string): ThemeReport => ({ stage: 'realize', path: 'labels.rowNames', code, message });
    // The note goes with the plan it explains, so every pass laid out from it keeps it.
    const noted = (plan: PreparedPlan, note: ThemeReport): PreparedPlan => ({ ...plan, report: [...plan.report, note] });
    const { line, gap } = rowNameRoom(fontSize);
    const trial = noted({ ...prepared, options: { ...prepared.options, rowNamesAbove: { room: line + gap, minStep: rowNamesLeastStep(fontSize) } } },
        say('row-names-above', `each name stands on its own line above its bar, the full width of the chart its own${long ? ' — beside, the longest would have been cut or wrapped' : ''}`));
    const laid = planAroundPlot(trial, pinned ?? NO_RESERVE);
    if (!laid.layout.rowNamesAboveFit || !laid.rowNames) {
        const note = say('row-names-beside', `the names stand beside their bars: above them, each band needs a line more, which the canvas's stretch cannot give ${layout.yNominalCount} of them`);
        return { prepared: noted(prepared, note), first: { ...first, report: [...first.report, note] } };
    }
    // The bands hold within the stretch, but the title, keys and axis stand in the same box: names
    // above are kept where the whole drawing fits it, or is shrunk no more than with the names beside.
    const box = boxOf(prepared.context);
    const scaleOf = (plan: LayoutPlan) => judgeCanvas(canvasParts(plan, prepared.analysis.channelSemantics, prepared.context, box)).scale;
    const aboveScale = scaleOf(laid);
    if (aboveScale < SOFT_FIT_SCALE && aboveScale < scaleOf(first) - 0.005) {
        const note = say('row-names-beside', `the names stand beside their bars: above them, the chart would be drawn larger than its ${Math.round(box.width)} × ${Math.round(box.height)} canvas, to be shown at ${Math.round(aboveScale * 100)}%`);
        return { prepared: noted(prepared, note), first: { ...first, report: [...first.report, note] } };
    }
    return { prepared: trial, first: laid };
}

/**
 * The second remedy for value labels wider than their band (L3): the band widens to what the labels
 * need, where the canvas less its furniture holds the wider plot. Grounding states the need; when
 * the canvas cannot hold it the labels stay withheld, and the report says how wide the bands would
 * have to be. Panels and a template's own composite keep their bands.
 */
function widenBandsForLabels(first: LayoutPlan, prepared: PreparedPlan, context: PlanContext): PreparedPlan | undefined {
    const need = first.design.dataLabels.bandNeed;
    if (!need || first.layout.facet || prepared.analysis.template.composite) return undefined;
    const axis = need.channel;
    const step = axis === 'x' ? first.layout.xStep : first.layout.yStep;
    if (!(step > 0) || need.step <= step) return undefined;
    const reserve = measureReserve({
        along: { width: axis === 'x', height: axis === 'y' },
        structure: first.structure,
        design: first.design,
        themed: Boolean(context.theme),
        layout: first.layout,
        channelSemantics: prepared.analysis.channelSemantics,
        axisLabels: first.axisLabels,
        axisTitles: first.axisTitles, axisTitleFit: first.axisTitleFit,
        domains: first.domains,
        rulers: first.rulers,
        furniture: first.furniture,
        legend: first.legend,
        title: printedTitle(context, first.structure),
        titlePlan: first.title,
        rows: first.rows,
        spacing: context.profile.spacing,
        measure: context.profile.measureText ?? tableTextMeasurer,
    });
    const ceiling = context.size.canvasSize ?? context.size.baseSize;
    const room = axis === 'x' ? ceiling.width - reserve.width : ceiling.height - reserve.height;
    const plot = axis === 'x' ? first.plot.width : first.plot.height;
    const widened = Math.ceil((plot * need.step) / step);
    const say = (code: string, message: string): ThemeReport => ({ stage: 'realize', path: 'dataLabels', code, message });
    if (widened > room) {
        first.report.push(say('value-labels-band-full',
            `the labels need ${need.step}px bands (a ${widened}px plot); the canvas has room for ${Math.max(0, Math.floor(room))}px — they are withheld rather than overlapped`));
        return undefined;
    }
    const from = prepared.labelBandsFrom ?? { step: Math.round(step), plot: Math.round(plot) };
    return {
        ...prepared,
        labelBandsFrom: from,
        options: { ...prepared.options, labelStep: { [axis]: need.step } },
        report: [...prepared.report.filter((r) => r.code !== 'band-widened-for-labels'), say('band-widened-for-labels',
            `the bands widen from ${from.step}px to ${need.step}px so each value label fits its band, into the canvas's spare room (the plot ${from.plot} → ${widened}px)`)],
    };
}

/** What a plan settles before it lays out the plot: its options, the facet grid and the rows that fit. */
interface PreparedPlan {
    analysis: PlanAnalysis;
    context: PlanContext;
    declaration: LayoutDeclaration;
    options: AssembleOptions;
    facetGrid: ReturnType<typeof computeChannelBudgets>['facetGrid'];
    overflow: ReturnType<typeof filterOverflow>;
    report: ThemeReport[];
    reasons: PlanReason[];
    /** The gap between facet panels the plan laid them out for and draws. */
    facetSpacing?: FurniturePlan['facets']['spacing'];
    /** The band step and plot before the bands widened for their value labels. */
    labelBandsFrom?: { step: number; plot: number };
}

/**
 * The plan from the plot outward, the banded axes fitting their steps to the canvas less the room
 * kept for the furniture. Furniture may take a chart's margins, never most of its plot.
 */
/**
 * Where each axis's declared unit is read, settled once the titles' words are known: the title, else
 * the ticks (a themed axis whose labels are drawn tags them), else the value labels, else after the
 * author's deck. A unit with nowhere to go is reported, so the agent can name it, never dropped silently.
 */
function settleUnits(
    design: DesignDecisions,
    titles: Record<'x' | 'y', string | null | undefined>,
    channelSemantics: Record<string, ChannelSemantics>,
    context: { themed: boolean; single: boolean; deck?: string },
): ChartWarning[] {
    const warnings: ChartWarning[] = [];
    for (const channel of ['x', 'y'] as const) {
        const axis = design.axes[channel];
        const cs = channelSemantics[channel];
        if (!axis || !cs) continue;
        const unit = resolveDisplayUnit(cs.semanticAnnotation, cs.field);
        if (!unit) continue;
        // A scale the numbers carry compacted (1.4B) is read wherever a number is drawn.
        const compactsScale = Boolean(unit.scale && axis.compact?.multiplier);
        if (compactsScale && ((context.themed && axis.label.show !== false) || design.dataLabels.show)) continue;
        // Ground leaves no tick unit where the field has none to show: none declared, a share, a unit
        // the number's format writes, or one the author placed nowhere.
        if (!axis.unit && !compactsScale) continue;
        const title = titles[channel];
        if (axis.title.show && typeof title === 'string' && title.trim() && titleNamesUnit(title, unit)) continue;
        if (context.themed && axis.label.show !== false) continue;
        if (design.dataLabels.show && design.dataLabels.unit?.trim() === unit.text) continue;
        const deck = context.deck?.trim();
        if (context.themed && context.single && deck) {
            if (!titleNamesUnit(deck, unit)) design.axes[channel] = { ...axis, unitInDeck: unitTitleText(unit) };
            continue;
        }
        warnings.push({
            severity: 'info', code: 'unit-not-drawn',
            message: `The ${channel} unit "${unitTitleText(unit)}" of ${cs.field} is drawn nowhere: the axis title is hidden or blank, `
                + 'the tick labels are off and no value label carries it. Name it in the axis title or the subtitle, '
                + 'or set unitPlacement: "none" on the field to leave it out.',
        });
    }
    return warnings;
}

/** The name each axis is given before a unit is added: the author's title, else the field's display name, else the field. */
function axisNames(encodings: Record<string, ChartEncoding | ChartEncoding[] | undefined>, displayNames: Record<string, string> | undefined): Partial<Record<'x' | 'y', string>> {
    const out: Partial<Record<'x' | 'y', string>> = {};
    for (const channel of ['x', 'y'] as const) {
        const encoding = encodings[channel];
        if (!encoding || Array.isArray(encoding)) continue;
        const name = typeof encoding.title === 'string' ? encoding.title : encoding.field ? displayNames?.[encoding.field] ?? encoding.field : undefined;
        if (name?.trim()) out[channel] = name;
    }
    return out;
}

/** The axes the author turned off on their encodings, whole or their labels. */
function hiddenAxes(encodings: Record<string, ChartEncoding | ChartEncoding[] | undefined>): Partial<Record<'x' | 'y', 'axis' | 'labels'>> {
    const out: Partial<Record<'x' | 'y', 'axis' | 'labels'>> = {};
    for (const channel of ['x', 'y'] as const) {
        const encoding = encodings[channel];
        if (!encoding || Array.isArray(encoding)) continue;
        if (encoding.axis === false) out[channel] = 'axis';
        else if (encoding.labels === false) out[channel] = 'labels';
    }
    return out;
}

function planAroundPlot(prepared: PreparedPlan, reserve: FurnitureReserve): LayoutPlan {
    const { analysis, context, declaration, overflow: overflowResult, facetGrid: facetGridResult } = prepared;
    const report = [...prepared.report];
    const reasons = [...prepared.reasons];
    const { channelSemantics, data, convertedData, encodings, template, templateMarkType } = analysis;
    const { chartProperties, options, size, theme, profile } = context;
    const measureText = profile.measureText ?? tableTextMeasurer;
    const ceiling = size.canvasSize ?? size.baseSize;
    const effectiveOptions: AssembleOptions = {
        ...prepared.options,
        ...(chartProperties?.equalAxes === true ? { equalAxes: true } : {}),
        bandStepFitCapacityX: Math.max(ceiling.width * 0.6, ceiling.width - reserve.width),
        bandStepFitCapacityY: Math.max(ceiling.height * 0.6, ceiling.height - reserve.height),
        ...(prepared.options.sparseFill
            ? { sparseFillBars: [...templateMarks(template)].some((mark) => mark === 'bar' || mark === 'rect' || mark === 'boxplot') }
            : {}),
        // Small multiples shrink their tick labels no further than the theme lets type go.
        ...(theme && prepared.options.minLabelFontSize === undefined
            ? { minLabelFontSize: (theme as ThemeSpec).type?.minSize ?? 8 }
            : {}),
    };
    const values = overflowResult.filteredData;
    const rowsInView = context.rows ?? convertedData;
    const nominalCounts = overflowResult.nominalCounts;
    const treatment = prepared.options.canvasTreatment;

    // ═══════════════════════════════════════════════════════════════════════
    // PHASE 1: Compute Layout (VL-free)
    // ═══════════════════════════════════════════════════════════════════════

    if (template.planViews) effectiveOptions.selfLaidGrid = true;
    const layoutResult = computeLayout(
        channelSemantics,
        declaration,
        values,  // post-overflow filtered data
        size.baseSize,
        effectiveOptions,
        facetGridResult,
        context.pins?.plot,
    );

    // Attach overflow truncations from filterOverflow
    layoutResult.truncations = overflowResult.truncations;

    // A banded axis spans its step times its bands. A truncated axis draws one more band, for the
    // placeholder that names what was omitted; a group-unit step spans one category. A plain band
    // spans exactly its bands; a point scale and a nested band add their padding at the ends.
    const themeFillsBars = !!theme && [...templateMarks(template)].some((mark) => mark === 'bar' || mark === 'rect' || mark === 'boxplot');
    const bandSpan = (channel: 'x' | 'y'): number => {
        const step = channel === 'x' ? layoutResult.xStep : layoutResult.yStep;
        const grouped = (channel === 'x' ? layoutResult.xStepUnit : layoutResult.yStepUnit) === 'group';
        const placeholder = layoutResult.truncations.some((truncation) => truncation.channel === channel) ? 1 : 0;
        const bands = (grouped ? nominalCounts[channel] : (channel === 'x' ? layoutResult.xNominalCount : layoutResult.yNominalCount)) + placeholder;
        const shape = declaration.bandAxes?.[channel] ?? { scale: 'band', nested: grouped };
        if (shape.scale === 'point') return step * (bands - 1 + 2 * shape.padding);
        if (!shape.nested) return step * bands;
        // A themed group is spaced by the house's group rule (G1), the same answer realization draws.
        const lanes = declaration.groupLaneCount ?? nominalCounts.group ?? 1;
        const themedGroup = themeFillsBars ? resolvedGroupSpacing(theme as ThemeSpec, context.chartType, template.geometryKinds) : undefined;
        const inner = themeFillsBars
            ? groupPadding(themedGroup!, resolveBandFraction(theme as ThemeSpec, context.chartType, template.geometryKinds, layoutResult.stepPadding), lanes, step).inner
            : profile.nestedBandPadding.inner;
        return step * (bands - inner + 2 * profile.nestedBandPadding.outer);
    };
    const houseLabelFontSize = theme
        ? resolveThemeFontSize(theme as ThemeSpec, theme.type?.axisLabel?.size, 10, layoutResult.subplotWidth || size.baseSize.width)
        : undefined;
    const labelFloor = theme ? axisLabelFloor(houseLabelFontSize ?? 10, (theme as ThemeSpec).type?.minSize) : undefined;
    // A canvas fit may set the labels on both axes a size or two down, never past the floor.
    const axisLabelFontSize = houseLabelFontSize !== undefined && treatment?.labelScale
        ? scaledAxisLabelSize(houseLabelFontSize, treatment.labelScale, labelFloor!)
        : houseLabelFontSize;
    if (context.bandLabels) {
        planBandLabels(
            { layout: layoutResult, canvasSize: size.baseSize, channelSemantics, assembleOptions: effectiveOptions, table: values },
            {
                fontSize: axisLabelFontSize,
                textCase: (theme as ThemeSpec | undefined)?.type?.axisLabel?.case,
                // A themed chart's names are measured in the face they are drawn in, as its value labels are.
                ...(theme ? { minFontSize: labelFloor } : {}),
                ...(theme ? { measure: bandLabelMeasure(theme as ThemeSpec) } : {}),
                // How x names that do not stand flat may be set, weighed by cost: the chart's ways, else the theme's, else the rule.
                ...xLabelOverflow(theme as ThemeSpec | undefined, chartProperties, channelSemantics),
                skip: (channel) => context.bandLabels!.skip(channel) || declaration.axisLabels?.[channel] !== undefined
                    || (channel === 'y' && Boolean(effectiveOptions.rowNamesAbove)),
            },
        );
    }

    // Numeric category names skip wrapping. Don't restore the house size over a row
    // that only has room for the smaller type the overflow budget counted on.
    if (effectiveOptions.nameStep?.y && !effectiveOptions.rowNamesAbove && axisLabelFontSize !== undefined
        && nameLineStep(axisLabelFontSize) > layoutResult.yStep && !layoutResult.yLabel.labelLines) {
        layoutResult.yLabel.fittedFontSize = Math.min(axisLabelFontSize, leastNameSize(context));
    }

    const plotContext: PlotPlanContext = {
        ...(reserve.width > 0 || reserve.height > 0 ? { reserve: { width: reserve.width, height: reserve.height } } : {}),
        layout: layoutResult,
        canvasSize: size.baseSize,
        assembleOptions: effectiveOptions,
        channelSemantics,
        encodings,
        table: values,
        fullTable: rowsInView,
        semanticTypes: context.semanticTypes,
        chartProperties,
        measureText: familyMeasure(measureText, theme ? themeBodyFamily(theme) ?? 'sans-serif' : 'sans-serif'),
    };
    const plot = template.planPlot?.(plotContext) ?? {
        width: layoutResult.xNominalCount > 0 ? bandSpan('x') : layoutResult.subplotWidth,
        height: layoutResult.yNominalCount > 0 ? bandSpan('y') : layoutResult.subplotHeight,
    };

    const composite = Boolean(template.composite || layoutResult.facet);
    // What the chart draws past its plot — a radar's spoke labels — which keys beside it stand clear of.
    const overhang = composite ? undefined : template.planOverhang?.(plotContext, plot);

    const trace = layoutResult.trace;
    const px = (value: number) => Math.round(value);
    for (const channel of ['x', 'y'] as const) {
        const count = channel === 'x' ? layoutResult.xNominalCount : layoutResult.yNominalCount;
        const banded = count > 0 || (channel === 'x' ? layoutResult.xContinuousAsDiscrete : layoutResult.yContinuousAsDiscrete) > 0;
        const step = channel === 'x' ? layoutResult.xStep : layoutResult.yStep;
        if (!banded) continue;
        reasons.push({ part: 'step', channel, decision: `${step % 1 ? step.toFixed(1) : step} px per band`, chain: trace?.[channel === 'x' ? 'xStep' : 'yStep'] ?? [] });
    }
    for (const dimension of ['width', 'height'] as const) {
        const channel = dimension === 'width' ? 'x' : 'y';
        const value = plot[dimension];
        const count = channel === 'x' ? layoutResult.xNominalCount : layoutResult.yNominalCount;
        const own = Boolean(template.planPlot);
        const chain: PlanStage[] = own
            ? [{ rule: 'template plot', value: px(value), note: 'the template sizes its own plot from the room and the rows' }]
            : count > 0
                ? [{ rule: 'bands × step', value: px(value), read: { bands: count + (layoutResult.truncations.some((t) => t.channel === channel) ? 1 : 0), step: Math.round((channel === 'x' ? layoutResult.xStep : layoutResult.yStep) * 10) / 10, unit: channel === 'x' ? layoutResult.xStepUnit ?? 'item' : layoutResult.yStepUnit ?? 'item' }, note: 'a banded axis spans its step times its bands, plus one for a placeholder where rows were cut; the canvas does not size it' }]
                : trace?.[dimension] ?? [];
        reasons.push({ part: 'plot', channel: dimension, decision: `${px(value)} px`, chain });
    }

    const typeOf = (channel: 'x' | 'y') => declaration.resolvedTypes?.[channel] ?? channelSemantics[channel]?.type;
    const drawn = skeletonChannels(template.template);
    const present = { x: Boolean(channelSemantics.x) || drawn.has('x'), y: Boolean(channelSemantics.y) || drawn.has('y') };
    const fieldFacts = (channel: 'x' | 'y'): AxisFieldFacts => ({
        present: present[channel],
        type: typeOf(channel),
        banded: declaration.axisFlags?.[channel]?.banded === true,
    });
    const categoryChannel = axisRoles({ x: fieldFacts('x'), y: fieldFacts('y') }).categoricalChannel;
    const xNamed = typeOf('x') === 'nominal' || typeOf('x') === 'ordinal';
    const xField = channelSemantics.x?.field;
    const structure = chartStructure(template, {
        channelSemantics,
        resolvedTypes: declaration.resolvedTypes as Record<string, string> | undefined,
        table: values,
        data,
        fullTable: rowsInView,
        chartProperties,
        templateMarkType,
        channels: template.channels,
        steps: { x: layoutResult.xStep, y: layoutResult.yStep },
        encodings,
        displayNames: chartDisplayNames(context.fieldDisplayNames, analysis.staticSeries ?? undefined),
        spellField: profile.spellField,
        unitPlacement: theme?.annotation?.unitPlacement,
        scaleAtRealSize: printsScaleAtRealSize(theme),
    });

    const segmented = segmentedBands(structure, values, [channelSemantics.column?.field, channelSemantics.row?.field]);
    // A bar split only by `detail` stacks its segments (the axis spans their sum) but reads, and is
    // labelled, as one bar: its segments are there for selection and links.
    const detailOnly = structure.marks.includes('bar') && Boolean(channelSemantics.detail?.field)
        && !channelSemantics.color?.field && !channelSemantics.x2?.field && !channelSemantics.y2?.field;
    const stackedSegments = segmented && !detailOnly;
    // What it shows, and its labels print, is each bar's total: the design is grounded on those.
    const barRows = detailOnly && segmented ? barTotals(structure, channelSemantics, values) : values;
    const title = printedTitle(context, structure);
    // Grounding runs whether or not a theme was named, with the neutral one when it was not: some
    // design questions are Flint's own, such as whether this chart can carry its values at this density.
    const design = groundTheme(theme ?? {}, {
        chartType: context.chartType,
        composite: Boolean(template.composite),
        ...(options.locale ? { locale: options.locale } : {}),
        measureText,
        markChannel: template.markCognitiveChannel,
        markTypes: structure.marks,
        namesOnMarks: chartProperties?.showSeriesInLabel === true,
        seriesOneInk: structure.series?.oneInk === true,
        channelSemantics,
        hiddenAxes: hiddenAxes(encodings),
        axisNames: axisNames(encodings, chartDisplayNames(context.fieldDisplayNames, analysis.staticSeries ?? undefined)),
        themed: Boolean(theme),
        resolvedTypes: declaration.resolvedTypes as Record<string, string> | undefined,
        axisFlags: declaration.axisFlags,
        positional: {
            ...(structure.x ? { x: { type: structure.x.type, field: structure.x.derived ? undefined : structure.x.fields[0] } } : {}),
            ...(structure.y ? { y: { type: structure.y.type, field: structure.y.derived ? undefined : structure.y.fields[0] } } : {}),
            ...(structure.series?.field ? { color: { field: structure.series.field, type: structure.series.type } }
                : structure.series?.derived ? { color: { field: structure.series.derived, type: structure.series.type, derived: true } } : {}),
            ...(stackedSegments ? { stacked: true } : {}),
        },
        layout: layoutResult,
        table: barRows,
        canvasSize: size.baseSize,
        stacked: structure.stacking === 'normalized' ? 'normalize' : stackedSegments,
        partToWhole: structure.marks.includes('arc'),
        titled: Boolean(title),
        headline: headlineText(title),
        hostSurface: (options as Record<string, any>).background,
        valueLabels: valueLabelChoice(template, structure, resolveValueLabelChoice(chartProperties)),
        labelOverflow: chartProperties?.labelOverflow,
        geometryKinds: template.geometryKinds,
        liveLayoutSignal: options.liveLayoutSignal,
        ...(effectiveOptions.shortenValueLabels ? { shortenValueLabels: true } : {}),
    });
    // Names above their bars are drawn by their own layer: the axis prints none, and keeps no room for them.
    const rowNames = effectiveOptions.rowNamesAbove && design.axes.y
        ? rowNamesGeometry(layoutResult.yStep, design.axes.y.label.fontSize ?? axisLabelFontSize ?? 11, design.marks.bandFraction, plot.width)
        : undefined;
    if (rowNames && design.axes.y) design.axes.y = { ...design.axes.y, label: { ...design.axes.y.label, show: false } };
    // A canvas-fit pass may set the headline and deck smaller, never below a legible floor.
    if (treatment?.titleScale) {
        const scaled = (size: number | undefined, floor: number) => (size === undefined ? undefined : Math.max(Math.min(size, floor), Math.round(size * treatment.titleScale!)));
        design.title = {
            ...design.title,
            headline: { ...design.title.headline, fontSize: scaled(design.title.headline.fontSize, TITLE_FLOOR.headline) },
            deck: { ...design.title.deck, fontSize: scaled(design.title.deck.fontSize, TITLE_FLOOR.deck) },
        };
        layoutResult.titleFontSize = scaled(layoutResult.titleFontSize, TITLE_FLOOR.headline)!;
    }
    if (treatment?.labelScale && axisLabelFontSize !== undefined) {
        for (const channel of ['x', 'y'] as const) {
            const axis = design.axes[channel];
            if (axis && (axis.label.fontSize ?? 0) > axisLabelFontSize) design.axes[channel] = { ...axis, label: { ...axis.label, fontSize: axisLabelFontSize } };
        }
    }

    const axisLabels = planAxisLabels(layoutResult, declaration, axisLabelFontSize === undefined ? undefined : {
        fontSize: axisLabelFontSize,
        noLimit: theme?.labels?.truncation === 'never',
        font: theme ? themeBodyFamily(theme) : undefined,
        ...(theme?.labels?.timeContext ? { timeContext: theme.labels.timeContext } : {}),
    }, {
        present,
        xRuler: typeOf('x') === 'temporal' || typeOf('x') === 'quantitative',
    });
    // A time axis counts its periods at its house's density.
    for (const channel of ['x', 'y'] as const) {
        const spacing = design.axes[channel]?.tickSpacing;
        if (typeOf(channel) !== 'temporal') continue;
        const dateFormat = resolveDateFormat(theme?.labels?.dateFormat, chartProperties?.dateFormat);
        if (spacing || dateFormat) axisLabels[channel] = {
            ...axisLabels[channel], ...(spacing ? { tickSpacing: spacing } : {}), ...(dateFormat ? { dateFormat } : {}),
        };
    }
    for (const channel of ['x', 'y'] as const) {
        const pin = { ...declaration.axisLabels?.[channel], ...context.pins?.axisLabels?.[channel] };
        if (Object.keys(pin).length) axisLabels[channel] = pinAxisLabels(axisLabels[channel], pin);
    }
    // The key's text is one tier with the axis labels: never set larger than they are drawn, so a
    // chart whose names shrink for crowded bands or a small canvas keeps no larger key beside them.
    // Its title gives up the same share, never below the labels.
    const axisText = Math.min(...(['x', 'y'] as const).filter((channel) => present[channel]).map((channel) => axisLabels[channel].fontSize));
    const keyText = design.legend.label.fontSize;
    if (theme && Number.isFinite(axisText) && keyText !== undefined && keyText > axisText) {
        const share = axisText / keyText;
        const title = design.legend.titleText.fontSize;
        design.legend = {
            ...design.legend,
            label: { ...design.legend.label, fontSize: axisText },
            titleText: { ...design.legend.titleText, ...(title !== undefined ? { fontSize: Math.max(axisText, Math.round(title * share * 2) / 2) } : {}) },
        };
    }
    // The header's gaps keep the house's spacing at its room or more; on a smaller canvas each, the
    // title's to what is under it and the keys' (keyGaps, planKeyLayout), comes in by the share of
    // that room the canvas has — one scale for every gap, as the key's ramp slims.
    const houseTitleGap = design.title.offset;
    const gapScale = theme ? canvasSqueeze(size.requested, (theme as ThemeSpec).compileDefaults?.baseSize) : 1;
    if (gapScale < 1) design.title = { ...design.title, offset: titleGapPx(houseTitleGap, gapScale) };
    for (const channel of ['x', 'y'] as const) {
        if (!present[channel]) continue;
        const sizing = channel === 'x' ? layoutResult.xLabel : layoutResult.yLabel;
        const label = axisLabels[channel];
        const resolvedType = declaration.resolvedTypes?.[channel];
        const bandedAxis = (channel === 'x' ? layoutResult.xNominalCount : layoutResult.yNominalCount) > 0 || resolvedType === 'nominal' || resolvedType === 'ordinal';
        const chain: PlanStage[] = [
            { rule: 'fitted to the band', value: `${sizing.fontSize}px${sizing.labelAngle ? `, ${sizing.labelAngle}°` : ''}`, read: { step: Math.round((channel === 'x' ? layoutResult.xStep : layoutResult.yStep) * 10) / 10, limit: sizing.labelLimit }, note: 'the size ladder descends as bands tighten, and both axes share the smaller size; narrow bands turn their names' },
        ];
        if (axisLabelFontSize !== undefined) {
            chain.push({ rule: 'theme size', value: `${label.fontSize}px`, read: { asked: axisLabelFontSize, crowdedFrom: label.crowdedFrom }, note: label.crowdedFrom ? 'the theme\'s size would crowd the bands, so the fitted size holds' : 'the theme\'s size holds' });
        }
        const fit = channel === 'x' ? sizing.overflow : undefined;
        if (channel === 'x' && bandedAxis && fit) {
            // The names did not stand flat and whole: the overflow path chose the cheapest step.
            chain.push({
                rule: 'overflow step',
                value: `${fit.step}${fit.trimmed ? ' + trim' : ''}`,
                read: { needed: Math.round(fit.needed), band: Math.round(fit.band), ...(fit.shown ? { shown: fit.shown.length } : {}) },
                note: fit.step === 'wrap' ? 'the names break onto two lines to fit their band'
                    : fit.step === 'skip' ? 'a sequence that explains itself keeps only its round values, flat'
                        : `the names turn ${fit.step === 'rotate45' ? '−45°' : 'upright'}: the cheapest step the path allows${fit.trimmed ? ', each trimmed to its limit' : ''}`,
            });
        } else if (channel === 'x' && bandedAxis) {
            chain.push({ rule: 'overflow step', value: 'none', note: 'the names stand flat and whole in their band' });
        } else if (channel === 'x') {
            chain.push({ rule: 'angle', value: '0°', note: 'a continuous axis spaces its ticks by the ruler, so its labels never turn' });
        } else if (label.angle !== undefined) {
            chain.push({ rule: 'angle', value: `${label.angle}°`, note: 'as the pin asks' });
        }
        if (context.pins?.axisLabels?.[channel]) chain.push({ rule: 'pinned', value: `${label.fontSize}px, ${label.angle ?? 0}°`, read: { ...context.pins.axisLabels[channel] }, note: 'held at the pinned values, however crowded' });
        reasons.push({ part: 'labels', channel, decision: `${label.fontSize}px${label.angle ? `, turned ${label.angle}°` : ', straight'}`, chain });
    }
    const titles = axisTitles(structure, {
        encodings, channelSemantics, displayNames: chartDisplayNames(context.fieldDisplayNames, analysis.staticSeries ?? undefined), spellField: profile.spellField,
        unitPlacement: theme?.annotation?.unitPlacement, scaleAtRealSize: printsScaleAtRealSize(theme),
    });
    // An axis title is cased once, here, so it is measured, moved into a deck and drawn the same.
    for (const channel of ['x', 'y'] as const) {
        const title = titles[channel];
        const textCase = design.axes[channel]?.title.textCase;
        if (typeof title === 'string' && textCase) titles[channel] = applyTextCase(title, textCase);
    }
    // Which titles the house's deck takes, now their words are known (settleDeckTitles).
    // Small multiples without a deck of the author's too: theirs names one axis, as a single view's
    // does, never "X: …; Y: …". Under an author's deck, their shared measure goes after it once.
    const smallMultiples = Boolean(layoutResult.facet) && !template.composite && !context.title?.subtitle?.join(' ').trim();
    if (theme && (!composite || smallMultiples)) {
        const deckType = design.title.deck;
        const deckWidth = (profile.measureText ?? tableTextMeasurer)(deckType.fontSize ?? 11, deckType.font ?? design.font ?? 'sans-serif', deckType.fontWeight ?? 'normal', 'normal');
        design.axes = settleDeckTitles(design.axes, titles, {
            authored: context.title?.subtitle?.join(' '),
            // Long is past one line of the block the title spans, not of the plot: a sparse plot is narrow.
            room: smallMultiples
                ? plot.width * (layoutResult.facet?.columns ?? 1)
                : chartBlock({ structure, design, layout: layoutResult, axisLabels, axisTitles: titles, plot, rows: values, themed: true }) ?? plot.width,
            fits: (text) => deckWidth(applyTextCase(text, deckType.textCase)),
        });
    }
    const unitWarnings = settleUnits(design, titles, channelSemantics, {
        themed: Boolean(theme), single: !composite, deck: context.title?.subtitle?.join(' '),
    });
    // A title longer than its axis wraps onto two lines at the axis's length, a second line past it
    // cut, rather than run past the plot and stretch the drawing to hold it. One view's axes only.
    const axisTitleFit: Partial<Record<'x' | 'y', AxisTitleFit>> = {};
    if (!composite && !layoutResult.facet) {
        for (const channel of ['x', 'y'] as const) {
            const text = titles[channel];
            const title = design.axes[channel]?.title;
            if (typeof text !== 'string' || !text || (theme && (!title?.show || (title.placement && title.placement !== 'rotated')))) continue;
            if (hiddenAxes(encodings)[channel] === 'axis') continue;
            const fontSize = (theme ? title?.fontSize : undefined) ?? layoutResult.titleFontSize;
            const widthOf = (profile.measureText ?? tableTextMeasurer)(fontSize, title?.font ?? design.font ?? 'sans-serif', title?.fontWeight ?? 'bold', 'normal');
            const fit = fitAxisTitle(text, channel === 'x' ? plot.width : plot.height, widthOf, fontSize);
            if (fit) axisTitleFit[channel] = fit;
        }
    }
    // On a headline-less chart a y-axis title promoted into the empty subtitle slot would stand alone
    // as the chart's only header line, wherever the keys go: it stays flat directly above its ruler.
    const hasHeadline = Boolean(printedTitle(context, structure)?.text);
    const titleEveryRow = Boolean(channelSemantics.row?.field) || (Boolean(channelSemantics.column?.field) && (layoutResult.facet?.rows ?? 1) > 1);
    const yTitled = typeof titles.y === 'string' && titles.y.trim().length > 0 && hiddenAxes(encodings).y !== 'axis';
    if (theme && !hasHeadline && yTitled && design.axes.y?.title.show && design.axes.y.title.placement === 'subtitle' && !titleEveryRow) {
        design.axes.y = { ...design.axes.y, title: { ...design.axes.y.title, placement: 'flatAboveAxis' } };
    }
    // A flat y title rides on the y axis, and Vega-Lite draws that axis at the head of every row of a
    // wrapped facet (and of every row a row facet sets): said once in the header slot instead.
    if (theme && titleEveryRow && design.axes.y?.title.show
        && (design.axes.y.title.placement === 'flatAboveAxis' || design.axes.y.title.placement === 'inline')) {
        design.axes.y = { ...design.axes.y, title: { ...design.axes.y.title, placement: 'subtitle' } };
    }
    const wrapAsked = context.options?.titleWrap;
    const titleInputs = {
        structure, design, layout: layoutResult, axisLabels, axisTitles: titles, plot, rows: values,
        title: context.title, rowFacet: channelSemantics.row?.field, themed: Boolean(theme),
        ...(wrapAsked ? { wrap: {
            floor: (typeof wrapAsked === 'object' ? wrapAsked.floor : undefined) ?? TITLE_WRAP_FLOOR,
            minWidth: (typeof wrapAsked === 'object' ? wrapAsked.minWidth : undefined) ?? TITLE_WRAP_MIN_WIDTH,
            overhang: (typeof wrapAsked === 'object' ? wrapAsked.overhang : undefined) ?? TITLE_WRAP_OVERHANG,
        } } : {}),
    };
    // The header is planned before the title: its edge band and the line above push the title down,
    // and what sits beside the headline is taken from the width the title is fitted to.
    const header = planHeader({
        design, label: context.label, block: chartBlock(titleInputs) ?? size.baseSize.width, measure: tableTextMeasurer,
        titleAnchor: theme ? design.title.anchor : 'middle',
    });
    if (header?.moved) report.push({ stage: 'realize', path: 'furniture', code: 'header-moved-above-title', message: header.moved });
    if (header && (header.beside.start || header.beside.end)) Object.assign(titleInputs, { beside: header.beside });
    let titlePlan = composite ? undefined : context.pins?.title ?? planTitle(titleInputs);

    const labelLengths = drawnLengths(plot, titlePlan, undefined);
    let valueLabels = planValueLabels({ design, structure, segmented: stackedSegments, channelSemantics, rows: barRows, lengths: labelLengths });
    // A house that would rather every label read alike prints them all past the bar's end once one
    // bar is too short for its own (L4).
    if (valueLabels && !('refused' in valueLabels) && design.dataLabels.fallback === 'allOutside'
        && (valueLabels.channel === 'x' || valueLabels.channel === 'y')
        && someLabelsOverrun(valueLabels, design, barRows, labelLengths[valueLabels.channel])) {
        valueLabels = planValueLabels({ design, structure, segmented: stackedSegments, channelSemantics, rows: barRows, lengths: labelLengths, outside: true });
        report.push({ stage: 'realize', path: 'dataLabels.fallback', code: 'value-labels-all-outside',
            message: 'some bars are too short to hold their own label, so every label is printed past its bar’s end, as the house asks' });
    }
    // An axis that scrolls through its values (a cut banded axis, shown as a window) keeps one scale
    // for the values across it as it scrolls: every row's, not only the first window's.
    const scaleRows = effectiveOptions.scaleRows
        ?? (overflowResult.viewports.length > 0 ? context.rows ?? convertedData : undefined);
    const domains = measureDomains(structure, segmented, channelSemantics, scaleRows ? [...scaleRows] : values);
    if (scaleRows && valueLabels && !('refused' in valueLabels) && !valueLabels.negative) {
        const labelled = valueLabels.field;
        if (scaleRows.some((row) => Number(row?.[labelled]) < 0)) valueLabels = { ...valueLabels, negative: true };
    }
    let totalsPastTop = 0;
    if (valueLabels && !('refused' in valueLabels) && valueLabels.headroom && valueLabels.channel === 'y') {
        const { headroom: asked, ...rest } = valueLabels;
        const headroom = domains.y ? freeHeadroom(domains.y, asked) : asked;
        // Totals the scale cannot give room (a share held to 100, a stack's clean top) stand past the plot's top.
        if (rest.totals && asked.max !== undefined && headroom?.max === undefined) {
            totalsPastTop = Math.ceil((design.dataLabels.text.fontSize ?? 10) + LABEL_GAP + 2);
        }
        valueLabels = headroom ? { ...rest, headroom } : rest;
        const extent = domains.y?.extent;
        if (extent && headroom) domains.y = { ...domains.y!, extent: [headroom.min ?? extent[0], headroom.max ?? extent[1]] };
    }
    // A whole pie with its numbers outside is sized by where they fall, and its plot comes in to
    // the drawing: the title's lines stay taken out of it.
    if (valueLabels && !('refused' in valueLabels) && valueLabels.form === 'radial' && !valueLabels.inside && !composite) {
        const room = { width: plot.width, height: labelLengths.y };
        const sort = chartProperties?.sortSlices;
        const arc = fitArcLabels({
            design, rows: values, field: valueLabels.field, seriesField: channelSemantics.color?.field,
            sort: sort === 'ascending' || sort === 'descending' ? sort : 'none',
            plot: room, radius: Math.floor(Math.min(room.width, room.height) / 2) - 4,
        });
        if (arc) {
            valueLabels = { ...valueLabels, arc };
            plot.height -= room.height - arc.height;
        }
    }
    if (valueLabels) {
        reasons.push('refused' in valueLabels
            ? { part: 'values', decision: 'none', chain: [{ rule: 'value labels', value: 'refused', read: { asked: design.dataLabels.show, placement: design.dataLabels.placement }, note: valueLabels.refused }] }
            : { part: 'values', decision: `${valueLabels.form}${valueLabels.inside ? ', inside' : ''}`, chain: [
                { rule: 'theme asks', value: String(design.dataLabels.show), read: { placement: design.dataLabels.placement }, note: 'the theme prints values where they fit' },
                { rule: 'form', value: valueLabels.form, read: { channel: valueLabels.channel, field: valueLabels.field, inside: valueLabels.inside, body: valueLabels.body }, note: 'in each cell, along each slice, mid-segment, or at each mark\'s end, as the mark allows' },
                ...(valueLabels.inset || valueLabels.headroom ? [{ rule: 'room past the ends', value: valueLabels.inset ? `${valueLabels.inset} px inset` : `headroom ${JSON.stringify(valueLabels.headroom)}`, note: 'labels past bar ends keep room on the value scale so they stay in the plot' } satisfies PlanStage] : []),
            ] });
    }
    const bandSpans: LayoutPlan['bandSpans'] = {};
    for (const channel of ['x', 'y'] as const) {
        const bands = channel === 'x' ? layoutResult.xContinuousAsDiscrete : layoutResult.yContinuousAsDiscrete;
        const type = typeOf(channel);
        const field = channelSemantics[channel]?.field;
        if (bands <= 1 || !field || (type !== 'quantitative' && type !== 'temporal')) continue;
        if (declaration.binnedAxes?.[channel]) continue;
        const bounds = domains[channel]?.bounds;
        if (bounds?.min !== undefined && bounds.max !== undefined) continue;
        const span = continuousBandSpan(values, field, type === 'temporal', bands);
        if (!span) continue;
        bandSpans[channel] = { span, temporal: type === 'temporal' };
        if (type === 'quantitative') domains[channel] = { ...(domains[channel] ?? { dropZero: false }), zero: false, extent: span };
    }

    const orders = categoryOrders(template, structure, encodings, channelSemantics, data, context.semanticTypes);
    const sizeType = encodings.size && template.channels?.includes('size') ? encodedType('size', encodings.size, channelSemantics.size) : undefined;
    const sizes = encodings.size && template.channels?.includes('size')
        ? {
            range: sizeRange(sizeType === 'quantitative' || sizeType === 'temporal', size.baseSize, data.length, theme && sizeType === 'quantitative' ? design.marks : undefined),
            quantitative: sizeType === 'quantitative' || sizeType === 'temporal',
        }
        : undefined;
    const pointSize = theme ? planPointSize(design, structure, values, plot, channelSemantics, report) : undefined;
    // A house that already fades its dots shows the pile-up; the note is for charts that do not.
    const fadedByHouse = theme && (design.marks.point?.opacity ?? 1) < 1;
    // Dots a template placed itself (a map's, projected) at the size they draw: area from zero with
    // the value, else the planned dot.
    const placedDots = overhang?.points?.map((point) => ({
        x: point.x, y: point.y,
        r: Math.sqrt((point.share !== undefined && sizes?.quantitative
            ? sizes.range[0] + (sizes.range[1] - sizes.range[0]) * point.share
            : pointSize ?? VEGA_DOT_SIZE) / Math.PI),
    }));
    const crowding = fadedByHouse ? undefined : planCrowding(structure, values, plot, pointSize ?? VEGA_DOT_SIZE, channelSemantics, typeOf, chartProperties, placedDots);
    const lineWidth = planLineWidth(theme ? design : undefined, structure, values, plot, channelSemantics, report);
    const points = pointPadding(structure, design, values, pointSize, domains, bandSpans, typeOf, channelSemantics, plot);
    const furniture = planFurniture({
        structure, design: theme ? design : undefined, channelSemantics, declaration, layout: layoutResult,
        options: effectiveOptions, rows: values, data, canvas: size.baseSize, chartProperties,
        ...(prepared.facetSpacing !== undefined ? { spacing: prepared.facetSpacing } : {}),
    });
    // Facet panels share their scales, so each panel draws the ruler a single plot of its size would;
    // a template's own composite, and a y each wrapped panel scales for itself, keep theirs.
    const measured = !template.composite ? measureRulers({
        structure, design, domains, channelSemantics, encodings, axisLabels, valueLabels,
        length: drawnLengths(plot, titlePlan, valueLabels), measure: measureText, points: theme ? points : undefined, labelRows: barRows,
    }) : {};
    const rulers: typeof measured = furniture.facets.independentY ? { ...(measured.x ? { x: measured.x } : {}) } : measured;
    // Inside labels are checked one by one against the axis as it will be drawn.
    if (valueLabels && !('refused' in valueLabels) && valueLabels.inside && (valueLabels.channel === 'x' || valueLabels.channel === 'y')) {
        const along = valueLabels.channel;
        valueLabels = fitInsideLabels(valueLabels, design, barRows, { length: drawnLengths(plot, titlePlan, valueLabels)[along], domain: rulers[along]?.domain });
    }
    const displayNames = chartDisplayNames(context.fieldDisplayNames, analysis.staticSeries ?? undefined);
    const channelTitles: Partial<Record<string, string>> = {};
    for (const [channel, encoding] of Object.entries(encodings)) {
        if (!encoding) continue;
        const { title } = encodingTitle(channel, encoding, channelSemantics[channel], displayNames, profile.spellField, theme?.annotation?.unitPlacement, printsScaleAtRealSize(theme));
        if (typeof title === 'string') channelTitles[channel] = title;
    }
    const facetColumns = facetGridResult?.columns ?? (nominalCounts.column || 1);
    // Names wider than their panel take the lines the house or the chart gives them.
    const headerLines = layoutResult.facet && !template.composite && !template.planViews && channelSemantics.column?.field
        && design.facets.header.show !== false
        ? (() => {
            const panels = layoutResult.facet.columns * layoutResult.facet.rows;
            const gap = gapOf(furniture.facets.spacing, layoutResult.effectiveFacetGap ?? 10).column;
            const panel = layoutResult.subplotWidth;
            const header = design.facets.header;
            return planHeaderLines({
                field: channelSemantics.column!.field!, values: values.map((row) => row?.[channelSemantics.column!.field!]).filter((value) => value != null),
                width: Math.min(Math.max(80, panel + 20), panel + gap - 6), fontSize: drawnHeaderSize(design, Boolean(theme), panels),
                font: theme ? header.font : undefined, fontWeight: theme ? header.fontWeight : undefined,
                maxLines: headerLineCap(chartProperties?.facetLabelLines) ?? header.lines ?? 2,
                rowHeight: layoutResult.subplotHeight + facetLabelHeight(design, Boolean(theme)),
            });
        })()
        : undefined;
    // A wrapped grid's short last row leaves columns ending a row higher: their axis stands there.
    const shortRowAxes = profile.shortRowLabels && layoutResult.facet && !template.composite && !template.planViews
        && layoutResult.xNominalCount === 0
        ? shortRowColumns({
            columns: layoutResult.facet.columns, column: channelSemantics.column?.field, row: channelSemantics.row?.field,
            rows: values, design, themed: Boolean(theme), independentX: chartProperties?.independentXAxis === true, headerLines,
        })
        : undefined;
    const wholeViews = template.planViews
        ? template.planViews({ ...plotContext, plot, spacing: furniture.facets.spacing, titles: channelTitles, facetColumns, rulerOverhang: rulerOverhang(structure, theme ? design : undefined) })
        : template.composite ? undefined : facetViews(
            plot,
            { column: channelSemantics.column?.field, row: channelSemantics.row?.field, wrapColumns: facetColumns },
            values,
            furniture.facets.spacing,
        );
    // A grid laid out by its plots alone keeps its headers' room in the gap between its rows.
    const views: ViewNode | undefined = shortRowAxes && wholeViews?.kind === 'facet'
        ? { ...wholeViews, gap: { ...wholeViews.gap, row: wholeViews.gap.row + shortRowAxes.headerRoom } }
        : wholeViews;
    // A chart of several views is titled and keyed across all of them.
    const extent = composite && views ? viewsExtent(views) : undefined;
    if (extent) titlePlan = context.pins?.title ?? planTitle({ ...titleInputs, viewsWidth: extent.width });
    // Where the keys stand: a map keeps its key inside, at the clearest corner its marks leave, its
    // points judged at the size they draw (and their ring).
    const pointBoxes = (placedDots ?? []).map(({ x, y, r }) => ({ x: x - r - 1, y: y - r - 1, width: 2 * r + 2, height: 2 * r + 2 }));
    const markBoxes = overhang?.marks || overhang?.points ? [...(overhang.marks ?? []), ...pointBoxes] : undefined;
    const legendPlacement = planLegendPlacement({
        design, structure, channelSemantics, orders, rows: values,
        value: runValueScale(structure, domains, rulers, channelSemantics.y, design, values, Boolean(theme)),
        ...(composite ? {} : { plot }),
        ...(overhang?.fills ? { fills: true } : {}),
        ...(markBoxes ? { marks: markBoxes } : {}),
        ...(template.keyInside && theme && !composite ? { keyInside: template.keyInside } : {}),
    });
    // The source line at the foot, planned before the rules: a rule at the foot sets it off.
    const sourcePlan = planSource({
        design, source: context.source, block: chartBlock({ ...titleInputs, ...(extent ? { viewsWidth: extent.width } : {}) }) ?? size.baseSize.width,
        measure: tableTextMeasurer,
        credit: template.credit?.(plotContext),
        notes: droppedPanelNotes(layoutResult, channelSemantics),
    });
    if (sourcePlan && reserve.parts.footer) sourcePlan.reserved = true;
    // A title block for a rule below it to close: a headline, a deck (with any axis titles moved into
    // it) or a figure label.
    const hasTitleBlock = Boolean(titleInputs.title?.text?.trim() || titlePlan?.deck?.trim() || context.label);
    // The rules a theme closes the block with, and the height they and a broken title take from
    // the plot, where its height is stated rather than counted in bands.
    const rules = theme ? planRules({
        design, structure, views,
        block: chartBlock({ ...titleInputs, ...(extent ? { viewsWidth: extent.width } : {}) }, false) ?? 0,
        titled: hasTitleBlock,
        sourced: Boolean(sourcePlan),
    }) : undefined;
    if (rules && 'refused' in rules) report.push({ stage: 'realize', path: 'furniture', code: rules.refused, message: rules.message });
    const bandedY = (type: string | undefined) => type === 'nominal' || type === 'ordinal';
    const plotGives = Boolean(template.planViews) || !(bandedY(structure.y?.type) || bandedY(typeOf('y')) || layoutResult.yNominalCount > 0);
    const ruled = rules && 'rules' in rules ? rules : undefined;
    // The header's edge band and the line above the headline come out of the plot too, and so does
    // the source line at the foot.
    const headerRoom = (header ? header.edge + header.line : 0) + (sourcePlan && !sourcePlan.reserved ? sourcePlan.room : 0);
    // Reserve a line of plot height when the time axis names its periods on a second row.
    const timeField = channelSemantics.x?.field;
    if (present.x && timeField && typeOf('x') === 'temporal' && plotGives && design.axes.x?.label.show !== false) {
        const labels = axisLabels.x;
        const label = design.axes.x?.label;
        const settings = Object.fromEntries(Object.entries({
            labelFont: labels.font, labelAngle: labels.angle, labelSeparation: labels.separation, labelLimit: labels.limit,
            labelFontWeight: label?.fontWeight, labelFontStyle: label?.fontStyle,
            dateFormat: labels.dateFormat,
        }).filter(([, value]) => value !== undefined));
        const stacked = timeAxisStacks({
            rows: values, field: timeField, semanticType: channelSemantics.x?.semanticAnnotation?.semanticType,
            span: plot.width, seam: facetColumns > 1 ? gapOf(furniture.facets.spacing, 0).column : undefined,
            fontSize: labels.fontSize, settings, timeContext: labels.timeContext, spacing: labels.tickSpacing,
        });
        axisLabels.x = { ...labels, timeContext: stacked ? 'stacked' : 'inline', ...(stacked ? { timeRowRoom: timeRowRoom(labels.fontSize) } : {}) };
    }
    const timeRow = axisLabels.x.timeRowRoom ?? 0;
    const drawViews = (title: TitlePlan | undefined) => {
        const drawn = views && (ruled || title || headerRoom || timeRow) && plotGives
            ? shortenViews(views, (height) => {
                const titled = heightAfterTitle(height, title);
                const closed = ruled ? plotHeightAfter(titled, ruled.room) : titled;
                const headed = headerRoom ? plotHeightAfter(closed, headerRoom) : closed;
                return timeRow ? plotHeightAfter(headed, timeRow) : headed;
            })
            : views;
        return drawn && ruled ? withRules(drawn, ruled.rules) : drawn;
    };
    let viewsDrawn = drawViews(titlePlan);
    const legend = planLegend({
        placement: legendPlacement,
        structure, design: theme ? design : undefined, channelSemantics, orders, rows: values,
        ...(design.legend.compact ? { keyCompact: design.legend.compact } : {}),
        // A flat y title stands above the plot, over a facet's headers too: keys on top clear it.
        layout: layoutResult, plot, composite, flatYTitle: Boolean(furniture.yTitle), axisTitles: titles,
        canvas: size.requested,
        ...(theme && (theme as ThemeSpec).compileDefaults?.baseSize ? { roomy: (theme as ThemeSpec).compileDefaults!.baseSize } : {}),
        // The keys stand past a facet's headers already, so they clear only the title's lift beyond them.
        ...(furniture.yTitle ? { flatYTitleLift: furniture.yTitle.lift - furniture.yTitle.header } : {}),
        ...(extent ? { viewsWidth: extent.width } : {}),
    });
    reasons.push({
        part: 'legend',
        decision: legend.keys.length ? `${legend.placement}${legend.orient ? `, ${legend.orient}` : ''}` : 'no key',
        chain: [
            { rule: 'theme placement', value: design.legend.placement, read: { show: design.legend.show, fallbacks: design.legend.fallbacks?.join(' › ') }, note: !design.legend.show ? 'the theme shows no key' : !legend.keys.length ? 'nothing to key: no channel names a series' : 'the house\'s ranked placements; the first the chart can draw' },
            ...(legend.demoted ? [{ rule: 'demoted', value: legend.placement, note: legend.demoted } satisfies PlanStage] : []),
            ...(legend.layout?.notes ?? []).map((note) => ({ rule: note.code, value: 'gave way', note: note.message }) satisfies PlanStage),
            ...(legend.layout?.footprint ?? []).map((foot) => ({ rule: 'footprint', value: `${px(foot.width)} × ${px(foot.height)} at ${foot.orient}`, read: { plotWidth: px(legend.layout!.plot.width), plotHeight: px(legend.layout!.plot.height) }, note: 'the keys laid out at their edge, measured; not taken from the canvas' }) satisfies PlanStage),
        ],
    });
    if (theme) {
        const asked = design.furniture.filter((item) => item.kind === 'headerRule' || item.kind === 'footerRule');
        reasons.push({
            part: 'rules',
            decision: ruled ? `${ruled.rules.length} rule${ruled.rules.length === 1 ? '' : 's'}, ${px(ruled.room)} px${plotGives ? ' from the plot' : ''}` : 'none',
            chain: !asked.length
                ? [{ rule: 'theme furniture', value: 'none', note: 'the theme closes the chart with no rule' }]
                : rules && 'refused' in rules
                    ? [{ rule: 'theme furniture', value: `${asked.length} asked` }, { rule: rules.refused, value: 'none', note: rules.message }]
                    : [
                        { rule: 'theme furniture', value: `${asked.length} asked`, read: { edges: asked.map((item) => ((item.anchor ?? 'topLeft').startsWith('top') ? 'top' : 'bottom')).join(', ') } },
                        { rule: 'something to divide', value: `${ruled?.rules.length ?? 0} drawn`, read: { title: hasTitleBlock, source: Boolean(sourcePlan) }, note: 'a rule below the title is drawn only under a title block, a rule at the foot only over a source line' },
                        { rule: 'block', value: px(ruled?.rules[0]?.width ?? 0), read: { plot: px(extent?.width ?? plot.width) }, note: 'a rule runs the width of the block the title spans: the plot widened a little for its axes, plus the category labels beside it' },
                        { rule: 'room', value: px(ruled?.room ?? 0), read: { fromPlot: plotGives }, note: plotGives ? 'each rule and its gap are taken out of the plot\'s height' : 'a banded y counts its height in bands, so the rules add to it instead' },
                    ],
        });
    }
    const keyTitles: Partial<Record<string, string | null>> = {};
    for (const key of legend.keys) {
        const encoding = encodings[key.channel];
        if (!encoding) continue;
        const { title, field } = encodingTitle(key.channel, encoding, channelSemantics[key.channel], displayNames, profile.spellField, theme?.annotation?.unitPlacement, printsScaleAtRealSize(theme));
        // `null` is the author's: the key prints no title.
        const name = title !== undefined ? title : encoding.aggregate ? undefined : field;
        if (name !== undefined) keyTitles[key.channel] = name;
    }
    const columns = layoutResult.facet?.columns ?? 1;
    const facetRows = layoutResult.facet?.rows ?? 1;
    const gap = layoutResult.effectiveFacetGap ?? 10;
    const authored: Partial<Record<string, { orient?: string; titleOrient?: string }>> = {};
    for (const key of legend.keys) {
        const pinned = (encodings[key.channel] as { legend?: { orient?: string; titleOrient?: string } } | undefined)?.legend;
        if (pinned) authored[key.channel] = { ...(pinned.orient ? { orient: pinned.orient } : {}), ...(pinned.titleOrient ? { titleOrient: pinned.titleOrient } : {}) };
    }
    legend.keyInputs = keysToLayout(legend, { rows: values, authored, design: theme ? design : undefined, structure, layout: layoutResult, titles: keyTitles, sizes, themed: Boolean(theme), placements: houseKeyEdges(theme, design) });
    if (theme) {
        const { arrangement, titlePosition, align, gaps } = design.legend;
        // Under a title anchored at the start, a row of keys starts where the house's header does.
        const frame = design.title.anchor === 'start' ? design.legend.frame ?? design.title.frame : undefined;
        // A row from the headline's edge may run as wide as the headline's block.
        const block = frame === 'content' && titlePlan?.block ? { block: titlePlan.block } : {};
        legend.preferences = { ...(arrangement ? { arrangement } : {}), ...(titlePosition ? { titlePosition } : {}), ...(align ? { align } : {}), ...(gaps ? { gaps } : {}), ...(frame ? { frame } : {}), ...block };
    }
    if (treatment?.keys || treatment?.oneKey || treatment?.names) {
        legend.keyInputs = moveKeys(legend.keyInputs ?? [], treatment);
        legend.preferences = {
            ...legend.preferences,
            ...(treatment.keys === 'top' || treatment.keys === 'bottom' ? { arrangement: 'row' as const } : {}),
            ...(treatment.names ? { sideWidth: treatment.names.keyWidth } : {}),
        };
    }
    // The x axis under the plot, which keys beside it may run down over, and how far its last label runs past the plot's edge.
    // An x axis the author or the house sets above the plot.
    const xOnTop = (encodings.x as { axis?: { orient?: string } } | undefined)?.axis?.orient === 'top'
        || (Boolean(theme) && design.axes.x?.orient === 'top');
    let pastPlot: ((plotWidth: number) => number) | undefined;
    if (legend.keyInputs?.some((key) => key && (key.orient === 'top' || key.orient === 'bottom' || key.moveTo === 'top' || key.moveTo === 'bottom' || !key.fixed))) {
        // The y labels and title beside the plot: a row of keys above or below it may run over them, as the title does.
        // And what stands around the plot besides the keys, so they are weighed against the room the box leaves.
        const reserveInputs = {
            along: { width: true, height: true },
            structure, design, themed: Boolean(theme), layout: layoutResult, channelSemantics, axisLabels, axisTitles: titles, axisTitleFit,
            domains, rulers, furniture, legend, title: context.title, titlePlan, rows: values,
            spacing: profile.spacing, measure: measureText,
        };
        const { parts } = measureReserve(reserveInputs);
        if (!xOnTop) pastPlot = (plotWidth: number) => xLabelOverhang(reserveInputs, plotWidth);
        // The drawing's padding counts too, on both sides, as the canvas fit measures it.
        const padding = 2 * ((theme ? design.layout?.padding : undefined) ?? DRAWING_PADDING);
        const sum = (names: Array<keyof typeof parts>) => names.reduce((total, name) => total + (parts[name] ?? 0), padding);
        // The y labels and title stand on the side the house seats its ruler: a row of keys starts past them only on the left.
        const yGutter = (parts.yLabels ?? 0) + (parts.yTitle ?? 0);
        const yRight = Boolean(theme) && design.axes.y?.orient === 'right';
        legend.preferences = {
            ...legend.preferences,
            besidePlot: yRight ? { start: 0, end: yGutter } : { start: yGutter, end: 0 },
            // The x axis under the plot, which keys beside it may run down over; none where it stands on top.
            ...(xOnTop ? { abovePlot: (parts.xLabels ?? 0) + (parts.xTitle ?? 0) } : { belowPlot: (parts.xLabels ?? 0) + (parts.xTitle ?? 0) }),
            // What stands over the plot but not over the column beside it, which a deep key beside it may rise into.
            ...(xOnTop ? {} : { besideAbove: (parts.flatYTitle ?? 0) + (parts.rulerTop ?? 0) + (parts.facetHeaders ?? 0) }),
            room: {
                box: boxOf(context),
                around: { width: sum(['yLabels', 'yTitle', 'seriesEnd']), height: sum(['xLabels', 'xTitle', 'title', 'flatYTitle', 'facetHeaders', 'rulerTop']) },
            },
        };
    }
    if (gapScale < 1) legend.preferences = { ...legend.preferences, gapScale };
    if (extent || !template.composite) {
        legend.layout = planKeyLayout(
            legend.keyInputs,
            extent ?? { width: plot.width * columns + Math.max(0, columns - 1) * gap, height: plot.height * facetRows + Math.max(0, facetRows - 1) * gap },
            measureText,
            legend.preferences,
        );
        for (const note of legend.layout.notes) report.push({ stage: 'ground', ...note });
        // The keys' air to the plot, in em of their type; a title over keys above the plot makes one
        // header block with them, its gap moved below the keys.
        const labelFontSize = Math.max(0, ...legend.layout.keys.map((key) => key?.labelFontSize ?? 0)) || 11;
        const titled = Boolean(printedTitle(context, structure)?.text) && (!theme || design.title.position !== 'bottom');
        const dotOverhang = composite || effectiveOptions.canvasTreatment?.plotScale ? undefined : dotMarkOverhang(
            structure, domains, rulers, channelSemantics, sizes, pointSize, pointOutlineWidth(design, pointSize), values, plot,
        );
        const room = legend.preferences?.room;
        const sideKeyW = legend.layout.footprint.filter((edge) => edge.orient === 'left' || edge.orient === 'right').reduce((sum, edge) => sum + edge.width, 0);
        const stackKeyH = legend.layout.footprint.filter((edge) => edge.orient === 'top' || edge.orient === 'bottom').reduce((sum, edge) => sum + edge.height, 0);
        const spare = room && !effectiveOptions.canvasTreatment ? {
            width: Math.max(0, room.box.width - legend.layout.plot.width - room.around.width - sideKeyW - (dotOverhang?.right ?? 0) - 2 * profile.spacing.keyOffset),
            height: Math.max(0, room.box.height - legend.layout.plot.height - room.around.height - stackKeyH - (dotOverhang?.top ?? 0) - 2 * profile.spacing.keyOffset),
        } : undefined;
        const gaps = keyGaps({
            labelFontSize,
            density: theme?.layout?.density,
            plotSide: Math.min(legend.layout.plot.width, legend.layout.plot.height),
            spec: legend.preferences?.gaps,
            titled,
            topKeys: legend.layout.footprint.some((edge) => edge.orient === 'top'),
            titleGap: theme ? houseTitleGap : profile.spacing.titleOffset,
            // The deck as printed: the author's, or the axis titles moved into it.
            ...(theme ? { titleType: ((printedTitle(context, structure)?.subtitle?.length || titlePlan?.deck?.trim()) ? design.title.deck.fontSize : design.title.headline.fontSize) ?? undefined } : {}),
            scale: gapScale,
            ...(spare ? { spare } : {}),
            // A top key standing clear of a flat y title stays where it stood.
            ...(legend.titleClearance !== undefined ? { atLeast: { top: profile.spacing.keyOffset + legend.titleClearance } } : {}),
        });
        // A key beside the plot stands its gap past what the chart draws outside it (e.g. radar spokes, overhanging bubbles).
        if (overhang) for (const edge of ['left', 'right', 'top', 'bottom'] as const) gaps.offsets[edge] += overhang[edge];
        if (dotOverhang) {
            for (const edge of ['left', 'right', 'top', 'bottom'] as const) {
                if (dotOverhang[edge] > 0) {
                    gaps.offsets[edge] = Math.max(gaps.offsets[edge], 8 + Math.round(dotOverhang[edge] * gapScale));
                }
            }
        }
        // A top tick label on a continuous y-axis is centred on the top gridline (y = 0) and rises
        // half a line above it; ensure a top key clears that overhang by at least the plot gap floor.
        const yTopTickOverhang = structure.y && (structure.y.type === 'quantitative' || structure.y.type === 'temporal')
            && design.axes.y?.label.show !== false && !design.axes.y?.label.flush
            ? Math.ceil((axisLabels.y.fontSize ?? 11) / 2)
            : 0;
        if (yTopTickOverhang > 0 && legend.layout.footprint.some((edge) => edge.orient === 'top')) {
            gaps.offsets.top = Math.max(gaps.offsets.top, 8 + yTopTickOverhang);
        }
        // Totals standing past the plot's top: a top key stands its own gap above them, not on them.
        if (totalsPastTop > 0 && legend.layout.footprint.some((edge) => edge.orient === 'top')) {
            gaps.offsets.top += totalsPastTop;
        }
        legend.layout.offsets = gaps.offsets;
        if (gaps.headerGap !== undefined) legend.layout.headerGap = gaps.headerGap;
    }
    // The title spans the whole drawing: where keys stand beside the plot, it may run over them too.
    const keysBeside = keysBesideWidth(legend.layout?.footprint, legend.layout?.offsets?.right ?? profile.spacing.keyOffset);
    if (titlePlan && keysBeside > 0 && !context.pins?.title) {
        titlePlan = planTitle({ ...titleInputs, ...(extent ? { viewsWidth: extent.width } : {}), keysBeside }) ?? titlePlan;
        viewsDrawn = drawViews(titlePlan);
    }
    // Vega sets keys at the right past the plot and its y axis, not past the x axis's labels: keys
    // running down beside the x axis — past the plot as drawn, once the title has taken its lines —
    // stand their gap past its last label too.
    const keyed = legend.layout;
    if (pastPlot && keyed?.offsets) {
        const drawnHeight = viewsDrawn?.kind === 'view' ? viewsDrawn.height : keyed.plot.height;
        const past = keyed.footprint.some((edge) => edge.orient === 'right' && edge.height > drawnHeight) ? pastPlot(keyed.plot.width) : 0;
        if (past > 0) keyed.offsets = { ...keyed.offsets, right: keyed.offsets.right + past };
    }
    if (titlePlan) {
        const h = titlePlan.headline;
        reasons.push({
            part: 'title',
            decision: `${px(titlePlan.block)} px block${h?.lines ? `, ${h.lines.length} headline lines` : h?.fontSize ? `, headline ${h.fontSize}px` : ''}${titlePlan.deckFit ? `, ${titlePlan.deckFit.lines.length} deck lines` : ''}`,
            chain: [
                { rule: 'block', value: px(titlePlan.block), read: { plot: px(extent?.width ?? plot.width), canvas: px(size.baseSize.width) }, note: 'the plot widened a little for its axes, plus the category labels beside it, and never narrower than the canvas less the theme\'s padding' },
                { rule: 'headline', value: h?.lines ? `${h.lines.length} lines` : h?.fontSize ? `set down to ${h.fontSize}px` : 'one line', read: { size: design.title.headline.fontSize, taken: h?.lines ? h.taken : 0 }, note: h?.lines ? 'too wide for the block at the smaller size too, so it breaks over balanced lines and the extra lines come out of the plot' : h?.fontSize ? 'too wide at the theme\'s size, so it is set one size down, which fits' : 'fits the block at the theme\'s size' },
                ...(titlePlan.deck !== undefined ? [{ rule: 'deck', value: titlePlan.deckFit ? `${titlePlan.deckFit.lines.length} lines` : 'one line', read: { size: design.title.deck.fontSize, taken: titlePlan.deckFit?.taken ?? 0 }, note: 'the author\'s subtitle, then the axis titles the theme moves into the deck' } satisfies PlanStage] : []),
                ...(context.pins?.title ? [{ rule: 'pinned', value: 'held', note: 'the title fit is kept from the plan the chart was opened with' } satisfies PlanStage] : []),
            ],
        });
    }

    return {
        plot,
        composite,
        ...(viewsDrawn ? { views: viewsDrawn } : {}),
        ...(shortRowAxes ? { shortRowAxes } : {}),
        ...(headerLines ? { headerLines } : {}),
        ...(views ? { laidOutViews: views } : {}),
        ...(ruled ? { rules: { ...ruled, fromPlot: plotGives } } : {}),
        ...(header ? { header } : {}),
        ...(rowNames ? { rowNames } : {}),
        ...(sourcePlan ? { source: sourcePlan } : {}),
        structure,
        design,
        axisTitles: titles,
        ...(Object.keys(axisTitleFit).length ? { axisTitleFit } : {}),
        domains,
        bandSpans,
        ...(pointSize !== undefined ? { pointSize } : {}),
        ...(lineWidth !== undefined ? { lineWidth } : {}),
        ...(crowding ? { crowding } : {}),
        ...(points ? { points } : {}),
        orders,
        ...(sizes ? { sizes } : {}),
        furniture,
        rulers,
        legend,
        valueLabels,
        ...(titlePlan ? { title: titlePlan } : {}),
        layout: layoutResult,
        axisLabelFontSize,
        axisLabels,
        declaration,
        options: effectiveOptions,
        facetGrid: facetGridResult,
        rows: values,
        rowsInView,
        nominalCounts,
        viewports: overflowResult.viewports,
        warnings: [...overflowResult.warnings, ...foldWarnings(legend.keys), ...unitWarnings],
        report,
        reasons,
    };
}

/**
 * How a themed chart's category names are measured for their bands: in the face they are drawn in,
 * as its value labels are. A face the width table does not know is measured as the fallback it
 * knows, with room for running up to a tenth wider.
 */
/**
 * The options a themed chart's band labels are planned with (`planBandLabels`): the house's size at
 * this plot width, its floor, its case, its face, and the overflow path. Shared by every backend
 * that draws a house, so a chart's names are wrapped, shrunk or turned the same way in each.
 */
export function themedBandLabelOptions(
    theme: ThemeSpec, chartProperties: Record<string, any> | undefined, channelSemantics: Record<string, any>, plotWidth: number,
) {
    const fontSize = resolveThemeFontSize(theme, theme.type?.axisLabel?.size, 10, plotWidth);
    return {
        fontSize,
        textCase: theme.type?.axisLabel?.case,
        minFontSize: axisLabelFloor(fontSize, theme.type?.minSize),
        measure: bandLabelMeasure(theme),
        ...xLabelOverflow(theme, chartProperties, channelSemantics),
    };
}

function bandLabelMeasure(theme: ThemeSpec): (fontSize: number) => (text: string) => number {
    const family = themeBodyFamily(theme) ?? 'sans-serif';
    const weight = theme.type?.axisLabel?.weight !== undefined ? fontWeightOf(theme.type.axisLabel.weight) ?? 'normal' : 'normal';
    const margin = hostTextMeasurer() || measuresDrawnFace(family) ? 1 : 1.1;
    return (fontSize) => {
        const measure = valueLabelMeasurer()(fontSize, family, weight, 'normal');
        return (text) => measure(text) * margin;
    };
}

/** The smallest a canvas-fit pass sets the headline and the deck, in px. */
const TITLE_FLOOR = { headline: 13, deck: 11 };

/**
 * The keys as a canvas-fit treatment sets them: every key the author did not place moved to one
 * edge — beside the plot, standing as a column, or above or below it, in a row.
 */
function moveKeys(keys: Array<KeyToLayout | undefined>, treatment: CanvasTreatment): Array<KeyToLayout | undefined> {
    const edgeOf = (to: 'side' | 'top' | 'bottom') => (to === 'side' ? 'right' : to);
    if (treatment.oneKey) {
        const { index, to } = treatment.oneKey;
        return keys.map((key, i) => (!key || key.fixed || i !== index ? key : { ...key, moveTo: edgeOf(to) }));
    }
    if (!treatment.keys) return keys;
    const orient = edgeOf(treatment.keys);
    // Above or below, each key's own entries stand in a row too, not only the keys side by side.
    const row = orient === 'top' || orient === 'bottom' ? { direction: 'horizontal' } : {};
    return keys.map((key) => (!key || key.fixed ? key : { ...key, moveTo: orient, ...row }));
}

/**
 * The edits that answer what is wrong with a chart in its box, put down to the parts that cause it,
 * nearest to the chart as planned first.
 *
 * Too wide — the keys beside the plot take the width, stretch the drawing wider than its box, or
 * overflow it: the key names wrap to the width the box leaves (the keys stay); else the keys stand in
 * a row above or below. Too tall — the title, keys and chrome take the height, stretch the drawing
 * taller, or overflow it: keys stacked above or below stand in one row on their edge, else beside
 * the plot; a title that is most of what is above sets down a size, then two. A part that is not to
 * blame is left as it is. Single edits first; pairs only of the edits found.
 */
function culpritEdits(
    before: CanvasFitEstimate, parts: CanvasParts, box: { width: number; height: number },
    has: {
        keyed: boolean; titled: boolean; named: boolean; edge?: string;
        /** The keys the fit may move, where they stand as planned. */
        keys?: Array<{ index: number; orient: string; width: number; height: number; title?: string }>;
        /** Whether names run down the y axis, which may wrap. */
        rowNamed?: boolean;
        /** The gaps under the title and beside keys above or below the plot, which no part is to blame for. */
        headerAir?: { title: number; keys: number };
        /** The axis labels' house size and floor, where names down y wrap onto two lines and so set the rows' height. */
        labelSizes?: { size: number; floor: number };
    },
): { single: CanvasTreatment[]; paired: CanvasTreatment[] } {
    const p = parts.reserve.parts;
    const padding = 10;
    const L = CANVAS_FIT_LIMITS;
    const wide = before.around.width > L.around * 0.95 || before.stretch > 1 + (L.stretch - 1) * 0.95 || before.drawing.width > box.width;
    const tall = before.around.height > L.around * 0.95 || before.stretch < 1 / (1 + (L.stretch - 1) * 0.95) || before.drawing.height > box.height;
    const beside = has.edge === 'right' || has.edge === 'left';
    const rowEdge = has.edge === 'top' || has.edge === 'bottom' ? has.edge : undefined;
    // Blame is weighed on what is drawn — the title's lines, the keys, a flat y title — not on the air
    // between them or the chrome round them, which stay whichever part is edited.
    const title = Math.max(0, (p.title ?? 0) - (has.headerAir?.title ?? 0));
    const above = title + Math.max(0, (p.stackedKeys ?? 0) - (has.headerAir?.keys ?? 0)) + (p.flatYTitle ?? 0);
    const titleToBlame = has.titled && above > 0 && title / above >= TITLE_BLAME;
    const keysToBlame = has.keyed && (p.stackedKeys ?? 0) > 0;
    const single: CanvasTreatment[] = [];
    const add = (treatment: CanvasTreatment) => { if (Object.keys(treatment).length) single.push(treatment); };
    const keys = has.keys ?? [];
    const besideKeys = keys.filter((key) => key.orient === 'left' || key.orient === 'right');
    const stackedKeys = keys.filter((key) => key.orient === 'top' || key.orient === 'bottom');
    const oneKey = (key: (typeof keys)[number], to: 'side' | 'top' | 'bottom') => add({ oneKey: { index: key.index, to, ...(key.title ? { title: key.title } : {}) } });
    if (wide && has.keyed && beside) {
        const room = Math.round(box.width - padding - before.area.width - (p.seriesEnd ?? 0));
        if (has.named) add({ names: { keyWidth: Math.max(BALANCE_KEY_FLOOR, Math.min(room, SHORT_NAMES.keyWidth * 2)) } });
        if (has.named && room > SHORT_NAMES.keyWidth) add({ names: SHORT_NAMES });
        // Several keys beside the plot: one may stand in a row below or above it, the rest staying.
        if (besideKeys.length > 1) for (const key of [...besideKeys].sort((a, b) => b.width - a.width)) { oneKey(key, 'bottom'); oneKey(key, 'top'); }
        add({ keys: 'top' });
        add({ keys: 'bottom' });
    }
    if (tall) {
        if (keysToBlame && rowEdge) add({ keys: rowEdge });
        if (titleToBlame) add({ titleScale: TITLE_SCALE });
        // Several keys stacked above or below: one may stand beside the plot, the rest staying.
        if (keysToBlame && stackedKeys.length > 1) for (const key of [...stackedKeys].sort((a, b) => b.height - a.height)) oneKey(key, 'side');
        if (keysToBlame) add({ keys: 'side' });
        if (titleToBlame) add({ titleScale: TITLE_SCALE_DEEP });
        // Rows of wrapped names: the labels a px down at a time, never past their floor, whole on their lines.
        const labels = has.labelSizes;
        for (let step = 1; labels && step <= LABEL_STEPS && labels.size - step >= labels.floor - 1e-9; step++) {
            add({ labelScale: Math.round(((labels.size - step) / labels.size) * 1000) / 1000 });
        }
    }
    // The chart area itself too wide for its box, or its names taking the plot's room: the names down
    // the y axis wrap, so the chart takes the width the box leaves it. Its plot is not touched.
    const rowNames = p.yLabels ?? 0;
    const areaTooWide = before.area.width > box.width - padding;
    if (has.rowNamed && rowNames > ROW_NAMES_FLOOR && (areaTooWide || before.kinds.includes('yLabels') || (wide && before.scale < 1))) {
        add({ rowNames: Math.round(Math.max(ROW_NAMES_FLOOR, rowNames * ROW_NAMES_SHARE)) });
    }
    // Pairs, only of the edits found: the gentlest of each part, together.
    const paired: CanvasTreatment[] = [];
    const keyEdit = single.find((treatment) => treatment.keys);
    const nameEdit = single.find((treatment) => treatment.names);
    const titleEdit = single.find((treatment) => treatment.titleScale);
    const oneKeyEdit = single.find((treatment) => treatment.oneKey);
    const rowEdit = single.find((treatment) => treatment.rowNames);
    const labelEdit = single.find((treatment) => treatment.labelScale);
    if (keyEdit && titleEdit) paired.push({ ...keyEdit, ...titleEdit });
    if (labelEdit && titleEdit) paired.push({ ...labelEdit, ...titleEdit });
    if (keyEdit?.keys === 'side' && has.named) paired.push({ keys: 'side', names: SHORT_NAMES });
    if (nameEdit && titleEdit) paired.push({ ...nameEdit, ...titleEdit });
    if (oneKeyEdit && titleEdit) paired.push({ ...oneKeyEdit, ...titleEdit });
    if (rowEdit) {
        for (const edit of single) if (edit.keys || edit.oneKey) paired.push({ ...edit, rowNames: rowEdit.rowNames });
        if (titleEdit) paired.push({ ...rowEdit, ...titleEdit });
    }
    return { single, paired };
}

/** The scale under which a drawing that reads well is still worth mending, and the costliest edit spent on it: names wrapped. */
const SOFT_FIT_SCALE = 0.97;
/** The least a gentle edit must bring a drawing nearer its box, as a share of its scale, to be kept. */
const SOFT_FIT_GAIN = 0.03;
const GENTLE_EDIT_COST = LAYOUT_COSTS.edit.names + LAYOUT_COSTS.edit.namesNarrow;

/** The least a refit grows a plot side by to be worth laying out again: px, and a share of the side. */
const REFIT_MIN_GROWTH = 12;
const REFIT_MIN_SHARE = 0.05;

/** The narrowest the fit wraps names down the y axis to, in px, and the share of their width it aims for: about two lines. */
const ROW_NAMES_FLOOR = 60;
const ROW_NAMES_SHARE = 0.6;

/** A title is to blame for a tall header only where it is at least this share of what stands above and below the chart. */
const TITLE_BLAME = 0.45;

/** The narrowest column the fit gives key names, in px. */
const BALANCE_KEY_FLOOR = 90;

/** Whether a plan cuts any key's names short rather than set them whole. */
function cutsKeyNames(plan: LayoutPlan): boolean {
    return Boolean(plan.legend.layout?.keys.some((key) => key?.labelsFitted && key.labelLimit > 0));
}
